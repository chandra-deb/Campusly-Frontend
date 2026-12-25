<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { useAuthStore } from '@/app/store/auth.store';
import { ACADEMIC_LEVEL_LABELS } from '@/app/core/utils/priority-registration';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { getChatRepository } from '@/modules/chat/data/chat.repository';
import { CHAT_DATA_SOURCE } from '@/modules/chat/data/chat.config';
import { useChatSession } from '@/modules/chat/data/chat.session';
import type { ChatViewerRole } from '@/modules/chat/models/chat.types';
import { ApiError } from '@/app/data/api/http.client';
import { getWritingConfig } from '@/app/data/api/writing';
import { isWritingStateCurrent, registerWritingStateReset, writingStateGeneration } from '@/modules/writing/utils/memory';
import type { CompetitionProfile } from '@/app/data/models/competition-profile.model';
import {
  fetchStudentCompetitionProfiles,
  linkCompetitionProfile,
} from '@/app/data/repositories/competition-profiles.repository';
import { useCurrentAssignment } from '@/modules/volunteer/composables/use-current-assignment';
import {
  currentServerNowMs,
  hasCurrentAttendanceWindow,
} from '@/app/data/models/volunteer-current-assignment.models';
import { meRequest, updateProfileNameRequest, updateProfileRequest } from '@/app/data/api/auth.api';
import { getManageableOrgRoles, type ManageableOrgSummary } from '@/app/data/models/president.models';
import { rememberPresidentShortcut, removePresidentShortcut } from '@/app/core/services/president-shortcut.service';
import { usePresidentShortcutTab } from '../composables/use-president-shortcut-tab';
import { startPendingVerification } from '@/app/core/services/pending-verification.service';
import type { AuthMeResponse } from '@/app/data/models/auth.models';
import {
  PHONE_COUNTRY_CODE_LABEL,
  PHONE_FORMAT_HINT,
  formatPhoneForDisplay,
  parsePhoneInput,
  toApiPhone,
  toLocalInputValue,
} from '@/app/core/utils/phone';

const {
  data: currentAssignmentData,
  syncedAtMs,
  load: loadCurrentAssignment,
} = useCurrentAssignment();
const manageableOrgs = ref<ManageableOrgSummary[]>([]);
const { isVisible: showPresidentTab, refresh: refreshPresidentShortcut } = usePresidentShortcutTab();
const account = ref<AuthMeResponse | null>(null);
const writingEnabled = ref(false);
const unregisterWritingReset = registerWritingStateReset(() => {
  writingEnabled.value = false;
  account.value = null;
  manageableOrgs.value = [];
});
onUnmounted(unregisterWritingReset);
const isLoadingAccount = ref(false);
const isSendingVerification = ref(false);
const showNameModal = ref(false);
const nameInput = ref('');
const isUpdatingName = ref(false);
const showPhoneModal = ref(false);
const phoneInput = ref('');
const phoneError = ref('');
const isUpdatingPhone = ref(false);
const primaryOrg = computed<ManageableOrgSummary | null>(() => manageableOrgs.value[0] ?? null);
const showPresidentCard = computed(() => manageableOrgs.value.length > 0);
const manageCardKicker = computed(() => {
  const org = primaryOrg.value;
  if (!org) return '';
  if (org.isRealPresident) return 'Manage organization · President';
  if (org.isActing) return 'Manage organization · Acting President';
  return org.displayTitle || 'Organization helper';
});
const manageCardHint = computed(() => {
  const org = primaryOrg.value;
  if (!org) return '';
  if (org.isRealPresident) return 'Manage organization';
  if (org.isActing) return 'Acting President · You have temporary president access for this organization.';
  return org.displayTitle || 'Organization helper';
});

const needsEmailVerification = computed(() => account.value?.email_verified === false);
const accountName = computed(() => {
  const name = account.value?.name?.trim();
  return name && name.toLowerCase() !== 'unknown' ? name : 'Student';
});
const accountInitials = computed(() => {
  const initials = accountName.value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
  return initials || 'S';
});
const studentId = computed(
  () => account.value?.student_id || account.value?.student_profile?.student_id || 'Not provided',
);
const department = computed(
  () => account.value?.department || account.value?.student_profile?.department || 'Not provided',
);
const academicLevel = computed(() => {
  const level = account.value?.student_profile?.academic_level ?? account.value?.academic_level;
  return level ? ACADEMIC_LEVEL_LABELS[level] : 'Unknown';
});
const academicYear = computed(() => {
  const year = account.value?.student_profile?.year;
  return year ? `Year ${year}` : 'Not provided';
});

const storedPhone = computed(() => account.value?.student_profile?.phone?.trim() || '');
const phoneDisplay = computed(() =>
  storedPhone.value ? formatPhoneForDisplay(storedPhone.value) : '',
);

async function loadAccount() {
  const generation = writingStateGeneration();
  isLoadingAccount.value = true;
  try {
    const response = await meRequest();
    if (!isWritingStateCurrent(generation)) return;
    account.value = response;
    authStore.user.value = response;
    authStore.sessionHydrationError.value = null;
    const manageable = getManageableOrgRoles(response.organization_roles);
    manageableOrgs.value = manageable;
    if (manageable.length > 0) {
      rememberPresidentShortcut();
    } else {
      removePresidentShortcut();
    }
    refreshPresidentShortcut();
  } catch {
    if (!isWritingStateCurrent(generation)) return;
    account.value = null;
    manageableOrgs.value = [];
  } finally {
    if (isWritingStateCurrent(generation)) isLoadingAccount.value = false;
  }
}

async function loadWritingAvailability() {
  const generation = writingStateGeneration();
  try {
    const config = await getWritingConfig();
    if (isWritingStateCurrent(generation)) writingEnabled.value = config.enabled;
  } catch {
    if (isWritingStateCurrent(generation)) writingEnabled.value = false;
  }
}

function openNameModal() {
  nameInput.value = account.value?.name?.trim() ?? '';
  showNameModal.value = true;
}

async function submitProfileName() {
  const name = nameInput.value.trim();
  if (name.length < 2 || name.length > 100) {
    uni.showToast({ title: 'Name must be 2–100 characters', icon: 'none' });
    return;
  }

  if (isUpdatingName.value) {
    return;
  }

  isUpdatingName.value = true;
  try {
    const updatedProfile = await updateProfileNameRequest({ name });
    account.value = updatedProfile;
    authStore.user.value = updatedProfile;
    showNameModal.value = false;
    uni.showToast({ title: 'Name updated', icon: 'success' });
  } catch (error) {
    const message = error instanceof ApiError ? error.message : 'Could not update your name';
    uni.showToast({ title: message, icon: 'none' });
  } finally {
    isUpdatingName.value = false;
  }
}

function openPhoneModal() {
  phoneInput.value = toLocalInputValue(storedPhone.value);
  phoneError.value = '';
  showPhoneModal.value = true;
}

function onPhoneInput(value: string) {
  // Keep the field to digits only so the counter and validation stay honest.
  const digits = (value ?? '').replace(/\D/g, '').slice(0, 13);
  phoneInput.value = digits;
  if (phoneError.value) {
    phoneError.value = '';
  }
}

/**
 * u-input keeps its own innerValue, so updating the model alone leaves letters
 * visible in the field. `formatter` runs before the component writes back, which
 * is the only hook that keeps the displayed text and the model in agreement.
 */
function formatPhoneInput(value: string): string {
  return (value ?? '').replace(/\D/g, '').slice(0, 13);
}

async function savePhone(nextValue: string | null) {
  if (isUpdatingPhone.value) {
    return;
  }

  isUpdatingPhone.value = true;
  try {
    const updatedProfile = await updateProfileRequest({ phone: nextValue });
    account.value = updatedProfile;
    authStore.user.value = updatedProfile;
    showPhoneModal.value = false;
    uni.showToast({
      title: nextValue ? 'Phone number saved' : 'Phone number removed',
      icon: 'success',
    });
  } catch (error) {
    const message =
      error instanceof ApiError ? error.message : 'Could not update your phone number';
    phoneError.value = message;
    uni.showToast({ title: message, icon: 'none' });
  } finally {
    isUpdatingPhone.value = false;
  }
}

async function submitPhone() {
  const raw = phoneInput.value.trim();

  if (!raw) {
    // Empty field on an existing number means "remove it".
    if (storedPhone.value) {
      await savePhone(null);
      return;
    }
    phoneError.value = 'Enter a phone number, or close this to skip.';
    return;
  }

  const parsed = parsePhoneInput(raw);
  if (!parsed.ok) {
    phoneError.value = parsed.message;
    return;
  }

  const payload = toApiPhone(raw);
  if (!payload) {
    phoneError.value = parsed.message || 'Enter a valid phone number.';
    return;
  }

  if (payload === storedPhone.value) {
    showPhoneModal.value = false;
    return;
  }

  await savePhone(payload);
}

async function removePhone() {
  if (!storedPhone.value) {
    return;
  }
  await savePhone(null);
}

function openPresidentArea() {  uni.navigateTo({ url: toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_LIST) });
}

function openWriting() {
  uni.navigateTo({ url: toPageUrl(APP_ROUTES.WRITING_FEED) });
}

function openMyWriting() {
  uni.navigateTo({ url: toPageUrl(APP_ROUTES.MY_WRITING) });
}

const isChatMock = CHAT_DATA_SOURCE === 'mock';
const chatRepo = getChatRepository();
const chatSession = useChatSession();
const chatRole = chatSession.role;
const chatViewer = chatSession.viewer;
const chatMeta = chatSession.meta;
const showChatRoles = ref(false);
const chatResetting = ref(false);

function openMessages() {
  uni.navigateTo({ url: toPageUrl(APP_ROUTES.CHAT_INBOX) });
}

async function pickChatRole(role: ChatViewerRole) {
  try {
    await chatRepo.setViewerRole(role);
    showChatRoles.value = false;
    uni.showToast({ title: `Viewing as ${chatMeta.value.label}`, icon: 'none' });
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : 'Could not switch role',
      icon: 'none',
    });
  }
}

function resetChatDemo() {
  uni.showModal({
    title: 'Reset demo data?',
    content: 'This restores the seeded groups, messages and assistant knowledge.',
    confirmText: 'Reset',
    confirmColor: '#E63946',
    success: async (result) => {
      if (!result.confirm) return;
      chatResetting.value = true;
      try {
        await chatRepo.resetDemoData();
        showChatRoles.value = false;
        uni.showToast({ title: 'Demo data reset', icon: 'success' });
      } catch (error) {
        uni.showToast({
          title: error instanceof Error ? error.message : 'Could not reset the demo',
          icon: 'none',
        });
      } finally {
        chatResetting.value = false;
      }
    },
  });
}

const currentAssignment = computed(() => currentAssignmentData.value.assignment);
const showVolunteerCard = computed(() => currentAssignment.value !== null);
const showAttendanceOption = computed(() => hasCurrentAttendanceWindow(currentAssignment.value));
const specialCheckWindowOpen = computed(
  () => currentAssignment.value?.specialCheckWindowOpen === true,
);
const isOpeningSpecialCheck = ref(false);

const volunteerCardTitle = computed(() => {
  const a = currentAssignment.value;
  if (!a) return '';
  const session = a.sessionNumber ? `Session ${a.sessionNumber}` : '';
  return [a.activityTitle, a.orgName, session].filter(Boolean).join(' · ');
});

const attendanceOpensInLabel = computed(() => {
  const a = currentAssignment.value;
  if (!a || !hasCurrentAttendanceWindow(a)) return '';
  if (a.attendance.status === 'ready') return 'Active now';
  const startsAt = a.attendance.window?.startsAt;
  if (!startsAt) return 'Opens soon';
  const startsMs = Date.parse(startsAt);
  if (!Number.isFinite(startsMs)) return 'Opens soon';
  const mins = Math.max(
    0,
    Math.round((startsMs - currentServerNowMs(currentAssignmentData.value, syncedAtMs.value)) / 60000),
  );
  if (mins < 1) return 'Opens in under a minute';
  return `Opens in ${mins}m`;
});

function refreshCurrentAssignment() {
  void loadCurrentAssignment();
}

function openVolunteerShift() {
  const sessionId = currentAssignment.value?.sessionId;
  if (!sessionId) {
    return;
  }
  uni.navigateTo({
    url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SHIFT)}?sessionId=${sessionId}`,
  });
}

async function openSpecialCheck() {
  const a = currentAssignment.value;
  if (!a || !specialCheckWindowOpen.value || isOpeningSpecialCheck.value) {
    return;
  }
  isOpeningSpecialCheck.value = true;
  try {
    uni.navigateTo({
      url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SPECIAL_CHECK_START)}?activityId=${a.activityId}&sessionId=${a.sessionId}`,
    });
    // Keep the guard up across the navigation call so a second synchronous tap
    // cannot push the start page twice.
    await Promise.resolve();
  } finally {
    isOpeningSpecialCheck.value = false;
  }
}

const authStore = useAuthStore();

const competitionProfiles = ref<CompetitionProfile[]>([]);
const isLoadingProfiles = ref(false);
const showAddModal = ref(false);
const isSubmitting = ref(false);

const handleInput = ref('');

async function loadCompetitionProfiles() {
  isLoadingProfiles.value = true;
  try {
    competitionProfiles.value = await fetchStudentCompetitionProfiles();
  } catch (error) {
    console.error('Failed to load competition profiles:', error);
    uni.showToast({ title: 'Failed to load profiles', icon: 'none' });
  } finally {
    isLoadingProfiles.value = false;
  }
}

function openAddModal() {
  handleInput.value = '';
  showAddModal.value = true;
}

async function submitCompetitionProfile() {
  const trimmedHandle = handleInput.value.trim();
  if (!trimmedHandle) {
    uni.showToast({ title: 'Please enter your handle', icon: 'none' });
    return;
  }

  isSubmitting.value = true;
  try {
    const result = await linkCompetitionProfile({
      platform: 'HACKERRANK',
      handle: trimmedHandle,
    });

    const existingIndex = competitionProfiles.value.findIndex(
      (p) => p.platform === result.platform,
    );
    if (existingIndex >= 0) {
      competitionProfiles.value[existingIndex] = result;
    } else {
      competitionProfiles.value.push(result);
    }

    showAddModal.value = false;
    uni.showToast({ title: 'Profile saved', icon: 'success' });
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.statusCode === 409) {
        uni.showToast({ title: 'Handle already claimed', icon: 'error' });
      } else {
        uni.showToast({ title: error.message || 'Failed to save', icon: 'none' });
      }
    } else {
      uni.showToast({ title: 'Failed to save profile', icon: 'error' });
    }
  } finally {
    isSubmitting.value = false;
  }
}

function getPlatformLabel(_platform: string): string {
  return 'HackerRank';
}

function getPlatformIcon(_platform: string): string {
  return 'checkmark-circle';
}

function handleTabChange(tabIndex: number | string) {
  if (tabIndex === 0 || tabIndex === '0') {
    uni.redirectTo({
      url: toPageUrl(APP_ROUTES.STUDENT_HOME),
    });
    return;
  }

  if (tabIndex === 1 || tabIndex === '1') {
    uni.redirectTo({
      url: toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_BROWSE),
    });
    return;
  }

  if (tabIndex === 3 || tabIndex === '3') {
    uni.redirectTo({
      url: toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_LIST),
    });
    return;
  }

  if (tabIndex === 4 || tabIndex === '4') {
    uni.redirectTo({
      url: toPageUrl(APP_ROUTES.STUDENT_PROGRESS_LIST),
    });
  }
}

async function startEmailVerification() {
  const email = account.value?.email?.trim();
  if (!email || isSendingVerification.value) {
    return;
  }

  isSendingVerification.value = true;

  try {
    const response = await authStore.resendVerification(email);
    startPendingVerification(email);
    uni.showToast({
      title: response.message || 'Verification code sent',
      icon: 'success',
    });
    setTimeout(() => {
      uni.navigateTo({
        url: toPageUrl(APP_ROUTES.AUTH_VERIFY_EMAIL),
      });
    }, 400);
  } catch (error) {
    uni.showToast({
      title: error instanceof Error ? error.message : 'Failed to send verification code',
      icon: 'none',
    });
  } finally {
    isSendingVerification.value = false;
  }
}

function logout() {
  authStore.logout();
  uni.reLaunch({
    url: toPageUrl(APP_ROUTES.AUTH_LOGIN),
  });
}

onMounted(() => {
  loadWritingAvailability();
  loadCompetitionProfiles();
  void loadCurrentAssignment();
  loadAccount();
  refreshPresidentShortcut();
});

// navigateBack from the shift page does not remount — refresh on show so the
// card never goes stale (e.g. "Active now" after the shift ended).
onShow(() => {
  loadWritingAvailability();
  void loadCurrentAssignment();
  loadAccount();
  // A bounced president clears the stored shortcut before reLaunching here.
  refreshPresidentShortcut();
});
</script>

<template>
  <view class="student-home">
    <view class="profile-card">
      <view class="profile-hero">
        <view class="profile-avatar">{{ accountInitials }}</view>
        <view class="profile-meta">
          <text class="profile-eyebrow">STUDENT PROFILE</text>
          <text class="profile-title">{{ accountName }}</text>
          <text class="profile-subtitle">{{ account?.email || 'Loading account details...' }}</text>
        </view>
        <up-icon
          v-if="account"
          name="edit-pen"
          color="#E63946"
          size="22"
          class="edit-name-icon"
          @click="openNameModal"
        />
        <view v-if="account && !needsEmailVerification" class="status-pill status-pill-success">
          <text>Verified</text>
        </view>
      </view>
      <view v-if="isLoadingAccount" class="account-loading">
        <up-loading-icon mode="circle" />
        <text>Loading your details...</text>
      </view>
      <view v-else class="account-details">
        <view class="detail-item">
          <text class="detail-label">Student ID</text>
          <text class="detail-value">{{ studentId }}</text>
        </view>
        <view class="detail-item">
          <text class="detail-label">Department</text>
          <text class="detail-value">{{ department }}</text>
        </view>
        <view class="detail-item">
          <text class="detail-label">Academic year</text>
          <text class="detail-value">{{ academicYear }}</text>
        </view>
        <view class="detail-item">
          <text class="detail-label">Academic level</text>
          <text class="detail-value">{{ academicLevel }}</text>
        </view>
        <view class="detail-item">
          <text class="detail-label">Email</text>
          <text class="detail-value detail-email">{{ account?.email || 'Not provided' }}</text>
        </view>
        <view class="detail-item detail-item-phone">
          <text class="detail-label">Phone</text>
          <view class="phone-value-row">
            <text v-if="phoneDisplay" class="detail-value detail-phone">{{ phoneDisplay }}</text>
            <text v-else class="detail-value detail-phone-empty">Not added</text>
            <text class="phone-edit-link" @click="openPhoneModal">
              {{ phoneDisplay ? 'Edit' : 'Add' }}
            </text>
          </view>
        </view>
      </view>
      <text v-if="!phoneDisplay && !isLoadingAccount" class="phone-prompt">
        Add a phone number to get an SMS when a waitlist spot opens up.
      </text>
      <view v-if="needsEmailVerification" class="verification-banner">
        <view class="verification-main">
          <view class="verification-icon">
            <up-icon name="email" color="#B7791F" size="20" />
          </view>
          <view class="verification-copy">
            <view class="verification-heading">
              <text class="verification-title">Verify your email</text>
              <view class="status-pill status-pill-warning">
                <text>Action needed</text>
              </view>
            </view>
            <text class="verification-hint">Secure your account and unlock all student features.</text>
          </view>
        </view>
        <button
          class="verify-btn"
          :disabled="isSendingVerification"
          @click="startEmailVerification"
        >
          {{ isSendingVerification ? 'Sending...' : 'Verify email' }}
        </button>
      </view>
    </view>

    <view v-if="showVolunteerCard" class="volunteer-card">
      <view class="volunteer-info">
        <text class="volunteer-kicker">Volunteer duty</text>
        <text class="volunteer-title">{{ volunteerCardTitle }}</text>
      </view>
      <view class="volunteer-actions">
        <view v-if="showAttendanceOption" class="volunteer-task">
          <text class="volunteer-task-label">Attendance · {{ attendanceOpensInLabel }}</text>
          <button class="volunteer-open-btn" @click="openVolunteerShift">Show attendance QR</button>
        </view>
        <view class="volunteer-task">
          <text class="volunteer-task-label">
            Special Check · {{ specialCheckWindowOpen ? 'Window open' : 'Window closed' }}
          </text>
          <button
            class="volunteer-open-btn volunteer-special-btn"
            :disabled="!specialCheckWindowOpen || isOpeningSpecialCheck"
            @click="openSpecialCheck"
          >
            Special Check
          </button>
          <button class="volunteer-open-btn volunteer-refresh-btn" @click="refreshCurrentAssignment">
            Refresh
          </button>
        </view>
      </view>
    </view>

    <view v-if="showPresidentCard" class="volunteer-card president-card">
      <view class="volunteer-info">
        <text class="volunteer-kicker">{{ manageCardKicker }}</text>
        <text class="volunteer-title">{{ primaryOrg?.orgName }}</text>
        <text class="volunteer-hint">{{ manageCardHint }}</text>
      </view>
      <button class="volunteer-open-btn" @click="openPresidentArea">Manage</button>
    </view>

    <view v-if="writingEnabled" class="volunteer-card">
      <view class="volunteer-info">
        <text class="volunteer-kicker">Campus Writing</text>
        <text class="volunteer-title">Read, reflect, and discuss</text>
        <text class="volunteer-hint">Substantial plain-text writing. One post per UTC day.</text>
      </view>
      <button class="volunteer-open-btn" @click="openWriting">Read writing</button>
      <button v-if="account?.user_type === 'STUDENT'" class="volunteer-open-btn" @click="openMyWriting">My Writing</button>
    </view>

    <view class="messaging-card">
      <view class="messaging-head">
        <view class="messaging-mark">✦</view>
        <view class="messaging-info">
          <text class="messaging-kicker">Campusly Messaging</text>
          <text class="messaging-title">Groups & group assistant</text>
          <text class="messaging-hint">
            Activity groups, direct messages, and an assistant that answers from activity details.
          </text>
        </view>
      </view>
      <view v-if="isChatMock" class="messaging-role-row">
        <text class="messaging-role-label">Previewing as</text>
        <text class="messaging-role-value">{{ chatMeta.label }} · {{ chatViewer.name }}</text>
      </view>
      <view class="messaging-actions">
        <button class="messaging-primary" @click="openMessages">Open messages</button>
        <button v-if="isChatMock" class="messaging-secondary" @click="showChatRoles = true">Switch role</button>
      </view>
    </view>

    <RoleSwitchSheet
      v-if="isChatMock"
      :show="showChatRoles"
      :current="chatRole"
      :resetting="chatResetting"
      @select="pickChatRole"
      @reset="resetChatDemo"
      @close="showChatRoles = false"
    />

    <view class="competition-card">
      <view class="competition-header">
        <view class="competition-title-row">
          <text class="competition-title">Competition Profiles</text>
          <button class="add-profile-btn" @click="openAddModal">
            <text class="add-profile-plus">+</text>
            <text>Add</text>
          </button>
        </view>
        <text class="competition-subtitle">
          Link your handles for activity verification
        </text>
      </view>

      <view v-if="isLoadingProfiles" class="competition-loading">
        <up-loading-icon mode="circle" />
      </view>

      <view v-else-if="competitionProfiles.length === 0" class="competition-empty">
        <up-empty mode="list" text="No profiles linked yet" />
      </view>

      <view v-else class="competition-list">
        <view
          v-for="profile in competitionProfiles"
          :key="profile.platform"
          class="competition-item"
        >
          <view class="competition-item-left">
            <up-icon :name="getPlatformIcon(profile.platform)" size="20" color="#666666" />
            <view class="competition-item-info">
              <text class="competition-item-platform">
                {{ getPlatformLabel(profile.platform) }}
              </text>
              <text class="competition-item-handle">{{ profile.handle }}</text>
            </view>
          </view>
        </view>
      </view>
    </view>

    <!-- 
    Temporary remove the sign up button.
    <button class="sign-out-btn" @click="logout">
      <text>Sign out</text>
    </button> -->

    <up-popup
      v-model:show="showNameModal"
      mode="bottom"
      round="16"
      :closeable="true"
      :close-icon-pos="'top-right'"
    >
      <view class="add-modal">
        <text class="add-modal-title">Update display name</text>
        <text class="name-modal-hint">Use 2–100 characters. Leading and trailing spaces are removed.</text>

        <view class="form-item">
          <text class="form-label">Display name</text>
          <up-input
            v-model="nameInput"
            placeholder="Enter your display name"
            clearable
            maxlength="100"
            border="surround"
            @confirm="submitProfileName"
          />
        </view>

        <up-button
          type="primary"
          :loading="isUpdatingName"
          :disabled="isUpdatingName"
          @click="submitProfileName"
        >
          Save name
        </up-button>
      </view>
    </up-popup>

    <up-popup
      v-model:show="showPhoneModal"
      mode="bottom"
      round="16"
      :closeable="true"
      :close-icon-pos="'top-right'"
    >
      <view class="add-modal">
        <text class="add-modal-title">Phone number</text>
        <text class="name-modal-hint">
          Used to text you when a spot opens up from a waitlist. Optional.
        </text>

        <view class="form-item">
          <text class="form-label">Mobile number</text>
          <view class="phone-input-row">
            <view class="phone-prefix">
              <text class="phone-prefix-text">{{ PHONE_COUNTRY_CODE_LABEL }}</text>
            </view>
            <up-input
              :modelValue="phoneInput"
              type="text"
              inputType="number"
              placeholder="15301593392"
              border="surround"
              maxlength="13"
              clearable
              customStyle="flex: 1;"
              :formatter="formatPhoneInput"
              @update:modelValue="onPhoneInput"
              @confirm="submitPhone"
            />
          </view>
          <text v-if="phoneError" class="phone-error">{{ phoneError }}</text>
          <text v-else class="phone-hint">{{ PHONE_FORMAT_HINT }}</text>
        </view>

        <up-button
          type="primary"
          :loading="isUpdatingPhone"
          :disabled="isUpdatingPhone"
          @click="submitPhone"
        >
          Save phone number
        </up-button>

        <up-button
          v-if="storedPhone"
          plain
          :disabled="isUpdatingPhone"
          customStyle="margin-top: 16rpx;"
          @click="removePhone"
        >
          Remove number
        </up-button>
      </view>
    </up-popup>

    <up-popup
      v-model:show="showAddModal"
      mode="bottom"
      round="16"
      :closeable="true"
      :close-icon-pos="'top-right'"
    >
      <view class="add-modal">
        <text class="add-modal-title">HackerRank Handle</text>

        <view class="form-item">
          <text class="form-label">Handle</text>
          <up-input
            v-model="handleInput"
            placeholder="Enter your HackerRank handle"
            clearable
            border="surround"
          />
        </view>

        <up-button
          type="primary"
          :loading="isSubmitting"
          @click="submitCompetitionProfile"
        >
          Save
        </up-button>
      </view>
    </up-popup>

    <up-tabbar
      :value="2"
      :fixed="true"
      :placeholder="true"
      :safeAreaInsetBottom="true"
      activeColor="#E63946"
      @change="handleTabChange"
    >
      <up-tabbar-item text="Home" icon="list-dot" :name="0" />
      <up-tabbar-item text="Activities" icon="grid" :name="1" />
      <up-tabbar-item text="Progress" icon="clock" :name="4" />
      <up-tabbar-item v-if="showPresidentTab" text="Manage" icon="setting" :name="3" />
      <up-tabbar-item text="Me" icon="account" :name="2" />
    </up-tabbar>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.student-home {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  padding: calc(24rpx + var(--app-safe-top, env(safe-area-inset-top, 0px))) 24rpx calc(160rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  background: #f7f7f8;
  box-sizing: border-box;
}

.profile-card {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  background: #ffffff;
  border: 1rpx solid #eeeeef;
  border-radius: 12rpx;
  padding: 28rpx;
  box-shadow: 0 12rpx 32rpx rgba(24, 24, 27, 0.06);
}

.profile-hero {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 4rpx 0;
}

.profile-avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 88rpx;
  height: 88rpx;
  border-radius: 50%;
  background: linear-gradient(145deg, #e63946 0%, #ff9f43 100%);
  color: #ffffff;
  font-size: 32rpx;
  font-weight: 800;
  letter-spacing: 1rpx;
}

.profile-meta {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.edit-name-icon {
  flex-shrink: 0;
  padding: 10rpx;
}

.profile-eyebrow {
  font-size: 20rpx;
  font-weight: 700;
  letter-spacing: 2rpx;
  color: #e63946;
}

.profile-title {
  font-size: 36rpx;
  font-weight: 700;
  color: $text-primary;
}

.profile-subtitle {
  max-width: 430rpx;
  overflow: hidden;
  font-size: 24rpx;
  color: $text-secondary;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.status-pill {
  flex-shrink: 0;
  padding: 8rpx 14rpx;
  border-radius: 999rpx;
  font-size: 19rpx;
  font-weight: 700;
  white-space: nowrap;
}

.status-pill-success {
  color: #16794a;
  background: #e8f7ef;
}

.status-pill-warning {
  color: #9a6617;
  background: #ffedc2;
}

.account-details {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16rpx;
  padding: 20rpx;
  background: #f7f7f8;
  border: 1rpx solid $divider;
  border-radius: $radius-md;
}

.detail-item {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 6rpx;
}

.detail-label {
  font-size: 20rpx;
  color: $text-secondary;
}

.detail-value {
  overflow: hidden;
  color: $text-primary;
  font-size: 24rpx;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.detail-email {
  font-size: 21rpx;
}

.detail-item-phone {
  grid-column: 1 / -1;
}

.phone-value-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  min-width: 0;
}

.detail-phone {
  font-size: 24rpx;
  letter-spacing: 0.5rpx;
}

.detail-phone-empty {
  color: $text-secondary;
  font-size: 24rpx;
  font-weight: 500;
}

.phone-edit-link {
  flex-shrink: 0;
  color: #e63946;
  font-size: 22rpx;
  font-weight: 700;
}

.phone-prompt {
  font-size: 21rpx;
  line-height: 1.4;
  color: $text-secondary;
}

.phone-input-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.phone-prefix {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  height: 70rpx;
  padding: 0 20rpx;
  border: 1rpx solid $divider;
  border-radius: 10rpx;
  background: #f7f7f8;
}

.phone-prefix-text {
  color: $text-primary;
  font-size: 26rpx;
  font-weight: 700;
}

.phone-hint {
  color: $text-secondary;
  font-size: 21rpx;
  line-height: 1.4;
}

.phone-error {
  color: #c1121f;
  font-size: 21rpx;
  line-height: 1.4;
}

.account-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  min-height: 120rpx;
  color: $text-secondary;
  font-size: 22rpx;
}

.verification-banner {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 18rpx;
  padding: 20rpx;
  background: #fff8e8;
  border: 1rpx solid #f7d98b;
  border-radius: $radius-md;
}

.verification-main {
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.verification-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 52rpx;
  height: 52rpx;
  border-radius: 50%;
  background: #ffedc2;
}

.verification-copy {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.verification-heading {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.verification-title {
  font-size: 26rpx;
  font-weight: 700;
  color: $text-primary;
}

.verification-hint {
  font-size: 21rpx;
  line-height: 1.4;
  color: $text-secondary;
}

.verify-btn {
  width: 100%;
  height: 64rpx;
  margin: 0;
  padding: 0 18rpx;
  border: 0;
  border-radius: 10rpx;
  background: #f6ad35;
  color: #ffffff;
  font-size: 21rpx;
  font-weight: 700;
  white-space: nowrap;
}

.verify-btn::after {
  border: 0;
}

.verify-btn[disabled] {
  opacity: 0.65;
}

.sign-out-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 72rpx;
  margin: 4rpx 0 12rpx;
  border: 1rpx solid #f0b7bc;
  border-radius: 12rpx;
  background: #ffffff;
  color: #c1121f;
  font-size: 24rpx;
  font-weight: 700;
}

.sign-out-btn::after {
  border: 0;
}

.add-profile-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  gap: 8rpx;
  min-width: 144rpx;
  height: 56rpx;
  margin: 0;
  padding: 0 18rpx;
  border: 1rpx solid #e63946;
  border-radius: 10rpx;
  background: #ffffff;
  color: #c1121f;
  font-size: 22rpx;
  font-weight: 700;
}

.add-profile-btn::after {
  border: 0;
}

.add-profile-plus {
  font-size: 30rpx;
  font-weight: 400;
  line-height: 1;
}

.messaging-card {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
  padding: 26rpx;
  border-radius: 20rpx;
  background: linear-gradient(150deg, #ffffff 0%, #fbfaff 100%);
  border: 1rpx solid #ece7ff;
  box-shadow: 0 14rpx 34rpx rgba(91, 75, 214, 0.08);
}

.messaging-head {
  display: flex;
  align-items: flex-start;
  gap: 16rpx;
}

.messaging-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 68rpx;
  height: 68rpx;
  flex-shrink: 0;
  border-radius: 20rpx;
  background: linear-gradient(145deg, #5b4bd6 0%, #8b7cf6 100%);
  color: #ffffff;
  font-size: 30rpx;
  box-shadow: 0 10rpx 22rpx rgba(91, 75, 214, 0.24);
}

.messaging-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.messaging-kicker {
  font-size: 18rpx;
  font-weight: 800;
  letter-spacing: 1.4rpx;
  text-transform: uppercase;
  color: #6d5bd0;
}

.messaging-title {
  font-size: 28rpx;
  font-weight: 800;
  color: #18181b;
}

.messaging-hint {
  font-size: 21rpx;
  line-height: 1.45;
  color: #71717a;
}

.messaging-role-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  padding: 12rpx 16rpx;
  border-radius: 14rpx;
  background: #faf8ff;
  border: 1rpx solid #f0ecff;
}

.messaging-role-label {
  font-size: 19rpx;
  color: #8b7cf6;
}

.messaging-role-value {
  font-size: 20rpx;
  font-weight: 700;
  color: #3b2f86;
}

.messaging-actions {
  display: flex;
  gap: 12rpx;
}

.messaging-card :deep(button::after) {
  border: none;
}

.messaging-primary,
.messaging-secondary {
  margin: 0;
  height: 80rpx;
  line-height: 80rpx;
  border: none;
  border-radius: 18rpx;
  font-size: 23rpx;
  font-weight: 800;
}

.messaging-primary {
  flex: 1;
  background: linear-gradient(135deg, #e63946 0%, #ff6b5e 100%);
  color: #ffffff;
  box-shadow: 0 10rpx 22rpx rgba(230, 57, 70, 0.2);
}

.messaging-secondary {
  padding: 0 24rpx;
  background: #ffffff;
  border: 1rpx solid #ececef;
  color: #52525b;
}

.competition-card {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  background: #ffffff;
  border: 1rpx solid #eeeeef;
  border-radius: 12rpx;
  padding: 28rpx;
  box-shadow: 0 12rpx 32rpx rgba(24, 24, 27, 0.05);
}

.volunteer-card {
  display: flex;
  align-items: center;
  gap: 20rpx;
  background: $primary-gradient;
  border-radius: $radius-md;
  padding: 24rpx;
  box-shadow: $shadow-ambient;
}

.volunteer-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.volunteer-kicker {
  font-size: 22rpx;
  font-weight: 700;
  letter-spacing: 2rpx;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.8);
}

.volunteer-title {
  font-size: 26rpx;
  font-weight: 600;
  color: #ffffff;
  line-height: 1.4;
}

.volunteer-hint {
  font-size: 22rpx;
  color: rgba(255, 255, 255, 0.85);
  line-height: 1.4;
}

.volunteer-actions {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  gap: 10rpx;
}

.volunteer-task {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.volunteer-task-label {
  font-size: 20rpx;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.92);
}

.volunteer-refresh-btn {
  background: transparent;
  border: 1rpx solid rgba(255, 255, 255, 0.6);
  color: #ffffff;
}

.volunteer-open-btn {
  flex-shrink: 0;
  background: #ffffff;
  color: $primary;
  border: none;
  border-radius: $radius-md;
  padding: 12rpx 28rpx;
  font-size: 26rpx;
  font-weight: 700;
  margin: 0;
}

.volunteer-special-btn {
  background: rgba(255, 255, 255, 0.18);
  border: 1rpx solid rgba(255, 255, 255, 0.6);
  color: #ffffff;
}

.volunteer-special-btn[disabled] {
  opacity: 0.65;
}

.competition-header {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.competition-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
}

.competition-title {
  flex: 1;
  min-width: 0;
  font-size: 30rpx;
  font-weight: 700;
  color: $text-primary;
}

.competition-subtitle {
  font-size: 24rpx;
  color: $text-secondary;
}

.competition-loading {
  display: flex;
  justify-content: center;
  padding: 40rpx 0;
}

.competition-empty {
  display: flex;
  justify-content: center;
  min-height: 220rpx;
  padding: 0;
}

.competition-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.competition-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16rpx;
  background: $surface-container-low;
  border-radius: 12rpx;
}

.competition-item-left {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.competition-item-info {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
}

.competition-item-platform {
  font-size: 26rpx;
  font-weight: 600;
  color: $text-primary;
}

.competition-item-handle {
  font-size: 24rpx;
  color: $text-secondary;
}

.add-modal {
  display: flex;
  flex-direction: column;
  gap: 32rpx;
  padding: 32rpx;
}

.add-modal-title {
  font-size: 34rpx;
  font-weight: 700;
  color: $text-primary;
  text-align: center;
}

.form-item {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.form-label {
  font-size: 26rpx;
  font-weight: 600;
  color: $text-primary;
}

.name-modal-hint {
  margin-top: -18rpx;
  color: $text-secondary;
  font-size: 22rpx;
  line-height: 1.4;
}

</style>
