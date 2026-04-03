<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { searchStudents } from '@/app/data/api/activities.api';
import {
  useOrganizationDetail,
  useUpdateOrganization,
  useAssignPresident,
} from '@/app/data/queries/admin.queries';
import { useAuthStore } from '@/app/store/auth.store';
import type { StudentSearchResult } from '@/app/data/models/activity.models';

type EditableField = 'logo' | 'name' | 'description' | null;

const orgId = ref<number | null>(null);
const includeInactiveMembers = ref(false);
const authStore = useAuthStore();
const organizationQuery = useOrganizationDetail(orgId, {
  includeInactiveMembers,
});
const updateMutation = useUpdateOrganization(orgId);
const assignMutation = useAssignPresident(orgId);

const activeEditor = ref<EditableField>(null);
const draftLogoUrl = ref('');
const draftName = ref('');
const draftDescription = ref('');
const studentSearchQuery = ref('');
const studentSearchResults = ref<StudentSearchResult[]>([]);
const selectedStudent = ref<StudentSearchResult | null>(null);
const isSearchingStudents = ref(false);
const studentSearchError = ref('');
const showAssignForm = ref(false);
const successMessage = ref('');
const localAssignError = ref('');
let studentSearchTimer: ReturnType<typeof setTimeout> | null = null;
let studentSearchRequestId = 0;

const organization = computed(() => organizationQuery.data.value ?? null);
const president = computed(() => organization.value?.president ?? null);
const isLoadingOrg = computed(() => organizationQuery.isLoading.value);
const isLoadingPresident = computed(() => organizationQuery.isLoading.value);
const hasOrgError = computed(() => organizationQuery.isError.value);
const normalizedDraftLogoUrl = computed(() => {
  const value = draftLogoUrl.value.trim();
  return value ? value : null;
});
const normalizedDraftName = computed(() => draftName.value.trim());
const normalizedDraftDescription = computed(() => {
  const value = draftDescription.value.trim();
  return value ? value : null;
});
const canSaveLogo = computed(() =>
  activeEditor.value === 'logo'
  && organization.value !== null
  && normalizedDraftLogoUrl.value !== organization.value.logo_url
  && !updateMutation.isPending.value,
);
const canSaveName = computed(() =>
  activeEditor.value === 'name'
  && organization.value !== null
  && normalizedDraftName.value.length >= 3
  && normalizedDraftName.value.length <= 64
  && normalizedDraftName.value !== organization.value.name
  && !updateMutation.isPending.value,
);
const canSaveDescription = computed(() =>
  activeEditor.value === 'description'
  && organization.value !== null
  && normalizedDraftDescription.value !== (organization.value.description ?? null)
  && !updateMutation.isPending.value,
);
const canSubmitAssign = computed(() => selectedStudent.value !== null && !assignMutation.isPending.value);
const canToggleOrganizationState = computed(() => organization.value !== null && !updateMutation.isPending.value);
const creatorLine = computed(() => {
  const name = authStore.user.value?.name?.trim();
  const email = authStore.user.value?.email?.trim();

  if (name && email) {
    return `Created by ${name} (${email})`;
  }

  if (name) {
    return `Created by ${name}`;
  }

  if (email) {
    return `Created by ${email}`;
  }

  return `Created by ${organization.value?.created_by ?? 'Unknown user'}`;
});

const pageTitle = computed(() => organization.value?.name ?? 'Organization');
const orgStatusLabel = computed(() => organization.value?.is_active ? 'Active' : 'Inactive');
const orgStatusClass = computed(() => organization.value?.is_active ? 'od__status--active' : 'od__status--inactive');
const membersMetaLabel = computed(() => {
  if (!organization.value) {
    return '0';
  }

  if (includeInactiveMembers.value) {
    return `${organization.value.total_members} shown`;
  }

  return `${organization.value.total_members} active`;
});

function formatDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}

function syncDrafts() {
  draftLogoUrl.value = organization.value?.logo_url ?? '';
  draftName.value = organization.value?.name ?? '';
  draftDescription.value = organization.value?.description ?? '';
}

function openEditor(field: Exclude<EditableField, null>) {
  syncDrafts();
  activeEditor.value = field;
}

function cancelEditor() {
  activeEditor.value = null;
  syncDrafts();
}

async function saveLogo() {
  if (!orgId.value || !organization.value) return;

  try {
    await updateMutation.mutateAsync({
      logo_url: normalizedDraftLogoUrl.value,
    });
    successMessage.value = 'Organization logo updated successfully.';
    activeEditor.value = null;
    setTimeout(() => { successMessage.value = ''; }, 4000);
  } catch {
    // rendered via updateMutation.error
  }
}

async function saveName() {
  if (!orgId.value || !organization.value) return;

  const name = normalizedDraftName.value;
  if (name.length < 3 || name.length > 64) {
    return;
  }

  try {
    await updateMutation.mutateAsync({ name });
    successMessage.value = 'Organization name updated successfully.';
    activeEditor.value = null;
    setTimeout(() => { successMessage.value = ''; }, 4000);
  } catch {
    // rendered via updateMutation.error
  }
}

async function saveDescription() {
  if (!orgId.value || !organization.value) return;

  try {
    await updateMutation.mutateAsync({
      description: normalizedDraftDescription.value,
    });
    successMessage.value = 'Organization description updated successfully.';
    activeEditor.value = null;
    setTimeout(() => { successMessage.value = ''; }, 4000);
  } catch {
    // rendered via updateMutation.error
  }
}

async function toggleOrganizationState() {
  if (!orgId.value || !organization.value) return;

  try {
    await updateMutation.mutateAsync({
      is_active: !organization.value.is_active,
    });
    successMessage.value = organization.value.is_active
      ? 'Organization deactivated successfully.'
      : 'Organization activated successfully.';
    setTimeout(() => { successMessage.value = ''; }, 4000);
  } catch {
    // rendered via updateMutation.error
  }
}

function openAssignPopup() {
  showAssignForm.value = true;
  studentSearchQuery.value = '';
  studentSearchResults.value = [];
  selectedStudent.value = null;
  studentSearchError.value = '';
  localAssignError.value = '';
}

function toggleInactiveMembers() {
  includeInactiveMembers.value = !includeInactiveMembers.value;
}

function closeAssignPopup() {
  showAssignForm.value = false;
  studentSearchQuery.value = '';
  studentSearchResults.value = [];
  selectedStudent.value = null;
  isSearchingStudents.value = false;
  studentSearchError.value = '';
  if (studentSearchTimer) {
    clearTimeout(studentSearchTimer);
    studentSearchTimer = null;
  }
  localAssignError.value = '';
}

function updateStudentSearchQuery(value: string) {
  studentSearchQuery.value = value;
  selectedStudent.value = null;
  studentSearchError.value = '';
  if (localAssignError.value) {
    localAssignError.value = '';
  }
}

function selectStudent(student: StudentSearchResult) {
  selectedStudent.value = student;
  studentSearchQuery.value = `${student.name} · ${student.university_id}`;
  studentSearchResults.value = [];
  localAssignError.value = '';
}

async function handleAssign() {
  if (!orgId.value) return;

  if (!selectedStudent.value) {
    localAssignError.value = 'Search and select a student before assigning the president role.';
    return;
  }

  try {
    localAssignError.value = '';
    await assignMutation.mutateAsync({ student_id: selectedStudent.value.university_id });
    successMessage.value = 'President assigned successfully.';
    closeAssignPopup();
    setTimeout(() => { successMessage.value = ''; }, 4000);
  } catch {
    // rendered via assignMutation.error
  }
}

onLoad((query) => {
  const parsed = Number(query?.orgId ?? '');
  orgId.value = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  if (!authStore.user.value && authStore.isAuthenticated.value) {
    void authStore.hydrateSessionFromServer();
  }
});

watch(organization, () => {
  if (!activeEditor.value) {
    syncDrafts();
  }
}, { immediate: true });

watch(studentSearchQuery, (nextValue) => {
  if (studentSearchTimer) {
    clearTimeout(studentSearchTimer);
    studentSearchTimer = null;
  }

  const query = nextValue.trim();

  if (!showAssignForm.value || selectedStudent.value !== null && query === `${selectedStudent.value.name} · ${selectedStudent.value.university_id}`) {
    return;
  }

  if (query.length < 2) {
    studentSearchResults.value = [];
    isSearchingStudents.value = false;
    studentSearchError.value = '';
    return;
  }

  studentSearchTimer = setTimeout(async () => {
    const requestId = ++studentSearchRequestId;
    isSearchingStudents.value = true;

    try {
      const response = await searchStudents(query);

      if (requestId !== studentSearchRequestId) {
        return;
      }
      studentSearchResults.value = response.results;
      studentSearchError.value = '';
    } catch (error) {
      if (requestId !== studentSearchRequestId) {
        return;
      }
      studentSearchResults.value = [];
      studentSearchError.value = error instanceof Error ? error.message : 'Unable to search students right now.';
    } finally {
      if (requestId === studentSearchRequestId) {
        isSearchingStudents.value = false;
      }
    }
  }, 250);
});
</script>

<template>
  <view class="od">
    <app-topbar :title="pageTitle" roleLabel="Admin" navRole="admin" />

    <view class="od__header">
      <view v-if="isLoadingOrg" class="od__header-skeleton" />
      <template v-else-if="organization">
        <view class="od__header-top">
          <view class="od__logo-col">
            <view class="od__org-icon-wrap">
              <view class="od__org-icon">
                <image
                  v-if="organization.logo_url"
                  class="od__org-logo-image"
                  :src="organization.logo_url"
                  mode="aspectFill"
                />
                <text v-else class="od__org-icon-text">{{ organization.name.slice(0, 2).toUpperCase() }}</text>
              </view>
              <view class="od__edit-icon-btn od__edit-icon-btn--logo" @click="openEditor('logo')">
                <up-icon name="edit-pen" size="14" color="#0f172a" />
              </view>
            </view>

            <view v-if="activeEditor === 'logo'" class="od__inline-editor od__inline-editor--logo">
              <app-input
                :modelValue="draftLogoUrl"
                @update:modelValue="draftLogoUrl = $event"
                placeholder="Logo image URL"
              />
              <view class="od__inline-actions">
                <app-button variant="secondary" size="sm" @click="cancelEditor">Cancel</app-button>
                <app-button
                  variant="primary"
                  size="sm"
                  :loading="updateMutation.isPending.value"
                  :disabled="!canSaveLogo"
                  @click="saveLogo"
                >
                  Save
                </app-button>
              </view>
            </view>
          </view>

          <view :class="['od__status', orgStatusClass]">
            <view class="od__status-dot" />
            <text class="od__status-text">{{ orgStatusLabel }}</text>
          </view>
        </view>

        <view class="od__editable-line od__editable-line--name">
          <text v-if="activeEditor !== 'name'" class="od__org-name">{{ organization.name }}</text>
          <view v-else class="od__editable-input-wrap">
            <app-input
              :modelValue="draftName"
              @update:modelValue="draftName = $event"
              placeholder="Organization name"
              :maxlength="64"
            />
          </view>
          <view class="od__edit-icon-btn od__edit-icon-btn--inline" @click="openEditor('name')">
            <up-icon name="edit-pen" size="14" color="#334155" />
          </view>
        </view>

        <view v-if="activeEditor === 'name'" class="od__inline-actions od__inline-actions--text">
          <app-button variant="secondary" size="sm" @click="cancelEditor">Cancel</app-button>
          <app-button
            variant="primary"
            size="sm"
            :loading="updateMutation.isPending.value"
            :disabled="!canSaveName"
            @click="saveName"
          >
            Save
          </app-button>
        </view>

        <view class="od__editable-line od__editable-line--desc">
          <text v-if="activeEditor !== 'description' && organization.description" class="od__org-desc">{{ organization.description }}</text>
          <text v-else-if="activeEditor !== 'description'" class="od__org-desc od__org-desc--empty">No description provided</text>
          <textarea
            v-else
            class="od__inline-textarea"
            :value="draftDescription"
            :maxlength="500"
            auto-height
            placeholder="Describe the purpose of this organization"
            placeholder-class="od__inline-placeholder"
            @input="draftDescription = $event.detail.value"
          />
          <view class="od__edit-icon-btn od__edit-icon-btn--inline od__edit-icon-btn--desc" @click="openEditor('description')">
            <up-icon name="edit-pen" size="14" color="#334155" />
          </view>
        </view>

        <view v-if="activeEditor === 'description'" class="od__inline-actions od__inline-actions--text">
          <app-button variant="secondary" size="sm" @click="cancelEditor">Cancel</app-button>
          <app-button
            variant="primary"
            size="sm"
            :loading="updateMutation.isPending.value"
            :disabled="!canSaveDescription"
            @click="saveDescription"
          >
            Save
          </app-button>
        </view>

        <view class="od__org-meta">
          <text class="od__org-meta-text">{{ creatorLine }}</text>
        </view>
      </template>
    </view>

    <view class="od__content">
      <state-banner v-if="successMessage" tone="success" title="Updated" :message="successMessage" />
      <state-banner v-if="hasOrgError" tone="danger" title="Unable to load" message="Could not load organization data." />
      <state-banner
        v-if="updateMutation.isError.value"
        tone="danger"
        title="Update failed"
        :message="updateMutation.error.value instanceof Error ? updateMutation.error.value.message : 'Unable to update organization details.'"
      />
      <state-banner
        v-if="localAssignError"
        tone="danger"
        title="Assignment unavailable"
        :message="localAssignError"
      />
      <state-banner
        v-if="assignMutation.isError.value"
        tone="danger"
        title="Assignment failed"
        :message="assignMutation.error.value instanceof Error ? assignMutation.error.value.message : 'Unable to assign president.'"
      />

      <template v-if="organization">
        <app-card variant="elevated" padding="md">
          <view class="od__summary-card">
            <view class="od__summary-copy">
              <text class="od__summary-title">Organization status</text>
              <text class="od__summary-text">
                {{ organization.is_active ? 'Visible for new assignments and administration.' : 'Paused. Existing records remain visible, but the organization is marked inactive.' }}
              </text>
            </view>

            <view class="od__summary-stats">
              <view class="od__summary-stat">
                <text class="od__summary-stat-label">Members</text>
                <text class="od__summary-stat-value">{{ organization.total_members }}</text>
              </view>
              <view class="od__summary-stat">
                <text class="od__summary-stat-label">President</text>
                <text class="od__summary-stat-value">{{ president ? 'Assigned' : 'Open' }}</text>
              </view>
            </view>

            <app-button
              variant="secondary"
              size="md"
              :block="true"
              :loading="updateMutation.isPending.value"
              :disabled="!canToggleOrganizationState"
              @click="toggleOrganizationState"
            >
              {{ organization.is_active ? 'Deactivate organization' : 'Activate organization' }}
            </app-button>
          </view>
        </app-card>

        <view class="od__section">
          <view class="od__section-hd">
            <view class="od__section-dot" />
            <text class="od__section-title">President</text>
          </view>

          <view v-if="isLoadingPresident" class="od__pres-skeleton">
            <view class="od__pres-skeleton-avatar" />
            <view class="od__pres-skeleton-lines">
              <view class="od__pres-skeleton-line od__pres-skeleton-line--wide" />
              <view class="od__pres-skeleton-line od__pres-skeleton-line--med" />
              <view class="od__pres-skeleton-line od__pres-skeleton-line--narrow" />
            </view>
          </view>

          <view v-else-if="president" class="od__pres-card">
            <view class="od__pres-top">
              <view class="od__pres-avatar">
                <text class="od__pres-avatar-text">{{ getInitials(president.name) }}</text>
              </view>
              <view class="od__pres-details">
                <text class="od__pres-name">{{ president.name }}</text>
                <text class="od__pres-email">{{ president.email }}</text>
              </view>
            </view>

            <view class="od__pres-fields">
              <view class="od__pres-field">
                <text class="od__pres-field-label">Department</text>
                <text class="od__pres-field-value">{{ president.department }}</text>
              </view>
              <view class="od__pres-field">
                <text class="od__pres-field-label">Year</text>
                <text class="od__pres-field-value">{{ president.year }}</text>
              </view>
              <view class="od__pres-field">
                <text class="od__pres-field-label">Assigned</text>
                <text class="od__pres-field-value">{{ formatDate(president.assigned_at) }}</text>
              </view>
            </view>

            <view class="od__pres-action">
              <app-button variant="ghost" size="sm" @click="openAssignPopup">
                Reassign president
              </app-button>
            </view>
          </view>

          <view v-else class="od__pres-empty">
            <view class="od__pres-empty-ring">
              <view class="od__pres-empty-ring-inner">
                <up-icon name="account" size="22" color="var(--ds-muted-foreground)" />
              </view>
            </view>
            <view class="od__pres-empty-body">
              <text class="od__pres-empty-title">No president assigned</text>
              <text class="od__pres-empty-hint">Assign a student to grant them president privileges for this organization.</text>
              <view class="od__pres-empty-action">
                <app-button variant="primary" size="md" :block="true" @click="openAssignPopup">
                  Assign President
                </app-button>
              </view>
            </view>
          </view>
        </view>

        <view class="od__section">
          <view class="od__section-hd">
            <view class="od__section-headline">
              <view class="od__section-dot" />
              <text class="od__section-title">Members</text>
              <text class="od__section-meta">{{ membersMetaLabel }}</text>
            </view>

            <view
              :class="['od__filter-chip', includeInactiveMembers && 'od__filter-chip--active']"
              @click="toggleInactiveMembers"
            >
              <text>{{ includeInactiveMembers ? 'Hide inactive' : 'Show inactive' }}</text>
            </view>
          </view>

          <empty-state
            v-if="!organization.members.length"
            title="No members found"
            message="Member records from the organization detail endpoint will appear here."
          />

          <view v-else class="od__members-list">
            <view v-for="member in organization.members" :key="member.role_id" class="od__member-card">
              <view class="od__member-top">
                <view class="od__member-avatar">
                  <text class="od__member-avatar-text">{{ getInitials(member.name) }}</text>
                </view>
                <view class="od__member-copy">
                  <view class="od__member-heading">
                    <text class="od__member-name">{{ member.name }}</text>
                    <text class="od__member-role">{{ member.role.replaceAll('_', ' ') }}</text>
                  </view>
                  <text class="od__member-email">{{ member.email }}</text>
                </view>
                <status-badge :status="member.is_active ? 'active' : 'inactive'" size="sm" />
              </view>

              <view class="od__member-meta-row">
                <text class="od__member-meta">{{ member.student_id }} · {{ member.department }} · Year {{ member.year }}</text>
                <text class="od__member-meta">Assigned {{ formatDate(member.assigned_at) }}</text>
              </view>
            </view>
          </view>
        </view>
      </template>

      <empty-state
        v-if="!isLoadingOrg && !hasOrgError && !organization"
        title="Organization not found"
        message="This organization may have been removed or the link is invalid."
      />
    </view>

    <view v-if="showAssignForm" class="od__popup-backdrop" @click="closeAssignPopup">
      <view class="od__popup" @click.stop>
        <view class="od__popup-head">
          <text class="od__popup-title">{{ president ? 'Reassign President' : 'Assign President' }}</text>
          <view class="od__popup-close" @click="closeAssignPopup">
            <up-icon name="close" size="16" color="var(--ds-muted-foreground)" />
          </view>
        </view>

        <view class="od__popup-body">
          <view class="od__assign-input-row">
            <view class="od__assign-input-wrap">
              <app-input
                :modelValue="studentSearchQuery"
                @update:modelValue="updateStudentSearchQuery"
                type="text"
                placeholder="Search by student ID or name"
                :maxlength="80"
              />
            </view>
          </view>

          <view v-if="studentSearchError" class="od__assign-search-error">
            <text class="od__assign-search-error-text">{{ studentSearchError }}</text>
          </view>

          <view v-if="selectedStudent" class="od__assign-selected">
            <view class="od__assign-selected-copy">
              <text class="od__assign-selected-name">{{ selectedStudent.name }}</text>
              <text class="od__assign-selected-meta">{{ selectedStudent.university_id }} · {{ selectedStudent.department }} · Year {{ selectedStudent.year }}</text>
            </view>
            <app-button variant="ghost" size="sm" @click="selectedStudent = null">Change</app-button>
          </view>

          <view v-else-if="isSearchingStudents" class="od__assign-search-state">
            <text class="od__assign-search-state-text">Searching students...</text>
          </view>

          <view v-else-if="studentSearchQuery.trim().length >= 2 && studentSearchResults.length > 0" class="od__assign-results">
            <view
              v-for="student in studentSearchResults"
              :key="student.student_id"
              class="od__assign-result"
              @click="selectStudent(student)"
            >
              <view class="od__assign-result-copy">
                <text class="od__assign-result-name">{{ student.name }}</text>
                <text class="od__assign-result-meta">{{ student.university_id }} · {{ student.department }} · Year {{ student.year }}</text>
              </view>
              <up-icon name="arrow-right" size="14" color="var(--ds-muted-foreground)" />
            </view>
          </view>

          <view v-else-if="studentSearchQuery.trim().length >= 2" class="od__assign-search-state">
            <text class="od__assign-search-state-text">No matching students found.</text>
          </view>

          <app-button
            variant="primary"
            size="md"
            :block="true"
            :loading="assignMutation.isPending.value"
            :disabled="!canSubmitAssign"
            @click="handleAssign"
          >
            {{ president ? 'Reassign President' : 'Assign President' }}
          </app-button>
        </view>
      </view>
    </view>

    <app-bottom-nav roleLabel="Admin" navRole="admin" />
  </view>
</template>

<style scoped>
.od {
  min-height: 100vh;
  background: var(--ds-background);
  padding-bottom: 160rpx;
  box-sizing: border-box;
}

.od__header {
  padding: 20rpx 32rpx 0;
  position: relative;
  overflow: hidden;
}

.od__header::before {
  content: '';
  position: absolute;
  top: -120rpx;
  right: -80rpx;
  width: 400rpx;
  height: 400rpx;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(220, 38, 38, 0.10) 0%, transparent 70%);
  pointer-events: none;
}

.od__header-skeleton {
  height: 260rpx;
  border-radius: var(--ds-radius-xl);
  background: linear-gradient(90deg, var(--ds-muted) 25%, #e8edf5 50%, var(--ds-muted) 75%);
  background-size: 200% 100%;
  animation: od-shimmer 1.5s ease-in-out infinite;
}

.od__header-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24rpx;
  margin-bottom: 20rpx;
}

.od__logo-col {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  min-width: 0;
}

.od__org-icon-wrap {
  position: relative;
  width: 96rpx;
  height: 96rpx;
}

.od__org-icon {
  width: 96rpx;
  height: 96rpx;
  border-radius: 28rpx;
  background: linear-gradient(135deg, var(--ds-accent), var(--ds-accent-secondary));
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8rpx 24rpx rgba(220, 38, 38, 0.28);
  overflow: hidden;
}

.od__org-logo-image {
  width: 100%;
  height: 100%;
}

.od__org-icon-text {
  font-size: 34rpx;
  font-weight: 800;
  color: #ffffff;
  font-family: var(--ds-font-body);
  letter-spacing: -0.02em;
}

.od__edit-icon-btn {
  width: 44rpx;
  height: 44rpx;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.96);
  border: 1rpx solid rgba(148, 163, 184, 0.3);
  box-shadow: 0 8rpx 20rpx rgba(15, 23, 42, 0.08);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.od__edit-icon-btn--logo {
  position: absolute;
  right: -8rpx;
  bottom: -8rpx;
}

.od__edit-icon-btn--inline {
  margin-top: 10rpx;
}

.od__edit-icon-btn--desc {
  align-self: flex-start;
}

.od__status {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  padding: 8rpx 20rpx;
  border-radius: var(--ds-radius-pill);
}

.od__status--active {
  background: rgba(34, 197, 94, 0.08);
  border: 1rpx solid rgba(34, 197, 94, 0.22);
}

.od__status--inactive {
  background: rgba(220, 38, 38, 0.06);
  border: 1rpx solid rgba(220, 38, 38, 0.18);
}

.od__status-dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
}

.od__status--active .od__status-dot { background: #22c55e; }
.od__status--inactive .od__status-dot { background: #dc2626; }

.od__status-text {
  font-size: 22rpx;
  font-weight: 600;
}

.od__status--active .od__status-text { color: #16a34a; }
.od__status--inactive .od__status-text { color: #dc2626; }

.od__editable-line {
  display: flex;
  align-items: flex-start;
  gap: 12rpx;
}

.od__editable-line--name {
  align-items: center;
  justify-content: flex-start;
}

.od__editable-line--desc {
  margin-top: 2rpx;
}

.od__editable-input-wrap {
  flex: 1;
  min-width: 0;
}

.od__org-name {
  font-family: var(--ds-font-display);
  font-size: 56rpx;
  line-height: 1.08;
  color: var(--ds-foreground);
  display: block;
}

.od__org-desc {
  font-size: 28rpx;
  color: var(--ds-muted-foreground);
  line-height: 1.45;
  display: block;
  flex: 1;
  min-width: 0;
}

.od__org-desc--empty {
  font-style: italic;
  color: rgba(100, 116, 139, 0.6);
}

.od__inline-editor {
  width: min(560rpx, calc(100vw - 128rpx));
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.od__inline-textarea {
  width: 100%;
  min-height: 136rpx;
  border-radius: var(--ds-radius-md);
  border: 2rpx solid var(--ds-border);
  background: var(--ds-card);
  padding: 22rpx 24rpx;
  box-sizing: border-box;
  font-size: 28rpx;
  line-height: 1.5;
  color: var(--ds-foreground);
  flex: 1;
}

.od__inline-placeholder {
  color: var(--ds-muted-foreground);
  font-size: 28rpx;
}

.od__inline-actions {
  display: flex;
  gap: 12rpx;
}

.od__inline-actions--text {
  margin: 8rpx 0 10rpx;
}

.od__inline-actions :deep(.app-btn) {
  flex: 1;
}

.od__org-meta {
  padding-top: 16rpx;
  border-top: 1rpx solid var(--ds-border);
}

.od__org-meta-text {
  font-size: 22rpx;
  font-family: var(--ds-font-mono);
  color: var(--ds-muted-foreground);
  letter-spacing: 0.02em;
}

.od__content {
  padding: 32rpx 32rpx 0;
  display: flex;
  flex-direction: column;
  gap: 36rpx;
}

.od__section {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.od__section-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18rpx;
}

.od__section-headline {
  display: flex;
  align-items: center;
  gap: 14rpx;
  min-width: 0;
}

.od__section-dot {
  width: 10rpx;
  height: 10rpx;
  border-radius: 50%;
  background: var(--ds-muted-foreground);
  flex-shrink: 0;
}

.od__section-dot--accent {
  background: var(--ds-accent);
}

.od__section-title {
  font-size: 30rpx;
  font-weight: 700;
  font-family: var(--ds-font-display);
  color: var(--ds-foreground);
}

.od__section-meta {
  font-size: 22rpx;
  color: var(--ds-muted-foreground);
  font-family: var(--ds-font-mono);
}

.od__filter-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 58rpx;
  padding: 0 20rpx;
  border-radius: var(--ds-radius-pill);
  border: 2rpx solid rgba(15, 23, 42, 0.08);
  background: rgba(255, 255, 255, 0.92);
  font-size: 22rpx;
  font-weight: 600;
  color: var(--ds-muted-foreground);
  font-family: var(--ds-font-mono);
  white-space: nowrap;
}

.od__filter-chip--active {
  border-color: rgba(220, 38, 38, 0.16);
  background: rgba(220, 38, 38, 0.08);
  color: var(--ds-accent);
}

.od__summary-card {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.od__summary-copy {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.od__summary-title {
  font-size: 30rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.od__summary-text {
  font-size: 25rpx;
  line-height: 1.5;
  color: var(--ds-muted-foreground);
}

.od__summary-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16rpx;
}

.od__summary-stat {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  padding: 22rpx 24rpx;
  border-radius: 22rpx;
  background: rgba(248, 250, 252, 0.86);
  border: 2rpx solid rgba(15, 23, 42, 0.06);
}

.od__summary-stat-label {
  font-size: 20rpx;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  font-family: var(--ds-font-mono);
  color: var(--ds-muted-foreground);
}

.od__summary-stat-value {
  font-size: 34rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.od__members-list {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.od__member-card {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding: 28rpx;
  border-radius: var(--ds-radius-xl);
  border: 2rpx solid var(--ds-border);
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.98), rgba(248, 250, 252, 0.84));
  box-shadow: var(--ds-shadow-sm);
}

.od__member-top {
  display: flex;
  align-items: center;
  gap: 18rpx;
}

.od__member-avatar {
  width: 74rpx;
  height: 74rpx;
  border-radius: 24rpx;
  background: rgba(220, 38, 38, 0.1);
  color: var(--ds-accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.od__member-avatar-text {
  font-size: 26rpx;
  font-weight: 800;
}

.od__member-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.od__member-heading {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-wrap: wrap;
}

.od__member-name {
  font-size: 28rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.od__member-role {
  padding: 6rpx 14rpx;
  border-radius: 999rpx;
  background: rgba(220, 38, 38, 0.08);
  color: var(--ds-accent);
  font-size: 20rpx;
  font-family: var(--ds-font-mono);
  text-transform: uppercase;
}

.od__member-email {
  font-size: 23rpx;
  color: var(--ds-muted-foreground);
}

.od__member-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  flex-wrap: wrap;
}

.od__member-meta {
  font-size: 22rpx;
  color: var(--ds-muted-foreground);
}

.od__pres-card {
  background: var(--ds-card);
  border: 2rpx solid var(--ds-border);
  border-radius: var(--ds-radius-xl);
  overflow: hidden;
  box-shadow: var(--ds-shadow-md);
}

.od__pres-top {
  display: flex;
  align-items: center;
  gap: 24rpx;
  padding: 32rpx 32rpx 0;
}

.od__pres-avatar {
  width: 96rpx;
  height: 96rpx;
  border-radius: 50%;
  background: linear-gradient(135deg, var(--ds-accent), var(--ds-accent-secondary));
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-shadow: 0 6rpx 16rpx rgba(220, 38, 38, 0.24);
}

.od__pres-avatar-text {
  font-size: 32rpx;
  font-weight: 700;
  color: #ffffff;
  font-family: var(--ds-font-body);
}

.od__pres-details {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  flex: 1;
  min-width: 0;
}

.od__pres-name {
  font-size: 32rpx;
  font-weight: 700;
  color: var(--ds-foreground);
  line-height: 1.2;
}

.od__pres-email {
  font-size: 24rpx;
  color: var(--ds-accent);
  line-height: 1.35;
}

.od__pres-fields {
  display: flex;
  gap: 0;
  padding: 24rpx 32rpx;
  margin-top: 20rpx;
  border-top: 1rpx solid var(--ds-border);
}

.od__pres-field {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
}

.od__pres-field + .od__pres-field {
  padding-left: 24rpx;
  border-left: 1rpx solid var(--ds-border);
}

.od__pres-field-label {
  font-size: 20rpx;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--ds-muted-foreground);
  font-family: var(--ds-font-mono);
}

.od__pres-field-value {
  font-size: 26rpx;
  font-weight: 600;
  color: var(--ds-foreground);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.od__pres-action {
  padding: 16rpx 32rpx 24rpx;
  display: flex;
  justify-content: flex-end;
}

.od__pres-skeleton {
  display: flex;
  align-items: center;
  gap: 24rpx;
  padding: 32rpx;
  background: var(--ds-card);
  border: 2rpx solid var(--ds-border);
  border-radius: var(--ds-radius-xl);
}

.od__pres-skeleton-avatar {
  width: 96rpx;
  height: 96rpx;
  border-radius: 50%;
  background: linear-gradient(90deg, var(--ds-muted) 25%, #e8edf5 50%, var(--ds-muted) 75%);
  background-size: 200% 100%;
  animation: od-shimmer 1.5s ease-in-out infinite;
  flex-shrink: 0;
}

.od__pres-skeleton-lines {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.od__pres-skeleton-line {
  height: 24rpx;
  border-radius: 6rpx;
  background: linear-gradient(90deg, var(--ds-muted) 25%, #e8edf5 50%, var(--ds-muted) 75%);
  background-size: 200% 100%;
  animation: od-shimmer 1.5s ease-in-out infinite;
}

.od__pres-skeleton-line--wide { width: 80%; }
.od__pres-skeleton-line--med { width: 55%; }
.od__pres-skeleton-line--narrow { width: 35%; }

.od__pres-empty {
  display: flex;
  align-items: center;
  gap: 24rpx;
  padding: 36rpx 32rpx;
  background: var(--ds-card);
  border: 2rpx dashed rgba(220, 38, 38, 0.22);
  border-radius: var(--ds-radius-xl);
}

.od__pres-empty-ring {
  width: 88rpx;
  height: 88rpx;
  border-radius: 50%;
  background: linear-gradient(135deg, rgba(220, 38, 38, 0.08), rgba(220, 38, 38, 0.04));
  border: 2rpx solid rgba(220, 38, 38, 0.14);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.od__pres-empty-ring-inner {
  width: 60rpx;
  height: 60rpx;
  border-radius: 50%;
  background: rgba(220, 38, 38, 0.06);
  display: flex;
  align-items: center;
  justify-content: center;
}

.od__pres-empty-body {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  flex: 1;
  min-width: 0;
}

.od__pres-empty-title {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--ds-foreground);
}

.od__pres-empty-hint {
  font-size: 24rpx;
  color: var(--ds-muted-foreground);
  line-height: 1.45;
}

.od__pres-empty-action {
  margin-top: 18rpx;
}

.od__popup-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.36);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  z-index: 50;
  padding: 32rpx;
  box-sizing: border-box;
}

.od__popup {
  width: 100%;
  max-width: 720rpx;
  background: var(--ds-card);
  border-radius: 32rpx 32rpx 0 0;
  box-shadow: 0 -12rpx 48rpx rgba(15, 23, 42, 0.16);
  overflow: hidden;
}

.od__popup-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 28rpx 32rpx 0;
}

.od__popup-title {
  font-size: 30rpx;
  font-weight: 700;
  font-family: var(--ds-font-display);
  color: var(--ds-foreground);
}

.od__popup-close {
  width: 52rpx;
  height: 52rpx;
  border-radius: 50%;
  background: var(--ds-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.od__popup-body {
  padding: 24rpx 32rpx 40rpx;
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.od__assign-input-row {
  display: flex;
  gap: 16rpx;
}

.od__assign-input-wrap {
  flex: 1;
  min-width: 0;
}

.od__assign-selected,
.od__assign-search-error,
.od__assign-search-state,
.od__assign-results {
  border-radius: var(--ds-radius-lg);
  border: 1rpx solid var(--ds-border);
  background: rgba(248, 250, 252, 0.9);
}

.od__assign-search-error {
  padding: 20rpx 22rpx;
  border-color: rgba(220, 38, 38, 0.18);
  background: rgba(254, 242, 242, 0.96);
}

.od__assign-search-error-text {
  font-size: 22rpx;
  line-height: 1.45;
  color: #b91c1c;
}

.od__assign-selected {
  padding: 20rpx 22rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
}

.od__assign-selected-copy,
.od__assign-result-copy {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  min-width: 0;
  flex: 1;
}

.od__assign-selected-name,
.od__assign-result-name {
  font-size: 26rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.od__assign-selected-meta,
.od__assign-result-meta,
.od__assign-search-state-text {
  font-size: 22rpx;
  line-height: 1.4;
  color: var(--ds-muted-foreground);
}

.od__assign-search-state {
  padding: 22rpx 24rpx;
}

.od__assign-results {
  overflow: hidden;
}

.od__assign-result {
  padding: 20rpx 22rpx;
  display: flex;
  align-items: center;
  gap: 18rpx;
}

.od__assign-result + .od__assign-result {
  border-top: 1rpx solid var(--ds-border);
}

@keyframes od-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
</style>
