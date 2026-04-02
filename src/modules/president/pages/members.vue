<script setup lang="ts">
import { computed, ref } from 'vue';
import { onLoad, onShow } from '@dcloudio/uni-app';
import type { OrgRole } from '@/app/data/models/auth.models';
import type {
  OrganizationMemberResponse,
  OrganizationStudentSearchResult,
} from '@/app/data/models/organization-member.models';
import {
  addOrganizationMember,
  getOrganizationMembers,
  searchOrganizationStudents,
  deactivateOrganizationMember,
} from '@/app/data/api/president.api';
import { useAuthStore } from '@/app/store/auth.store';
import { formatDateTime } from '@/app/core/utils/formatters';

const authStore = useAuthStore();

const orgId = ref<number | null>(null);
const members = ref<OrganizationMemberResponse[]>([]);
const isLoading = ref(false);
const isSearching = ref(false);
const isSaving = ref(false);
const isDeleting = ref(false);
const currentTab = ref<'active' | 'inactive'>('active');
const errorMessage = ref('');
const message = ref('');

const showAddPopup = ref(false);
const searchQuery = ref('');
const searchResults = ref<OrganizationStudentSearchResult[]>([]);
const selectedSearchStudent = ref<OrganizationStudentSearchResult | null>(null);
const selectedRole = ref<Extract<OrgRole, 'MEMBER' | 'VICE_PRESIDENT'>>('MEMBER');
const addError = ref('');

const selectedMember = ref<OrganizationMemberResponse | null>(null);

const presidentOrg = computed(() =>
  authStore.user.value?.organization_roles.find((role) => role.role === 'PRESIDENT' && role.is_active) ?? null,
);
const selectedSearchMissingUserId = computed(() => Boolean(selectedSearchStudent.value && !selectedSearchStudent.value.user_id));
const canSubmitAdd = computed(() => Boolean(selectedSearchStudent.value?.user_id) && !isSaving.value);
const activeMembers = computed(() => members.value.filter((member) => member.is_active));
const inactiveMembers = computed(() => members.value.filter((member) => !member.is_active));
const displayedMembers = computed(() => (currentTab.value === 'active' ? activeMembers.value : inactiveMembers.value));
const memberCount = computed(() => displayedMembers.value.length);

async function ensureOrgId() {
  if (orgId.value) {
    return orgId.value;
  }

  if (!authStore.user.value && authStore.isAuthenticated.value) {
    await authStore.hydrateSessionFromServer();
  }

  const resolvedOrgId = presidentOrg.value?.org_id ?? null;
  orgId.value = resolvedOrgId;

  return resolvedOrgId;
}

async function loadMembers() {
  const resolvedOrgId = await ensureOrgId();
  if (!resolvedOrgId || isLoading.value) {
    return;
  }

  isLoading.value = true;
  errorMessage.value = '';

  try {
    const response = await getOrganizationMembers(resolvedOrgId, {
      skip: 0,
      limit: 200,
      include_inactive: true,
    });
    members.value = response.members;
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Failed to load organization members.';
  } finally {
    isLoading.value = false;
  }
}

function resetAddPopup() {
  showAddPopup.value = false;
  searchQuery.value = '';
  searchResults.value = [];
  selectedSearchStudent.value = null;
  selectedRole.value = 'MEMBER';
  addError.value = '';
}

function openAddPopup() {
  message.value = '';
  addError.value = '';
  showAddPopup.value = true;
}

function closeAddPopup() {
  resetAddPopup();
}

async function runSearch() {
  const resolvedOrgId = await ensureOrgId();
  if (!resolvedOrgId) {
    addError.value = 'No active president organization was found.';
    return;
  }

  if (searchQuery.value.trim().length < 2) {
    addError.value = 'Enter at least two characters to search by student ID.';
    return;
  }

  isSearching.value = true;
  addError.value = '';
  selectedSearchStudent.value = null;

  try {
    const response = await searchOrganizationStudents(resolvedOrgId, searchQuery.value.trim());
    searchResults.value = response.results;
  } catch (error) {
    addError.value = error instanceof Error ? error.message : 'Student search failed.';
    searchResults.value = [];
  } finally {
    isSearching.value = false;
  }
}

function selectSearchStudent(student: OrganizationStudentSearchResult) {
  selectedSearchStudent.value = student;
}

async function submitAddMember() {
  const resolvedOrgId = await ensureOrgId();
  if (!resolvedOrgId || !selectedSearchStudent.value?.user_id || isSaving.value) {
    return;
  }

  isSaving.value = true;
  addError.value = '';

  try {
    await addOrganizationMember(resolvedOrgId, {
      student_user_id: selectedSearchStudent.value.user_id,
      role: selectedRole.value,
    });
    message.value = 'Member added.';
    resetAddPopup();
    await loadMembers();
  } catch (error) {
    addError.value = error instanceof Error ? error.message : 'Unable to add member.';
  } finally {
    isSaving.value = false;
  }
}

function openMember(member: OrganizationMemberResponse) {
  message.value = '';
  selectedMember.value = member;
}

function closeMemberPopup() {
  selectedMember.value = null;
}

async function resolveDeleteStudentId(member: OrganizationMemberResponse) {
  const resolvedOrgId = await ensureOrgId();
  if (!resolvedOrgId) {
    return null;
  }

  const response = await searchOrganizationStudents(resolvedOrgId, member.student_id);
  const exactMatch = response.results.find((entry) => entry.university_id === member.student_id);

  return exactMatch?.student_id ?? null;
}

async function deleteSelectedMember() {
  const member = selectedMember.value;
  const resolvedOrgId = await ensureOrgId();
  if (!member || !resolvedOrgId || isDeleting.value) {
    return;
  }

  const confirmed = await new Promise<boolean>((resolve) => {
    uni.showModal({
      title: 'Delete member',
      content: `Delete ${member.name} (${member.student_id}) from this organization?`,
      confirmColor: '#DC2626',
      success: (result) => resolve(Boolean(result.confirm)),
      fail: () => resolve(false),
    });
  });

  if (!confirmed) {
    return;
  }

  isDeleting.value = true;
  errorMessage.value = '';

  try {
    const deleteStudentId = await resolveDeleteStudentId(member);
    if (!deleteStudentId) {
      throw new Error('Unable to resolve this member for deletion. The member search endpoint may not be available yet.');
    }

    await deactivateOrganizationMember(resolvedOrgId, deleteStudentId);
    message.value = 'Member removed.';
    closeMemberPopup();
    await loadMembers();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to delete member.';
  } finally {
    isDeleting.value = false;
  }
}

function setTab(tab: 'active' | 'inactive') {
  currentTab.value = tab;
}

function memberStatusClass(member: OrganizationMemberResponse) {
  return member.is_active ? 'president-badge president-badge--success' : 'president-badge president-badge--muted';
}

function roleBadgeClass(role: OrgRole) {
  return role === 'VICE_PRESIDENT'
    ? 'president-badge president-badge--solid'
    : 'president-badge president-badge--muted';
}

onLoad((query) => {
  const parsedOrgId = Number(query?.orgId ?? '');
  orgId.value = Number.isFinite(parsedOrgId) && parsedOrgId > 0 ? parsedOrgId : null;
  void loadMembers();
});

onShow(() => {
  void loadMembers();
});
</script>

<template>
  <role-shell
    class="members-page"
    title="Members"
    :subtitle="presidentOrg ? `Managing ${presidentOrg.org_name}` : ''"
    roleLabel="President"
    :showBack="false"
  >
    <template #actions>
      <app-button variant="primary" size="sm" @click="openAddPopup">
        <up-icon name="plus" size="16" color="currentColor" />
        <text>Add member</text>
      </app-button>
    </template>

    <state-banner v-if="message" tone="success" title="Members updated" :message="message" />
    <state-banner v-if="errorMessage" tone="danger" title="Members unavailable" :message="errorMessage" />

    <up-skeleton v-if="isLoading && !members.length" rows="5" title :loading="true" />

    <empty-state
      v-else-if="!presidentOrg"
      title="Workspace unavailable"
      message="No active president role found."
    />

    <view v-else class="members-page__content">
      <view class="members-tabs">
        <view
          :class="['members-tabs__item', currentTab === 'active' && 'members-tabs__item--active']"
          @click="setTab('active')"
        >
          <text :class="['members-tabs__label', currentTab === 'active' && 'members-tabs__label--active']">Active</text>
          <text :class="['members-tabs__count', currentTab === 'active' && 'members-tabs__count--active']">{{ activeMembers.length }}</text>
        </view>
        <view
          :class="['members-tabs__item', currentTab === 'inactive' && 'members-tabs__item--active']"
          @click="setTab('inactive')"
        >
          <text :class="['members-tabs__label', currentTab === 'inactive' && 'members-tabs__label--active']">Inactive</text>
          <text :class="['members-tabs__count', currentTab === 'inactive' && 'members-tabs__count--active']">{{ inactiveMembers.length }}</text>
        </view>
      </view>

      <app-card variant="default" padding="md" class="members-surface">
        <view class="members-surface__head">
          <text class="members-surface__title">Organization Members</text>
          <text class="members-surface__count">{{ memberCount }}</text>
        </view>

        <empty-state
          v-if="!displayedMembers.length"
          :title="currentTab === 'active' ? 'No active members' : 'No inactive members'"
          :message="currentTab === 'active' ? 'Add a member to this organization.' : 'Inactive members will appear here after they are removed.'"
        />

        <view v-else class="members-list">
          <view
            v-for="member in displayedMembers"
            :key="member.role_id"
            class="members-list__row"
            @click="openMember(member)"
          >
            <view class="members-list__main">
              <text class="members-list__name">{{ member.name }}</text>
              <text class="members-list__meta">{{ member.student_id }} · {{ member.department }} · Year {{ member.year }}</text>
            </view>
            <view class="members-list__badges">
              <text :class="roleBadgeClass(member.role)">{{ member.role }}</text>
              <text :class="memberStatusClass(member)">{{ member.is_active ? 'Active' : 'Inactive' }}</text>
            </view>
          </view>
        </view>
      </app-card>
    </view>

    <view v-if="showAddPopup" class="members-popup-backdrop" @click="closeAddPopup">
      <view class="members-popup" @click.stop>
        <view class="members-popup__head">
          <text class="members-popup__title">Add member</text>
          <view class="members-popup__close" @click="closeAddPopup">
            <up-icon name="close" size="16" color="var(--ds-muted-foreground)" />
          </view>
        </view>

        <view class="members-popup__body">
          <view class="members-form-section">
            <text class="members-form-section__label">Student ID</text>
            <app-input
              :modelValue="searchQuery"
              @update:modelValue="searchQuery = $event"
              placeholder="Search by student ID"
              :maxlength="80"
            />
          </view>

          <app-button variant="secondary" size="md" :block="true" :loading="isSearching" @click="runSearch">
            <up-icon name="search" size="16" color="currentColor" />
            <text>Search student</text>
          </app-button>

          <state-banner v-if="addError" tone="danger" title="Add member blocked" :message="addError" />

          <view v-if="selectedSearchStudent" class="members-selected">
            <view class="members-selected__copy">
              <text class="members-selected__name">{{ selectedSearchStudent.name }}</text>
              <text class="members-selected__meta">
                {{ selectedSearchStudent.university_id }} · {{ selectedSearchStudent.department }} · Year {{ selectedSearchStudent.year }}
              </text>
            </view>
            <app-button variant="ghost" size="sm" @click="selectedSearchStudent = null">Change</app-button>
          </view>

          <state-banner
            v-if="selectedSearchMissingUserId"
            tone="danger"
            title="Search incomplete"
            message="This search result does not include a user ID yet, so member assignment cannot be submitted."
          />

          <view v-if="!selectedSearchStudent && searchResults.length" class="members-search-results">
            <view
              v-for="student in searchResults"
              :key="`${student.student_id}-${student.university_id}`"
              class="members-search-result"
              @click="selectSearchStudent(student)"
            >
              <view class="members-search-result__copy">
                <text class="members-search-result__name">{{ student.name }}</text>
                <text class="members-search-result__meta">
                  {{ student.university_id }} · {{ student.department }} · Year {{ student.year }}
                </text>
              </view>
              <up-icon name="arrow-right" size="14" color="var(--ds-muted-foreground)" />
            </view>
          </view>

          <view class="members-form-section">
            <text class="members-form-section__label">Role</text>
            <view class="members-role-row">
              <view
                :class="['president-select-chip', selectedRole === 'MEMBER' && 'president-select-chip--active']"
                @click="selectedRole = 'MEMBER'"
              >
                <text>MEMBER</text>
              </view>
              <view
                :class="['president-select-chip', selectedRole === 'VICE_PRESIDENT' && 'president-select-chip--active']"
                @click="selectedRole = 'VICE_PRESIDENT'"
              >
                <text>VICE PRESIDENT</text>
              </view>
            </view>
          </view>

          <app-button variant="primary" size="md" :block="true" :loading="isSaving" :disabled="!canSubmitAdd" @click="submitAddMember">
            <text>Add member</text>
          </app-button>
        </view>
      </view>
    </view>

    <view v-if="selectedMember" class="members-popup-backdrop" @click="closeMemberPopup">
      <view class="members-popup" @click.stop>
        <view class="members-popup__head">
          <text class="members-popup__title">Member details</text>
          <view class="members-popup__close" @click="closeMemberPopup">
            <up-icon name="close" size="16" color="var(--ds-muted-foreground)" />
          </view>
        </view>

        <view class="members-popup__body">
          <view class="members-detail">
            <text class="members-detail__name">{{ selectedMember.name }}</text>
            <view class="members-detail__badges">
              <text :class="roleBadgeClass(selectedMember.role)">{{ selectedMember.role }}</text>
              <text :class="memberStatusClass(selectedMember)">{{ selectedMember.is_active ? 'Active' : 'Inactive' }}</text>
            </view>
          </view>

          <view class="members-detail-grid">
            <view class="members-detail-grid__item">
              <text class="members-detail-grid__label">University ID</text>
              <text class="members-detail-grid__value">{{ selectedMember.student_id }}</text>
            </view>
            <view class="members-detail-grid__item">
              <text class="members-detail-grid__label">Email</text>
              <text class="members-detail-grid__value">{{ selectedMember.email }}</text>
            </view>
            <view class="members-detail-grid__item">
              <text class="members-detail-grid__label">Department</text>
              <text class="members-detail-grid__value">{{ selectedMember.department }}</text>
            </view>
            <view class="members-detail-grid__item">
              <text class="members-detail-grid__label">Year</text>
              <text class="members-detail-grid__value">{{ selectedMember.year }}</text>
            </view>
            <view class="members-detail-grid__item">
              <text class="members-detail-grid__label">Assigned</text>
              <text class="members-detail-grid__value">{{ formatDateTime(selectedMember.assigned_at) }}</text>
            </view>
            <view class="members-detail-grid__item">
              <text class="members-detail-grid__label">Phone</text>
              <text class="members-detail-grid__value">{{ selectedMember.phone || 'Not provided' }}</text>
            </view>
          </view>

          <app-button
            v-if="selectedMember.is_active"
            variant="ghost"
            size="md"
            :block="true"
            :loading="isDeleting"
            @click="deleteSelectedMember"
          >
            <text>Delete member</text>
          </app-button>
        </view>
      </view>
    </view>
  </role-shell>
</template>

<style scoped lang="scss">
.members-page {
  :deep(.role-shell__hero) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    column-gap: 24rpx;
    row-gap: 20rpx;
  }

  :deep(.role-shell__actions) {
    margin-top: 60rpx;
    justify-content: flex-end;
  }
}

.members-page__content {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.members-tabs {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  padding: 10rpx;
  border-radius: 28rpx;
  background: rgba(255, 255, 255, 0.8);
  box-shadow: 0 8rpx 22rpx rgba(15, 23, 42, 0.05);
  width: fit-content;
  max-width: 100%;
}

.members-tabs__item {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  min-height: 72rpx;
  padding: 0 24rpx;
  border-radius: 22rpx;
  transition: all 0.2s ease-out;
}

.members-tabs__item--active {
  background: linear-gradient(to right, var(--ds-accent), var(--ds-accent-secondary));
  box-shadow: 0 8rpx 20rpx rgba(220, 38, 38, 0.18);
}

.members-tabs__label,
.members-tabs__count {
  font-size: 24rpx;
  color: var(--ds-muted-foreground);
}

.members-tabs__label {
  font-weight: 700;
}

.members-tabs__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 40rpx;
  height: 40rpx;
  padding: 0 10rpx;
  border-radius: var(--ds-radius-pill);
  background: rgba(15, 23, 42, 0.06);
  font-family: var(--ds-font-mono);
  font-size: 20rpx;
}

.members-tabs__label--active {
  color: var(--ds-accent-foreground);
}

.members-tabs__count--active {
  background: rgba(255, 255, 255, 0.16);
  color: var(--ds-accent-foreground);
}

.members-surface {
  border-radius: var(--ds-radius-2xl);
  border: none !important;
  box-shadow: 0 12rpx 32rpx rgba(15, 23, 42, 0.06) !important;
}

.members-surface__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  margin-bottom: 24rpx;
}

.members-surface__title {
  font-size: 34rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.members-surface__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 60rpx;
  height: 60rpx;
  padding: 0 18rpx;
  border-radius: var(--ds-radius-pill);
  background: rgba(220, 38, 38, 0.06);
  border: 2rpx solid rgba(220, 38, 38, 0.12);
  color: var(--ds-accent);
  font-family: var(--ds-font-mono);
  font-size: 22rpx;
}

.members-list {
  display: flex;
  flex-direction: column;
}

.members-list__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  padding: 28rpx 0;
  border-top: 2rpx solid rgba(15, 23, 42, 0.06);
}

.members-list__row:first-child {
  border-top: 0;
  padding-top: 0;
}

.members-list__main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8rpx;
}

.members-list__name {
  font-size: 30rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.members-list__meta {
  font-size: 24rpx;
  line-height: 1.5;
  color: var(--ds-muted-foreground);
}

.members-list__badges {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10rpx;
}

.members-popup-backdrop {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 32rpx 24rpx;
  background: rgba(15, 23, 42, 0.34);
}

.members-popup {
  width: 100%;
  max-width: 860rpx;
  border-radius: 32rpx;
  background: rgba(255, 255, 255, 0.98);
  box-shadow: 0 32rpx 80rpx rgba(15, 23, 42, 0.18);
  overflow: hidden;
}

.members-popup__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  padding: 28rpx 32rpx;
  border-bottom: 2rpx solid rgba(15, 23, 42, 0.06);
}

.members-popup__title {
  font-size: 32rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.members-popup__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 64rpx;
  height: 64rpx;
  border-radius: 20rpx;
  background: var(--ds-muted);
}

.members-popup__body {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
  padding: 32rpx;
  max-height: 70vh;
  overflow: auto;
}

.members-form-section {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
}

.members-form-section__label,
.members-detail-grid__label {
  font-family: var(--ds-font-mono);
  font-size: 20rpx;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ds-muted-foreground);
}

.members-search-results {
  display: flex;
  flex-direction: column;
  border-top: 2rpx solid rgba(15, 23, 42, 0.06);
}

.members-search-result {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  padding: 24rpx 0;
  border-bottom: 2rpx solid rgba(15, 23, 42, 0.06);
}

.members-search-result:last-child {
  border-bottom: 0;
}

.members-search-result__copy,
.members-selected__copy {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  min-width: 0;
}

.members-search-result__name,
.members-selected__name,
.members-detail__name {
  font-size: 28rpx;
  font-weight: 700;
  color: var(--ds-foreground);
}

.members-search-result__meta,
.members-selected__meta {
  font-size: 24rpx;
  line-height: 1.5;
  color: var(--ds-muted-foreground);
}

.members-selected {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
  padding: 24rpx;
  border-radius: var(--ds-radius-lg);
  background: rgba(220, 38, 38, 0.05);
}

.members-role-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.members-detail {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20rpx;
}

.members-detail__badges {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10rpx;
}

.members-detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18rpx;
}

.members-detail-grid__item {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  padding: 20rpx;
  border-radius: var(--ds-radius-md);
  background: rgba(220, 38, 38, 0.04);
}

.members-detail-grid__value {
  font-size: 26rpx;
  line-height: 1.5;
  color: var(--ds-foreground);
  word-break: break-word;
}

@media (max-width: 720px) {
  .members-tabs {
    width: 100%;
  }

  .members-tabs__item {
    flex: 1;
  }

  .members-list__row,
  .members-selected,
  .members-detail {
    flex-direction: column;
    align-items: flex-start;
  }

  .members-list__badges,
  .members-detail__badges {
    justify-content: flex-start;
  }

  .members-detail-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
