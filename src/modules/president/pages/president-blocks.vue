<script setup lang="ts">
import { onLoad, onPullDownRefresh, onShow } from '@dcloudio/uni-app';
import { computed, ref } from 'vue';
import { getActiveBlocks, unblockBatch, unblockStudents } from '@/app/data/api/student-blocks.api';
import type { ActiveBlockStudent, ActiveBlocksResponse, BlockBatch, UnblockResponse } from '@/app/data/models/student-blocks.models';
import { parseBlockApiError } from '@/app/data/models/student-blocks.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { bounceOutOfPresidentArea, handlePresidentApiError, usePresidentOrg } from '../composables/use-president-org';
import { goBackOr } from '../utils/navigation';
import {
  blockProgress,
  formatBlockDate,
  formatBlockDateTime,
  initialsOf,
  matchesStudentQuery,
  pluralize,
  studentMeta,
  timeLeftLabel,
} from '../utils/student-blocks';

const COLLAPSED_STUDENTS = 4;
const SEARCH_THRESHOLD = 6;

const { org, load } = usePresidentOrg();
const data = ref<ActiveBlocksResponse | null>(null);
const loading = ref(true);
const errorMessage = ref('');
const now = ref(Date.now());
const query = ref('');
const selectMode = ref(false);
const selectedIds = ref<number[]>([]);
const expanded = ref<Record<number, boolean>>({});
const busy = ref(false);
let initialized = false;

const totalStudents = computed(() => data.value?.total_students ?? 0);
const batchCount = computed(() => data.value?.batches.length ?? 0);
const showSearch = computed(() => totalStudents.value > SEARCH_THRESHOLD);
const searching = computed(() => query.value.trim().length > 0);

const visibleBatches = computed(() => {
  const batches = data.value?.batches ?? [];
  if (!searching.value) return batches;
  return batches
    .map((batch) => ({ ...batch, students: batch.students.filter((student) => matchesStudentQuery(student, query.value)) }))
    .filter((batch) => batch.students.length > 0);
});

const selectedSet = computed(() => new Set(selectedIds.value));

function studentsToShow(batch: BlockBatch): ActiveBlockStudent[] {
  if (expanded.value[batch.batch_id] || searching.value || selectMode.value) return batch.students;
  return batch.students.slice(0, COLLAPSED_STUDENTS);
}

function hiddenCount(batch: BlockBatch): number {
  return Math.max(0, batch.students.length - studentsToShow(batch).length);
}

function toggleExpanded(batch: BlockBatch) {
  expanded.value = { ...expanded.value, [batch.batch_id]: !expanded.value[batch.batch_id] };
}

function batchStudentIds(batch: BlockBatch): number[] {
  return batch.students.map((student) => student.student_id);
}

function isBatchFullySelected(batch: BlockBatch): boolean {
  return batch.students.length > 0 && batch.students.every((student) => selectedSet.value.has(student.student_id));
}

function toggleBatchSelection(batch: BlockBatch) {
  const ids = batchStudentIds(batch);
  selectedIds.value = isBatchFullySelected(batch)
    ? selectedIds.value.filter((id) => !ids.includes(id))
    : Array.from(new Set([...selectedIds.value, ...ids]));
}

function toggleStudent(student: ActiveBlockStudent) {
  selectedIds.value = selectedSet.value.has(student.student_id)
    ? selectedIds.value.filter((id) => id !== student.student_id)
    : [...selectedIds.value, student.student_id];
}

function enterSelectMode() {
  selectMode.value = true;
  selectedIds.value = [];
}

function exitSelectMode() {
  selectMode.value = false;
  selectedIds.value = [];
}

function progressOf(batch: BlockBatch) {
  return blockProgress(batch);
}

function confirmDialog(title: string, content: string, confirmText: string): Promise<boolean> {
  return new Promise((resolve) => {
    uni.showModal({
      title,
      content,
      confirmText,
      confirmColor: '#E63946',
      success: (result) => resolve(Boolean(result.confirm)),
      fail: () => resolve(false),
    });
  });
}

async function loadBlocks(silent = false) {
  if (!org.value) return;
  if (!silent) loading.value = true;
  errorMessage.value = '';
  try {
    const response = await getActiveBlocks(org.value.orgId);
    data.value = response;
    now.value = Date.now();
    // Drop selections for students whose blocks no longer exist.
    const stillBlocked = new Set(response.batches.flatMap((batch) => batchStudentIds(batch)));
    selectedIds.value = selectedIds.value.filter((id) => stillBlocked.has(id));
    if (!stillBlocked.size) exitSelectMode();
  } catch (error) {
    if (!await handlePresidentApiError(error)) {
      if (!data.value) errorMessage.value = parseBlockApiError(error, 'Could not load student blocks.');
      else uni.showToast({ title: 'Could not refresh blocks', icon: 'none' });
    }
  } finally {
    loading.value = false;
    uni.stopPullDownRefresh();
  }
}

async function runUnblock(action: () => Promise<UnblockResponse>) {
  if (busy.value) return;
  busy.value = true;
  try {
    const result = await action();
    if (result.lifted_count > 0) {
      uni.showToast({ title: `${pluralize(result.lifted_count, 'student')} unblocked`, icon: 'success' });
    } else {
      uni.showToast({ title: "Nothing to unblock — these blocks had already ended", icon: 'none', duration: 2500 });
    }
    selectedIds.value = [];
    await loadBlocks(true);
  } catch (error) {
    if (await handlePresidentApiError(error)) return;
    uni.showToast({ title: parseBlockApiError(error, 'Could not unblock. Please try again.'), icon: 'none', duration: 3000 });
    // A 404 usually means the batch has already been cleared — resync.
    if ((error as { statusCode?: number })?.statusCode === 404) await loadBlocks(true);
  } finally {
    busy.value = false;
  }
}

async function unblockWholeBatch(batch: BlockBatch) {
  if (!org.value || busy.value) return;
  const ok = await confirmDialog(
    'Unblock everyone in this batch?',
    `${pluralize(batch.students.length, 'student')} will be able to register for your activities again right away.`,
    'Unblock all',
  );
  if (!ok) return;
  const orgId = org.value.orgId;
  await runUnblock(() => unblockBatch(orgId, batch.batch_id));
}

async function unblockOne(batch: BlockBatch, student: ActiveBlockStudent) {
  if (!org.value || busy.value) return;
  const ok = await confirmDialog(
    `Unblock ${student.name}?`,
    'They will be able to register for your activities again right away.',
    'Unblock',
  );
  if (!ok) return;
  const orgId = org.value.orgId;
  await runUnblock(() => unblockBatch(orgId, batch.batch_id, [student.student_id]));
}

async function unblockSelected() {
  if (!org.value || busy.value || !selectedIds.value.length) return;
  const ids = [...selectedIds.value];
  const ok = await confirmDialog(
    `Unblock ${pluralize(ids.length, 'student')}?`,
    'They will be able to register for your activities again right away.',
    'Unblock',
  );
  if (!ok) return;
  const orgId = org.value.orgId;
  await runUnblock(() => unblockStudents(orgId, ids));
}

function openCreate() {
  uni.navigateTo({ url: toPageUrl(APP_ROUTES.PRESIDENT_BLOCK_CREATE) });
}

function goBack() {
  goBackOr(APP_ROUTES.PRESIDENT_ACTIVITY_LIST);
}

async function init() {
  if (!await load()) return bounceOutOfPresidentArea();
  await loadBlocks();
  initialized = true;
}

onLoad(init);
// Returning from the create screen should show the new batch without a manual refresh.
onShow(() => {
  if (initialized) void loadBlocks(true);
});
onPullDownRefresh(() => { void loadBlocks(true); });
</script>

<template>
  <view class="page" :class="{ 'has-bar': selectMode }">
    <view class="topbar">
      <view class="back" hover-class="back-hover" @click="goBack">
        <up-icon name="arrow-left" size="18" color="#1A1A1A" />
      </view>
      <view class="topbar-copy">
        <text class="eyebrow">{{ org?.orgName || 'Organization' }}</text>
        <text class="title">Student blocks</text>
      </view>
      <view v-if="!selectMode && totalStudents > 0" class="ghost-btn" hover-class="ghost-hover" @click="enterSelectMode">Select</view>
      <view v-else-if="selectMode" class="ghost-btn" hover-class="ghost-hover" @click="exitSelectMode">Cancel</view>
    </view>

    <!-- Loading -->
    <view v-if="loading && !data" class="skeletons">
      <view v-for="n in 2" :key="n" class="skeleton-card">
        <view class="sk sk-line w60" /><view class="sk sk-line w40" /><view class="sk sk-line w80" /><view class="sk sk-line w50" />
      </view>
    </view>

    <!-- Error -->
    <view v-else-if="errorMessage && !data" class="state-card">
      <text class="state-icon">⚠️</text>
      <text class="state-title">Couldn't load blocks</text>
      <text class="state-copy">{{ errorMessage }}</text>
      <up-button type="primary" size="small" @click="loadBlocks()">Try again</up-button>
    </view>

    <template v-else-if="data">
      <!-- Empty -->
      <view v-if="!data.batches.length" class="state-card empty">
        <view class="empty-badge"><up-icon name="checkmark-circle" size="34" color="#4CAF50" /></view>
        <text class="state-title">No active blocks</text>
        <text class="state-copy">Blocked students can't register for your activities. Block no-shows right after an activity, with a reason and an end date.</text>
        <up-button type="primary" icon="plus" @click="openCreate">Block students</up-button>
      </view>

      <template v-else>
        <view class="summary">
          <view class="summary-stat">
            <text class="summary-num">{{ totalStudents }}</text>
            <text class="summary-label">{{ totalStudents === 1 ? 'student blocked' : 'students blocked' }}</text>
          </view>
          <view class="summary-divider" />
          <view class="summary-stat">
            <text class="summary-num">{{ batchCount }}</text>
            <text class="summary-label">{{ batchCount === 1 ? 'batch' : 'batches' }}</text>
          </view>
          <view class="primary-btn" hover-class="primary-hover" @click="openCreate">
            <up-icon name="plus" size="14" color="#ffffff" /><text>Block</text>
          </view>
        </view>

        <text class="note">Blocks only stop <text class="note-strong">new</text> registrations. Existing registrations stay in place.</text>

        <view v-if="showSearch" class="search">
          <up-input v-model="query" placeholder="Search blocked students" border="surround" clearable prefixIcon="search" prefixIconStyle="font-size: 20px; color: #909399" />
        </view>

        <view v-if="searching && !visibleBatches.length" class="state-card">
          <text class="state-icon">🔍</text>
          <text class="state-title">No blocked student matches</text>
          <text class="state-copy">Try another name or university ID.</text>
        </view>

        <view v-for="batch in visibleBatches" :key="batch.batch_id" class="batch-card">
          <view class="batch-top">
            <text class="batch-label">Reason</text>
            <view v-if="selectMode" class="select-all" @click="toggleBatchSelection(batch)">
              <view class="check" :class="{ on: isBatchFullySelected(batch) }"><text v-if="isBatchFullySelected(batch)">✓</text></view>
              <text>Select all</text>
            </view>
          </view>
          <text class="batch-reason" user-select>{{ batch.reason }}</text>

          <view class="chips">
            <view v-if="batch.expires_at" class="chip chip-date">
              <up-icon name="clock" size="13" color="#1565c0" />
              <text>Until {{ formatBlockDateTime(batch.expires_at) }}</text>
              <text class="chip-soft">· {{ timeLeftLabel(batch.expires_at, now) }}</text>
            </view>
            <view v-if="progressOf(batch)" class="chip chip-count">
              <up-icon name="calendar" size="13" color="#b45309" />
              <text>{{ progressOf(batch)!.served }} of {{ progressOf(batch)!.total }} {{ progressOf(batch)!.total === 1 ? 'activity' : 'activities' }} passed</text>
            </view>
          </view>

          <view v-if="progressOf(batch)" class="progress">
            <view class="progress-track"><view class="progress-fill" :style="{ width: `${progressOf(batch)!.percent}%` }" /></view>
            <text class="progress-copy">
              {{ progressOf(batch)!.remaining === 0 ? 'Ending soon' : `${pluralize(progressOf(batch)!.remaining, 'more activity', 'more activities')} to go` }}
            </text>
          </view>

          <text class="batch-meta">
            Blocked {{ formatBlockDate(batch.created_at) }}
            <template v-if="batch.source_activity_ids.length"> · from {{ pluralize(batch.source_activity_ids.length, 'activity', 'activities') }}</template>
          </text>

          <view class="students">
            <view
              v-for="student in studentsToShow(batch)"
              :key="student.block_id"
              class="student"
              :class="{ picked: selectMode && selectedSet.has(student.student_id) }"
              @click="selectMode ? toggleStudent(student) : undefined"
            >
              <view v-if="selectMode" class="check" :class="{ on: selectedSet.has(student.student_id) }"><text v-if="selectedSet.has(student.student_id)">✓</text></view>
              <view v-else class="avatar">{{ initialsOf(student.name) }}</view>
              <view class="student-copy">
                <text class="student-name">{{ student.name }}</text>
                <text class="student-meta">{{ studentMeta(student) }}</text>
              </view>
              <view v-if="!selectMode" class="row-action" hover-class="row-action-hover" @click.stop="unblockOne(batch, student)">Unblock</view>
            </view>
          </view>

          <view v-if="hiddenCount(batch) > 0 || (expanded[batch.batch_id] && batch.students.length > COLLAPSED_STUDENTS && !searching && !selectMode)" class="more" @click="toggleExpanded(batch)">
            <text>{{ expanded[batch.batch_id] ? 'Show fewer' : `Show all ${batch.students.length} students` }}</text>
          </view>

          <view v-if="!selectMode" class="batch-actions">
            <view class="danger-link" hover-class="danger-hover" @click="unblockWholeBatch(batch)">Unblock all {{ batch.students.length }}</view>
          </view>
        </view>
      </template>
    </template>

    <!-- Selection bar -->
    <view v-if="selectMode" class="select-bar">
      <text class="select-count">{{ selectedIds.length ? `${pluralize(selectedIds.length, 'student')} selected` : 'Tap students to select' }}</text>
      <view class="bar-btn" :class="{ disabled: !selectedIds.length || busy }" @click="unblockSelected">
        {{ busy ? 'Unblocking…' : 'Unblock selected' }}
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.page { min-height: 100vh; background: $background; padding: calc(24rpx + var(--app-safe-top, env(safe-area-inset-top, 0px))) 20rpx calc(48rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px))); display: flex; flex-direction: column; gap: 20rpx; box-sizing: border-box; }
.page.has-bar { padding-bottom: calc(180rpx + env(safe-area-inset-bottom)); }

.topbar { display: flex; align-items: center; gap: 16rpx; }
.back { width: 68rpx; height: 68rpx; flex: none; border-radius: 50%; background: $surface; box-shadow: $shadow-ambient; display: flex; align-items: center; justify-content: center; }
.back-hover { opacity: 0.6; }
.topbar-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2rpx; }
.eyebrow { color: $text-secondary; font-size: 22rpx; font-weight: 700; letter-spacing: 1rpx; text-transform: uppercase; }
.title { color: $text-primary; font-size: 38rpx; font-weight: 800; }
.ghost-btn { padding: 14rpx 24rpx; border-radius: $radius-full; border: 1px solid $border; background: $surface; color: $text-primary; font-size: 24rpx; font-weight: 700; }
.ghost-hover { opacity: 0.6; }

/* Summary */
.summary { display: flex; align-items: center; gap: 24rpx; padding: 24rpx 28rpx; border-radius: $radius-lg; background: $surface; box-shadow: $shadow-ambient; }
.summary-stat { display: flex; flex-direction: column; gap: 2rpx; }
.summary-num { font-size: 44rpx; font-weight: 800; color: $text-primary; line-height: 1.1; }
.summary-label { font-size: 21rpx; color: $text-secondary; }
.summary-divider { width: 2rpx; height: 56rpx; background: $divider; }
.primary-btn { margin-left: auto; display: flex; align-items: center; gap: 8rpx; padding: 18rpx 28rpx; border-radius: $radius-full; background: $primary-gradient; color: #fff; font-size: 26rpx; font-weight: 700; box-shadow: $shadow-interactive; }
.primary-hover { opacity: 0.85; }
.note { font-size: 22rpx; line-height: 1.5; color: $text-secondary; padding: 0 6rpx; }
.note-strong { font-weight: 800; color: $text-primary; }
.search { background: $surface; padding: 12rpx 16rpx; border-radius: $radius-md; box-shadow: $shadow-ambient; }

/* Batch card */
.batch-card { background: $surface; border-radius: $radius-lg; box-shadow: $shadow-ambient; padding: 28rpx; display: flex; flex-direction: column; gap: 16rpx; border-left: 8rpx solid $primary; }
.batch-top { display: flex; align-items: center; justify-content: space-between; }
.batch-label { font-size: 20rpx; font-weight: 800; letter-spacing: 1.5rpx; text-transform: uppercase; color: $text-hint; }
.batch-reason { font-size: 30rpx; line-height: 1.45; font-weight: 700; color: $text-primary; word-break: break-word; white-space: pre-wrap; }
.select-all { display: flex; align-items: center; gap: 10rpx; font-size: 22rpx; color: $text-secondary; font-weight: 600; }

.chips { display: flex; flex-wrap: wrap; gap: 10rpx; }
.chip { display: inline-flex; align-items: center; gap: 8rpx; padding: 8rpx 18rpx; border-radius: $radius-full; font-size: 22rpx; font-weight: 700; }
.chip-date { background: $activity-general-bg; color: $activity-general-icon; }
.chip-count { background: #fff3d6; color: #92400e; }
.chip-soft { font-weight: 500; opacity: 0.8; }

.progress { display: flex; flex-direction: column; gap: 8rpx; }
.progress-track { height: 12rpx; border-radius: 99rpx; background: #f1e9d3; overflow: hidden; }
.progress-fill { height: 100%; border-radius: 99rpx; background: $primary-gradient; transition: width 0.3s; }
.progress-copy { font-size: 21rpx; color: $text-secondary; }
.batch-meta { font-size: 21rpx; color: $text-hint; }

/* Students */
.students { display: flex; flex-direction: column; border-top: 1px solid $divider; margin-top: 4rpx; }
.student { display: flex; align-items: center; gap: 18rpx; padding: 18rpx 8rpx; border-bottom: 1px solid $divider; }
.student.picked { background: rgba($primary, 0.05); border-radius: $radius; }
.student:last-child { border-bottom: 0; }
.avatar { width: 68rpx; height: 68rpx; flex: none; border-radius: 50%; background: rgba($primary, 0.1); color: $primary; display: flex; align-items: center; justify-content: center; font-size: 24rpx; font-weight: 800; }
.student-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4rpx; }
.student-name { font-size: 27rpx; font-weight: 700; color: $text-primary; }
.student-meta { font-size: 21rpx; color: $text-secondary; }
.row-action { padding: 12rpx 22rpx; border-radius: $radius-full; border: 1px solid rgba($primary, 0.35); color: $primary; font-size: 22rpx; font-weight: 700; }
.row-action-hover { background: rgba($primary, 0.08); }
.more { text-align: center; padding: 12rpx; font-size: 24rpx; font-weight: 700; color: $primary; }
.batch-actions { display: flex; justify-content: flex-end; }
.danger-link { padding: 14rpx 4rpx; font-size: 24rpx; font-weight: 700; color: $primary-dark; }
.danger-hover { opacity: 0.6; }

.check { width: 40rpx; height: 40rpx; flex: none; border-radius: 12rpx; border: 2px solid $border; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 24rpx; font-weight: 800; background: $surface; }
.check.on { background: $primary; border-color: $primary; }

/* States */
.state-card { background: $surface; border-radius: $radius-lg; box-shadow: $shadow-ambient; padding: 40rpx 34rpx; display: flex; flex-direction: column; align-items: center; gap: 14rpx; text-align: center; }
.state-icon { font-size: 54rpx; }
.state-title { font-size: 30rpx; font-weight: 800; color: $text-primary; }
.state-copy { font-size: 23rpx; line-height: 1.55; color: $text-secondary; max-width: 560rpx; margin-bottom: 8rpx; }
.empty-badge { width: 112rpx; height: 112rpx; border-radius: 32rpx; background: rgba($success, 0.12); display: flex; align-items: center; justify-content: center; }

.skeletons { display: flex; flex-direction: column; gap: 20rpx; }
.skeleton-card { background: $surface; border-radius: $radius-lg; padding: 28rpx; display: flex; flex-direction: column; gap: 18rpx; box-shadow: $shadow-ambient; }
.sk { background: linear-gradient(90deg, #eee 25%, #f6f6f6 50%, #eee 75%); background-size: 200% 100%; animation: shimmer 1.2s infinite linear; border-radius: 10rpx; }
.sk-line { height: 28rpx; }
.w40 { width: 40%; } .w50 { width: 50%; } .w60 { width: 60%; } .w80 { width: 80%; }
@keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }

/* Selection bar */
.select-bar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 20; display: flex; align-items: center; justify-content: space-between; gap: 20rpx; padding: 22rpx 28rpx calc(22rpx + env(safe-area-inset-bottom)); background: rgba(255, 255, 255, 0.96); backdrop-filter: blur(12px); box-shadow: 0 -8rpx 30rpx rgba(0, 0, 0, 0.08); }
.select-count { font-size: 26rpx; font-weight: 700; color: $text-primary; }
.bar-btn { padding: 22rpx 36rpx; border-radius: $radius-full; background: $primary-gradient; color: #fff; font-size: 27rpx; font-weight: 800; box-shadow: $shadow-interactive; }
.bar-btn.disabled { opacity: 0.45; box-shadow: none; }

@media screen and (min-width: 768px) {
  .page { width: 100%; max-width: 860px; margin: 0 auto; padding: 32px 24px 64px; gap: 18px; }
  .page.has-bar { padding-bottom: 120px; }
  .back { width: 40px; height: 40px; }
  .eyebrow { font-size: 13px; }
  .title { font-size: 28px; }
  .ghost-btn { font-size: 14px; padding: 8px 16px; }
  .summary { padding: 18px 24px; gap: 20px; }
  .summary-num { font-size: 30px; }
  .summary-label, .note, .batch-meta, .progress-copy, .student-meta { font-size: 13px; }
  .primary-btn { font-size: 14px; padding: 10px 20px; }
  .batch-card { padding: 22px; gap: 12px; }
  .batch-label { font-size: 11px; }
  .batch-reason { font-size: 17px; }
  .chip { font-size: 12px; padding: 5px 12px; }
  .student { padding: 12px 6px; }
  .avatar { width: 40px; height: 40px; font-size: 14px; }
  .student-name { font-size: 15px; }
  .row-action { font-size: 13px; padding: 6px 14px; cursor: pointer; }
  .more, .danger-link { font-size: 14px; cursor: pointer; }
  .check { width: 22px; height: 22px; border-radius: 6px; font-size: 14px; }
  .state-title { font-size: 20px; }
  .state-copy { font-size: 14px; max-width: 420px; }
  .select-bar { padding: 14px max(24px, calc(50% - 406px)); }
  .select-count { font-size: 15px; }
  .bar-btn { font-size: 15px; padding: 12px 24px; cursor: pointer; }
}
</style>
