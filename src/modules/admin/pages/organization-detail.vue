<script setup lang="ts">
import { ref, computed } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import {
  useOrganizations,
  useOrganizationPresident,
  useAssignPresident,
} from '@/app/data/queries/admin.queries';

const orgId = ref<number | null>(null);
const orgsQuery = useOrganizations();
const presidentQuery = useOrganizationPresident(orgId);
const assignMutation = useAssignPresident(orgId);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const studentUserIdInput = ref('');
const showAssignForm = ref(false);
const successMessage = ref('');
const localAssignError = ref('');

const organization = computed(() =>
  (orgsQuery.data.value ?? []).find((o) => o.id === orgId.value) ?? null,
);
const president = computed(() => presidentQuery.data.value ?? null);
const isLoadingOrg = computed(() => orgsQuery.isLoading.value);
const isLoadingPresident = computed(() => presidentQuery.isLoading.value);
const hasOrgError = computed(() => orgsQuery.isError.value);
const canSubmitAssign = computed(() => UUID_PATTERN.test(studentUserIdInput.value.trim()));

const pageTitle = computed(() => organization.value?.name ?? 'Organization');
const orgStatusLabel = computed(() => organization.value?.is_active ? 'Active' : 'Inactive');
const orgStatusClass = computed(() => organization.value?.is_active ? 'od__status--active' : 'od__status--inactive');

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

function toggleAssignForm() {
  showAssignForm.value = !showAssignForm.value;
  if (!showAssignForm.value) {
    studentUserIdInput.value = '';
    localAssignError.value = '';
  }
}

function updateStudentUserId(value: string) {
  studentUserIdInput.value = value;
  if (localAssignError.value) {
    localAssignError.value = '';
  }
}

async function handleAssign() {
  const studentUserId = studentUserIdInput.value.trim();
  if (!orgId.value) return;

  if (!UUID_PATTERN.test(studentUserId)) {
    localAssignError.value = 'Enter the student user UUID. Numeric student IDs are not accepted by this backend endpoint.';
    return;
  }

  try {
    localAssignError.value = '';
    await assignMutation.mutateAsync({ student_user_id: studentUserId });
    successMessage.value = 'President assigned successfully.';
    studentUserIdInput.value = '';
    showAssignForm.value = false;
    setTimeout(() => { successMessage.value = ''; }, 4000);
  } catch {
    // rendered via assignMutation.error
  }
}

onLoad((query) => {
  const parsed = Number(query?.orgId ?? '');
  orgId.value = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
});
</script>

<template>
  <view class="od">
    <app-topbar :title="pageTitle" roleLabel="Admin" navRole="admin" />

    <!-- ── Page Header ─────────────────────────────────────── -->
    <view class="od__header">
      <view v-if="isLoadingOrg" class="od__header-skeleton" />
      <template v-else-if="organization">
        <view class="od__header-top">
          <view class="od__org-icon">
            <text class="od__org-icon-text">{{ organization.name.slice(0, 2).toUpperCase() }}</text>
          </view>
          <view :class="['od__status', orgStatusClass]">
            <view class="od__status-dot" />
            <text class="od__status-text">{{ orgStatusLabel }}</text>
          </view>
        </view>
        <text class="od__org-name">{{ organization.name }}</text>
        <text v-if="organization.description" class="od__org-desc">{{ organization.description }}</text>
        <text v-else class="od__org-desc od__org-desc--empty">No description provided</text>
        <view class="od__org-meta">
          <text class="od__org-meta-text">Created by {{ organization.created_by }}</text>
        </view>
      </template>
    </view>

    <!-- ── Content ─────────────────────────────────────────── -->
    <view class="od__content">
      <!-- Banners -->
      <state-banner v-if="successMessage" tone="success" title="Updated" :message="successMessage" />
      <state-banner v-if="hasOrgError" tone="danger" title="Unable to load" message="Could not load organization data." />
      <state-banner
        v-if="localAssignError"
        tone="danger"
        title="Invalid student identifier"
        :message="localAssignError"
      />
      <state-banner
        v-if="assignMutation.isError.value"
        tone="danger"
        title="Assignment failed"
        :message="assignMutation.error.value instanceof Error ? assignMutation.error.value.message : 'Unable to assign president.'"
      />

      <template v-if="organization">
        <!-- ── President Section ──────────────────────────── -->
        <view class="od__section">
          <view class="od__section-hd">
            <view class="od__section-dot" />
            <text class="od__section-title">President</text>
          </view>

          <!-- Loading -->
          <view v-if="isLoadingPresident" class="od__pres-skeleton">
            <view class="od__pres-skeleton-avatar" />
            <view class="od__pres-skeleton-lines">
              <view class="od__pres-skeleton-line od__pres-skeleton-line--wide" />
              <view class="od__pres-skeleton-line od__pres-skeleton-line--med" />
              <view class="od__pres-skeleton-line od__pres-skeleton-line--narrow" />
            </view>
          </view>

          <!-- President exists -->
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
              <app-button
                variant="ghost"
                size="sm"
                @click="toggleAssignForm"
              >
                {{ showAssignForm ? 'Cancel reassignment' : 'Reassign president' }}
              </app-button>
            </view>
          </view>

          <!-- No president -->
          <view v-else class="od__pres-empty">
            <view class="od__pres-empty-ring">
              <view class="od__pres-empty-ring-inner">
                <up-icon name="account" size="22" color="var(--ds-muted-foreground)" />
              </view>
            </view>
            <view class="od__pres-empty-body">
              <text class="od__pres-empty-title">No president assigned</text>
              <text class="od__pres-empty-hint">Assign a student to grant them president privileges for this organization.</text>
            </view>
          </view>
        </view>

        <!-- ── Assign Form ────────────────────────────────── -->
        <view v-if="showAssignForm || !president" class="od__section">
          <view class="od__section-hd">
            <view class="od__section-dot od__section-dot--accent" />
            <text class="od__section-title">{{ president ? 'Reassign' : 'Assign President' }}</text>
          </view>

          <view class="od__assign-card">
            <view class="od__assign-strip" />
            <view class="od__assign-inner">
              <text class="od__assign-hint">Enter the student's user UUID to assign them as organization president.</text>
              <text class="od__assign-note">This backend endpoint does not accept numeric student IDs or campus IDs.</text>
              <view class="od__assign-input-row">
                <view class="od__assign-input-wrap">
                  <app-input
                    :modelValue="studentUserIdInput"
                    @update:modelValue="updateStudentUserId"
                    type="text"
                    placeholder="Student user UUID"
                    :maxlength="36"
                  />
                </view>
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
      </template>

      <!-- Not found -->
      <empty-state
        v-if="!isLoadingOrg && !hasOrgError && !organization"
        title="Organization not found"
        message="This organization may have been removed or the link is invalid."
      />
    </view>

    <app-bottom-nav roleLabel="Admin" navRole="admin" />
  </view>
</template>

<style scoped>
/* ── Page Shell ─────────────────────────────────────────── */
.od {
  min-height: 100vh;
  background: var(--ds-background);
  padding-bottom: 160rpx;
  box-sizing: border-box;
}

/* ── Header ─────────────────────────────────────────────── */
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
  background: radial-gradient(circle, rgba(0, 82, 255, 0.10) 0%, transparent 70%);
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
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20rpx;
}

.od__org-icon {
  width: 96rpx;
  height: 96rpx;
  border-radius: 28rpx;
  background: linear-gradient(135deg, var(--ds-accent), var(--ds-accent-secondary));
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 8rpx 24rpx rgba(0, 82, 255, 0.28);
}

.od__org-icon-text {
  font-size: 34rpx;
  font-weight: 800;
  color: #ffffff;
  font-family: var(--ds-font-body);
  letter-spacing: -0.02em;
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
  background: rgba(148, 163, 184, 0.10);
  border: 1rpx solid rgba(148, 163, 184, 0.22);
}

.od__status-dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
}

.od__status--active .od__status-dot { background: #22c55e; }
.od__status--inactive .od__status-dot { background: #94a3b8; }

.od__status-text {
  font-size: 22rpx;
  font-weight: 600;
}

.od__status--active .od__status-text { color: #16a34a; }
.od__status--inactive .od__status-text { color: #64748b; }

.od__org-name {
  font-family: var(--ds-font-display);
  font-size: 56rpx;
  line-height: 1.08;
  color: var(--ds-foreground);
  display: block;
  margin-bottom: 10rpx;
}

.od__org-desc {
  font-size: 28rpx;
  color: var(--ds-muted-foreground);
  line-height: 1.45;
  display: block;
  margin-bottom: 16rpx;
}

.od__org-desc--empty {
  font-style: italic;
  color: rgba(100, 116, 139, 0.6);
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

/* ── Content ────────────────────────────────────────────── */
.od__content {
  padding: 32rpx 32rpx 0;
  display: flex;
  flex-direction: column;
  gap: 36rpx;
}

/* ── Section ────────────────────────────────────────────── */
.od__section {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
}

.od__section-hd {
  display: flex;
  align-items: center;
  gap: 14rpx;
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

/* ── President Card ─────────────────────────────────────── */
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
  box-shadow: 0 6rpx 16rpx rgba(0, 82, 255, 0.24);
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

/* ── President Skeleton ─────────────────────────────────── */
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

/* ── No President ───────────────────────────────────────── */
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

/* ── Assign Card ────────────────────────────────────────── */
.od__assign-card {
  background: var(--ds-card);
  border: 2rpx solid rgba(0, 82, 255, 0.16);
  border-radius: var(--ds-radius-xl);
  overflow: hidden;
  box-shadow:
    var(--ds-shadow-md),
    0 0 0 1rpx rgba(0, 82, 255, 0.04);
}

.od__assign-strip {
  height: 6rpx;
  background: linear-gradient(to right, var(--ds-accent), var(--ds-accent-secondary));
}

.od__assign-inner {
  padding: 32rpx;
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.od__assign-hint {
  font-size: 26rpx;
  color: var(--ds-muted-foreground);
  line-height: 1.5;
}

.od__assign-note {
  font-size: 22rpx;
  color: #64748b;
  line-height: 1.45;
}

.od__assign-input-row {
  display: flex;
  gap: 16rpx;
}

.od__assign-input-wrap {
  flex: 1;
  min-width: 0;
}

/* ── Shimmer ────────────────────────────────────────────── */
@keyframes od-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
</style>
