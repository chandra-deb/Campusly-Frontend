<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { onLoad, onPullDownRefresh, onUnload } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import type { StudentSearchResult } from '@/app/data/models/president.models';
import { bounceOutOfPresidentArea, handlePresidentApiError, usePresidentOrg } from '../composables/use-president-org';
import { useActingPresident } from '../composables/use-acting-president';
import {
  addOrgMember,
  getOrgMembers,
  getOrgPowerAudit,
  getPowerCatalog,
  orgTeamActingPresidentApi,
  removeOrgMember,
  replaceOrgMemberPowers,
  updateOrgMember,
} from '../data/org-team.repository';
import {
  findMatchingPreset,
  formatAuditEntry,
  humanizePowerId,
  impliedPowersFor,
  memberExpiryLabel,
  memberPresetLabel,
  type OrgMemberDetail,
  type OrgMemberListResponse,
  type OrgPowerAuditResponse,
  type PowerCatalogItem,
  type PowerCatalogResponse,
} from '../models/org-team.models';

type TabKey = 'members' | 'acting' | 'audit';
type ExpiryMode = 'none' | '7d' | '30d' | 'custom';

const EXPIRY_OPTIONS: Array<{ value: ExpiryMode; label: string }> = [
  { value: 'none', label: 'No expiry' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: 'custom', label: 'Custom date' },
];

const CATEGORY_LABELS: Record<string, string> = {
  activities: 'Activities',
  attendance: 'Attendance',
  volunteers: 'Volunteers',
  registrations: 'Registrations',
  group_assistant: 'Group assistant',
};

const { org, orgs, load, selectOrg } = usePresidentOrg();
const activeTab = ref<TabKey>('members');
const catalog = ref<PowerCatalogResponse>({ powers: [], presets: [] });
const membersData = ref<OrgMemberListResponse | null>(null);
const auditData = ref<OrgPowerAuditResponse | null>(null);
const loading = ref(true);
const membersLoading = ref(false);
const membersError = ref('');
const auditLoading = ref(false);
const auditLoaded = ref(false);
const auditError = ref('');
let catalogLoaded = false;

const members = computed(() => membersData.value?.members ?? []);
const president = computed(() => membersData.value?.president ?? null);
const canManageMembers = computed(
  () => membersData.value?.can_manage_members === true && org.value?.canManageMembers === true,
);
const canViewTeam = computed(() => org.value?.role === 'PRESIDENT');
const categoryGroups = computed(() => {
  const groups: Array<{ category: string; label: string; items: PowerCatalogItem[] }> = [];
  for (const item of catalog.value.powers) {
    let group = groups.find((entry) => entry.category === item.category);
    if (!group) {
      group = {
        category: item.category,
        label: CATEGORY_LABELS[item.category] ?? humanizePowerId(item.category),
        items: [],
      };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
});
const auditRows = computed(() =>
  (auditData.value?.entries ?? []).map((entry) => ({
    entry,
    view: formatAuditEntry(entry, catalog.value),
  })),
);

function powerLabel(powerId: string): string {
  return catalog.value.powers.find((item) => item.id === powerId)?.label ?? humanizePowerId(powerId);
}

function apiErrorInfo(error: unknown): { status: number; code: string; message: string } {
  const record = error && typeof error === 'object' ? (error as Record<string, unknown>) : {};
  const data =
    record.data && typeof record.data === 'object' && !Array.isArray(record.data)
      ? (record.data as Record<string, unknown>)
      : {};
  const code =
    (typeof record.code === 'string' && record.code) ||
    (typeof data.code === 'string' && data.code) ||
    (typeof data.error === 'string' && data.error) ||
    '';
  const status = typeof record.statusCode === 'number' ? record.statusCode : 0;
  const message =
    typeof record.message === 'string' && record.message !== 'Request failed'
      ? record.message
      : typeof data.message === 'string'
        ? data.message
        : '';
  return { status, code, message };
}

function friendlyError(error: unknown, fallback: string): string {
  const info = apiErrorInfo(error);
  if (info.code === 'already_member') return 'This student is already an org member.';
  if (info.code === 'acting_president_active') return 'Revoke acting president status before removing this member.';
  if (info.code === 'student_not_found') return 'Student not found. Try another search.';
  if (info.code === 'student_inactive') return 'That student account is inactive.';
  if (info.code === 'cannot_modify_president') return 'The organization president cannot be modified here.';
  if (info.code === 'member_not_found') return 'This member is no longer active in the organization.';
  if (info.status === 403) return info.message || "You don't have permission for this action.";
  return info.message || fallback;
}

async function ensureCatalog(): Promise<void> {
  if (catalogLoaded) return;
  try {
    catalog.value = await getPowerCatalog();
    catalogLoaded = true;
  } catch (error) {
    const handled = await handlePresidentApiError(error);
    if (!handled) uni.showToast({ title: 'Could not load power catalog', icon: 'none' });
  }
}

async function loadMembers(showSpinner = true): Promise<void> {
  if (!org.value) return;
  if (showSpinner) membersLoading.value = true;
  membersError.value = '';
  try {
    membersData.value = await getOrgMembers(org.value.orgId);
  } catch (error) {
    await handlePresidentApiError(error);
    membersError.value = friendlyError(error, 'Could not load org members. Please try again.');
  } finally {
    membersLoading.value = false;
  }
}

function invalidateAudit() {
  auditLoaded.value = false;
}

async function loadAudit(showSpinner = true): Promise<void> {
  if (!org.value) return;
  if (showSpinner) auditLoading.value = true;
  auditError.value = '';
  try {
    await ensureCatalog();
    auditData.value = await getOrgPowerAudit(org.value.orgId, 50);
    auditLoaded.value = true;
  } catch (error) {
    await handlePresidentApiError(error);
    auditError.value = friendlyError(error, 'Could not load change history. Please try again.');
  } finally {
    auditLoading.value = false;
  }
}

// ---- Acting Presidents tab (reuses existing acting-president composable) ----
const actingOrgId = computed(() => org.value?.orgId ?? null);
const canManageActing = computed(() => canManageMembers.value);
const {
  actingPresidents,
  loading: actingLoading,
  loadError: actingLoadError,
  feedback: actingFeedback,
  assignPanelOpen: actingAssignOpen,
  query: actingQuery,
  searchResults: actingSearchResults,
  searching: actingSearching,
  searchError: actingSearchError,
  hasSearched: actingHasSearched,
  selectedStudent: actingSelectedStudent,
  selectedAlreadyActing: actingSelectedAlreadyActing,
  assigning: actingAssigning,
  revokingStudentId: actingRevokingStudentId,
  revokingAll: actingRevokingAll,
  revoking: actingRevoking,
  load: loadActingPresident,
  openAssign: openActingAssignPanel,
  closeAssign: closeActingAssignPanel,
  searchNow: searchActingStudentsNow,
  selectStudent: selectActingStudent,
  clearSelectedStudent: clearActingSelectedStudent,
  assign: assignActingPresident,
  confirmRemove: confirmRemoveActingPresident,
  confirmRemoveAll: confirmRemoveAllActingPresidents,
  dispose: disposeActingPresidentSearch,
} = useActingPresident(actingOrgId, canManageActing, orgTeamActingPresidentApi);

let actingLoaded = false;

function formatActingAssignedAt(value?: string | null): string {
  if (!value) return 'Assigned time unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Assigned time unavailable';
  return `Assigned ${date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

watch(actingPresidents, (next, previous) => {
  if (loading.value || !membersData.value) return;
  const signature = (list: Array<{ student_id: number }>) => list.map((item) => item.student_id).join(',');
  if (previous && signature(next) === signature(previous)) return;
  void loadMembers(false);
}, { deep: true });

// ---- Add Member flow ----
const showAddSheet = ref(false);
const addQuery = ref('');
const addSearchResults = ref<StudentSearchResult[]>([]);
const addSearching = ref(false);
const addSearchError = ref('');
const addHasSearched = ref(false);
const addSelectedStudent = ref<StudentSearchResult | null>(null);
const addDisplayTitle = ref('');
const addPresetId = ref<string | null>(null);
const addSelectedPowers = ref<string[]>([]);
const addCustomizeOpen = ref(false);
const addExpiryMode = ref<ExpiryMode>('none');
const addCustomExpiryDate = ref('');
const addDatePickerValue = ref(Date.now());
const showAddDatePicker = ref(false);
const addSaving = ref(false);
const addFeedback = ref('');
let addSearchTimer: ReturnType<typeof setTimeout> | null = null;
let addSearchSequence = 0;

const addImpliedPowers = computed(() =>
  impliedPowersFor(addSelectedPowers.value, catalog.value.powers).map((id) => ({
    id,
    label: powerLabel(id),
  })),
);

function clearAddSearchTimer() {
  if (addSearchTimer) clearTimeout(addSearchTimer);
  addSearchTimer = null;
}

function resetAddForm() {
  clearAddSearchTimer();
  addSearchSequence += 1;
  addQuery.value = '';
  addSearchResults.value = [];
  addSearching.value = false;
  addSearchError.value = '';
  addHasSearched.value = false;
  addSelectedStudent.value = null;
  addDisplayTitle.value = '';
  addPresetId.value = null;
  addSelectedPowers.value = [];
  addCustomizeOpen.value = false;
  addExpiryMode.value = 'none';
  addCustomExpiryDate.value = '';
  addFeedback.value = '';
  addSaving.value = false;
  showAddDatePicker.value = false;
}

function openAddSheet() {
  if (!canManageMembers.value) return;
  resetAddForm();
  showAddSheet.value = true;
  void ensureCatalog();
}

function closeAddSheet() {
  if (addSaving.value) return;
  showAddSheet.value = false;
  resetAddForm();
}

async function runAddSearch(term: string, sequence: number) {
  addSearching.value = true;
  addSearchError.value = '';
  addHasSearched.value = true;
  try {
    const found = await orgTeamActingPresidentApi.searchStudents(term, 20);
    if (sequence !== addSearchSequence) return;
    addSearchResults.value = found;
  } catch (error) {
    if (sequence !== addSearchSequence) return;
    addSearchResults.value = [];
    if (!await handlePresidentApiError(error)) {
      addSearchError.value = friendlyError(error, 'Could not search students. Please try again.');
    }
  } finally {
    if (sequence === addSearchSequence) addSearching.value = false;
  }
}

watch(addQuery, (value) => {
  if (!showAddSheet.value || addSelectedStudent.value) return;
  clearAddSearchTimer();
  const sequence = ++addSearchSequence;
  addSearchError.value = '';
  addSearchResults.value = [];
  addHasSearched.value = false;
  const term = value.trim();
  if (term.length < 2) {
    addSearching.value = false;
    return;
  }
  addSearching.value = true;
  addSearchTimer = setTimeout(() => { void runAddSearch(term, sequence); }, 350);
});

function selectAddStudent(student: StudentSearchResult) {
  if (addSaving.value) return;
  clearAddSearchTimer();
  addSearchSequence += 1;
  addSearching.value = false;
  addSearchError.value = '';
  addSelectedStudent.value = student;
}

function clearAddStudent() {
  if (addSaving.value) return;
  addSelectedStudent.value = null;
  addSearchResults.value = [];
  addHasSearched.value = false;
  addQuery.value = '';
}

function selectAddPreset(presetId: string | null) {
  addPresetId.value = presetId;
  if (presetId) {
    const preset = catalog.value.presets.find((item) => item.id === presetId);
    addSelectedPowers.value = [...(preset?.direct_powers ?? [])];
  } else {
    addSelectedPowers.value = [];
  }
}

function toggleAddPower(powerId: string) {
  addPresetId.value = null;
  if (addSelectedPowers.value.includes(powerId)) {
    addSelectedPowers.value = addSelectedPowers.value.filter((id) => id !== powerId);
  } else {
    addSelectedPowers.value = [...addSelectedPowers.value, powerId];
  }
}

function selectAddExpiry(mode: ExpiryMode) {
  addExpiryMode.value = mode;
  if (mode === 'custom' && !addCustomExpiryDate.value) {
    openAddDatePicker();
  }
}

function dateStringFromMs(ms: number): string {
  const date = new Date(ms);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function shanghaiDateString(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const shifted = new Date(ms + 8 * 3_600_000);
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
}

function dateMsFromString(value: string): number {
  const parts = value.split('-').map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return Date.now() + 86_400_000;
  const [year, month, day] = parts;
  return new Date(year, month - 1, day).getTime();
}

const minExpiryTimestamp = computed(() => {
  const tomorrow = new Date();
  tomorrow.setHours(0, 0, 0, 0);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return tomorrow.getTime();
});

function openAddDatePicker() {
  addDatePickerValue.value = addCustomExpiryDate.value
    ? dateMsFromString(addCustomExpiryDate.value)
    : minExpiryTimestamp.value;
  showAddDatePicker.value = true;
}

function confirmAddDatePicker() {
  addCustomExpiryDate.value = dateStringFromMs(addDatePickerValue.value);
  showAddDatePicker.value = false;
}

function resolveExpiryIso(mode: ExpiryMode, customDate: string): { ok: true; value: string | null } | { ok: false; message: string } {
  if (mode === 'none') return { ok: true, value: null };
  if (mode === '7d' || mode === '30d') {
    const days = mode === '7d' ? 7 : 30;
    return { ok: true, value: new Date(Date.now() + days * 86_400_000).toISOString() };
  }
  if (!customDate) return { ok: false, message: 'Choose an expiry date.' };
  const parts = customDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) {
    return { ok: false, message: 'Choose a valid expiry date.' };
  }
  const [year, month, day] = parts;
  // End of the selected day in Asia/Shanghai (UTC+8), independent of device timezone.
  const parsedMs = Date.UTC(year, month - 1, day, 15, 59, 59);
  if (!Number.isFinite(parsedMs)) return { ok: false, message: 'Choose a valid expiry date.' };
  if (parsedMs <= Date.now() + 60_000) {
    return { ok: false, message: 'Choose a future expiry date.' };
  }
  return { ok: true, value: new Date(parsedMs).toISOString() };
}

async function submitAddMember() {
  if (addSaving.value || !org.value) return;
  const student = addSelectedStudent.value;
  if (!student) {
    addFeedback.value = 'Select a student first.';
    return;
  }
  const title = addDisplayTitle.value.trim();
  if (title.length > 64) {
    addFeedback.value = 'Display title must be 64 characters or fewer.';
    return;
  }
  const expiry = resolveExpiryIso(addExpiryMode.value, addCustomExpiryDate.value);
  if (!expiry.ok) {
    addFeedback.value = expiry.message;
    return;
  }
  addFeedback.value = '';
  addSaving.value = true;
  try {
    const presetId = addPresetId.value;
    const payload = presetId
      ? {
          student_id: student.student_id,
          display_title: title || null,
          preset_id: presetId,
          powers: null,
          expires_at: expiry.value,
        }
      : {
          student_id: student.student_id,
          display_title: title || null,
          preset_id: null,
          powers: addSelectedPowers.value.length > 0
            ? [...addSelectedPowers.value].sort()
            : [],
          expires_at: expiry.value,
        };
    await addOrgMember(org.value.orgId, payload);
    showAddSheet.value = false;
    resetAddForm();
    invalidateAudit();
    uni.showToast({ title: `${student.name} added to Org Team`, icon: 'success' });
    await loadMembers(false);
  } catch (error) {
    const info = apiErrorInfo(error);
    if (info.status === 403) {
      await handlePresidentApiError(error);
    }
    addFeedback.value = friendlyError(error, 'Could not add this member. Please try again.');
  } finally {
    addSaving.value = false;
  }
}

// ---- Edit Member flow ----
const showEditSheet = ref(false);
const editingMember = ref<OrgMemberDetail | null>(null);
const editDisplayTitle = ref('');
const editPresetId = ref<string | null>(null);
const editSelectedPowers = ref<string[]>([]);
const editCustomizeOpen = ref(false);
const editExpiryMode = ref<ExpiryMode>('none');
const editCustomExpiryDate = ref('');
const editDatePickerValue = ref(Date.now());
const showEditDatePicker = ref(false);
const editSaving = ref(false);
const editRemoving = ref(false);
const editFeedback = ref('');

const editImpliedPowers = computed(() =>
  impliedPowersFor(editSelectedPowers.value, catalog.value.powers).map((id) => ({
    id,
    label: powerLabel(id),
  })),
);

function inferExpiryMode(member: OrgMemberDetail): { mode: ExpiryMode; date: string } {
  const expiries = member.direct_powers
    .map((grant) => grant.expires_at)
    .filter((value): value is string => typeof value === 'string' && value.length > 0);
  if (expiries.length === 0) return { mode: 'none', date: '' };
  const earliest = [...expiries].sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? '';
  return { mode: 'custom', date: shanghaiDateString(earliest) };
}

function openEditMember(member: OrgMemberDetail) {
  if (!canManageMembers.value) return;
  void ensureCatalog();
  editingMember.value = member;
  editDisplayTitle.value = member.display_title ?? '';
  const direct = member.direct_powers.map((grant) => grant.power);
  const matched = findMatchingPreset(direct, catalog.value.presets);
  editPresetId.value = matched?.id ?? null;
  editSelectedPowers.value = matched
    ? [...matched.direct_powers]
    : [...direct];
  editCustomizeOpen.value = !matched && direct.length > 0;
  const expiry = inferExpiryMode(member);
  editExpiryMode.value = expiry.mode;
  editCustomExpiryDate.value = expiry.date;
  editFeedback.value = '';
  editSaving.value = false;
  editRemoving.value = false;
  showEditDatePicker.value = false;
  showEditSheet.value = true;
}

function closeEditSheet() {
  if (editSaving.value || editRemoving.value) return;
  showEditSheet.value = false;
  editingMember.value = null;
  editFeedback.value = '';
}

function selectEditPreset(presetId: string | null) {
  editPresetId.value = presetId;
  if (presetId) {
    const preset = catalog.value.presets.find((item) => item.id === presetId);
    editSelectedPowers.value = [...(preset?.direct_powers ?? [])];
  } else {
    editSelectedPowers.value = [];
  }
}

function toggleEditPower(powerId: string) {
  editPresetId.value = null;
  if (editSelectedPowers.value.includes(powerId)) {
    editSelectedPowers.value = editSelectedPowers.value.filter((id) => id !== powerId);
  } else {
    editSelectedPowers.value = [...editSelectedPowers.value, powerId];
  }
}

function selectEditExpiry(mode: ExpiryMode) {
  editExpiryMode.value = mode;
  if (mode === 'custom' && !editCustomExpiryDate.value) {
    openEditDatePicker();
  }
}

function openEditDatePicker() {
  editDatePickerValue.value = editCustomExpiryDate.value
    ? dateMsFromString(editCustomExpiryDate.value)
    : minExpiryTimestamp.value;
  showEditDatePicker.value = true;
}

function confirmEditDatePicker() {
  editCustomExpiryDate.value = dateStringFromMs(editDatePickerValue.value);
  showEditDatePicker.value = false;
}

async function submitEditMember() {
  const member = editingMember.value;
  if (!member || !org.value || editSaving.value || editRemoving.value) return;
  const title = editDisplayTitle.value.trim();
  if (title.length > 64) {
    editFeedback.value = 'Display title must be 64 characters or fewer.';
    return;
  }
  const expiry = resolveExpiryIso(editExpiryMode.value, editCustomExpiryDate.value);
  if (!expiry.ok) {
    editFeedback.value = expiry.message;
    return;
  }
  editFeedback.value = '';
  editSaving.value = true;
  try {
    const nextTitle = title || null;
    if ((member.display_title ?? null) !== nextTitle) {
      await updateOrgMember(org.value.orgId, member.student_id, { display_title: nextTitle });
    }
    const presetId = editPresetId.value;
    if (presetId) {
      await replaceOrgMemberPowers(org.value.orgId, member.student_id, {
        preset_id: presetId,
        preset_expires_at: expiry.value,
        powers: null,
      });
    } else {
      await replaceOrgMemberPowers(org.value.orgId, member.student_id, {
        preset_id: null,
        preset_expires_at: null,
        powers: [...editSelectedPowers.value]
          .sort()
          .map((power) => ({ power, expires_at: expiry.value })),
      });
    }
    showEditSheet.value = false;
    editingMember.value = null;
    invalidateAudit();
    uni.showToast({ title: 'Member updated', icon: 'success' });
    await loadMembers(false);
  } catch (error) {
    const info = apiErrorInfo(error);
    if (info.status === 403) {
      await handlePresidentApiError(error);
    }
    editFeedback.value = friendlyError(error, 'Could not save member changes. Please try again.');
  } finally {
    editSaving.value = false;
  }
}

function confirmRemoveEditingMember() {
  const member = editingMember.value;
  if (!member || !org.value || editRemoving.value || editSaving.value) return;
  if (member.is_also_acting_president) {
    editFeedback.value = 'Revoke acting president status before removing this member.';
    return;
  }
  uni.showModal({
    title: 'Remove member?',
    content: `${member.name} will lose all delegated powers and org member access.`,
    confirmText: 'Remove',
    confirmColor: '#C1121F',
    success: (result) => {
      if (!result.confirm) return;
      void (async () => {
        if (!org.value) return;
        editRemoving.value = true;
        editFeedback.value = '';
        try {
          await removeOrgMember(org.value.orgId, member.student_id);
          showEditSheet.value = false;
          editingMember.value = null;
          invalidateAudit();
          uni.showToast({ title: `${member.name} removed`, icon: 'success' });
          await loadMembers(false);
        } catch (error) {
          const info = apiErrorInfo(error);
          if (info.status === 403) await handlePresidentApiError(error);
          editFeedback.value = friendlyError(error, 'Could not remove this member. Please try again.');
          if (info.code === 'acting_president_active') void loadMembers(false);
        } finally {
          editRemoving.value = false;
        }
      })();
    },
  });
}

// ---- Navigation / tabs / refresh ----
function selectTab(next: TabKey) {
  if (activeTab.value === next) return;
  activeTab.value = next;
  if (next === 'acting' && !actingLoaded && org.value) {
    actingLoaded = true;
    void loadActingPresident();
  } else if (next === 'audit' && !auditLoaded.value) {
    void loadAudit();
  }
}

async function switchOrg(orgId: number) {
  if (!selectOrg(orgId)) return;
  showAddSheet.value = false;
  showEditSheet.value = false;
  actingLoaded = false;
  auditLoaded.value = false;
  auditData.value = null;
  resetAddForm();
  await Promise.all([loadMembers(), ensureCatalog()]);
  if (activeTab.value === 'acting') {
    actingLoaded = true;
    await loadActingPresident();
  } else if (activeTab.value === 'audit') {
    await loadAudit();
  }
}

function goBack() {
  uni.navigateBack({
    fail: () => uni.reLaunch({ url: toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_LIST) }),
  });
}

async function init() {
  if (!await load()) return bounceOutOfPresidentArea();
  await Promise.all([loadMembers(), ensureCatalog()]);
  loading.value = false;
  if (!canViewTeam.value && !membersData.value && !membersError.value) {
    uni.showToast({ title: "You don't have permission for this action", icon: 'none' });
  }
}

async function refreshAll() {
  try {
    if (!org.value) {
      await init();
      return;
    }
    await Promise.all([
      loadMembers(false),
      ensureCatalog(),
      activeTab.value === 'audit' ? loadAudit(false) : Promise.resolve(),
      activeTab.value === 'acting' ? loadActingPresident() : Promise.resolve(),
    ]);
  } finally {
    uni.stopPullDownRefresh();
  }
}

onLoad(init);
onPullDownRefresh(refreshAll);
onUnload(dispose);

function dispose() {
  clearAddSearchTimer();
  addSearchSequence += 1;
  disposeActingPresidentSearch();
}
// Exposed for tests to clean up timers.
defineExpose({ dispose });
</script>

<template>
  <view class="page">
    <view class="head">
      <view class="head-top">
        <view class="back-btn" role="button" aria-label="Back" @click="goBack">
          <up-icon name="arrow-left" color="#18181b" size="20" />
        </view>
        <view class="head-copy">
          <text class="eyebrow">{{ org?.orgName || 'Organization' }}</text>
          <text class="title">Org Team</text>
        </view>
      </view>
      <scroll-view v-if="orgs.length > 1" scroll-x class="org-switcher">
        <view
          v-for="item in orgs"
          :key="item.orgId"
          class="org-pill"
          :class="{ active: org?.orgId === item.orgId }"
          @click="switchOrg(item.orgId)"
        >
          <text>{{ item.orgName }}</text>
        </view>
      </scroll-view>
    </view>

    <view class="tab-bar">
      <view :class="['tab', { active: activeTab === 'members' }]" role="tab" @click="selectTab('members')">
        <text>Members</text>
      </view>
      <view :class="['tab', { active: activeTab === 'acting' }]" role="tab" @click="selectTab('acting')">
        <text>Acting Presidents</text>
      </view>
      <view :class="['tab', { active: activeTab === 'audit' }]" role="tab" @click="selectTab('audit')">
        <text>Change History</text>
      </view>
    </view>

    <view v-if="loading" class="state-card">
      <up-loading-icon mode="circle" />
      <text class="state-copy">Loading Org Team…</text>
    </view>

    <!-- Members -->
    <template v-else-if="activeTab === 'members'">
      <view v-if="membersError && !membersData" class="state-card">
        <text class="state-title">Could not load Org Team</text>
        <text class="state-copy">{{ membersError }}</text>
        <button class="retry-btn" @click="loadMembers()">Try again</button>
      </view>
      <template v-else>
        <view class="summary-card">
          <view class="summary-main">
            <view v-if="president" class="president-row">
              <text class="president-badge">President</text>
              <view class="president-copy">
                <text class="president-name">{{ president.name }}</text>
                <text class="meta">{{ president.university_id }}</text>
              </view>
            </view>
            <text v-else class="meta">No sitting president on record</text>
            <text class="member-count">{{ members.length }} member{{ members.length === 1 ? '' : 's' }}</text>
          </view>
          <button v-if="canManageMembers" class="primary-btn add-btn" @click="openAddSheet">+ Add Member</button>
        </view>

        <view v-if="!canManageMembers" class="readonly-banner">
          <text>Only the organization President can add, remove, or change member permissions.</text>
        </view>

        <view v-if="membersError" class="inline-error">
          <text>{{ membersError }}</text>
        </view>

        <view v-if="membersLoading && !members.length" class="state-card">
          <up-loading-icon mode="circle" />
          <text class="state-copy">Loading members…</text>
        </view>
        <view v-else-if="!members.length" class="state-card">
          <text class="state-title">No Org Members yet</text>
          <text class="state-copy">
            {{ canManageMembers ? 'Add a member to delegate operational powers without sharing your president account.' : 'This organization has no delegated members yet.' }}
          </text>
        </view>
        <view v-else class="member-list">
          <view
            v-for="member in members"
            :key="member.student_id"
            class="member-card"
            :class="{ tappable: canManageMembers }"
            @click="canManageMembers && openEditMember(member)"
          >
            <view class="member-avatar">{{ (member.name || '?').trim().slice(0, 1).toUpperCase() }}</view>
            <view class="member-main">
              <view class="member-name-row">
                <text class="member-name">{{ member.name }}</text>
                <text v-if="member.is_also_acting_president" class="tag tag-amber">Also Acting President</text>
              </view>
              <text class="meta">{{ member.university_id }}<template v-if="member.department"> · {{ member.department }}</template><template v-if="member.year"> · Year {{ member.year }}</template></text>
              <view class="tag-row">
                <text v-if="member.display_title" class="tag tag-title">{{ member.display_title }}</text>
                <text class="tag tag-preset">{{ memberPresetLabel(member, catalog.presets) }}</text>
                <text v-if="memberExpiryLabel(member)" class="tag tag-expiry">{{ memberExpiryLabel(member) }}</text>
              </view>
            </view>
            <up-icon v-if="canManageMembers" name="arrow-right" color="#c8c9cc" size="16" />
          </view>
        </view>
      </template>
    </template>

    <!-- Acting Presidents -->
    <template v-else-if="activeTab === 'acting'">
      <view class="section-card">
        <view class="section-head">
          <view>
            <text class="section-title">Acting Presidents</text>
            <text class="section-subtitle">Temporarily grant full president access while the president is unavailable.</text>
          </view>
        </view>

        <view v-if="actingFeedback" :class="['feedback', actingFeedback.type]">
          <up-icon :name="actingFeedback.type === 'success' ? 'checkmark-circle' : 'error-circle'" size="16" :color="actingFeedback.type === 'success' ? '#2e7d32' : '#c1121f'" />
          <text>{{ actingFeedback.message }}</text>
        </view>

        <view v-if="!canManageMembers" class="readonly-banner">
          <text>Only the organization’s real president can change the acting president.</text>
        </view>

        <view v-if="actingLoading" class="state-inline">
          <up-loading-icon mode="circle" />
          <text>Loading acting presidents…</text>
        </view>
        <view v-else-if="actingLoadError" class="state-inline">
          <text class="state-copy">{{ actingLoadError }}</text>
          <button class="retry-btn" @click="loadActingPresident()">Retry</button>
        </view>
        <template v-else>
          <view v-if="actingPresidents.length" class="acting-list">
            <view v-for="person in actingPresidents" :key="person.student_id" class="acting-person">
              <view class="member-avatar">{{ (person.name || '?').trim().slice(0, 1).toUpperCase() }}</view>
              <view class="acting-copy">
                <text class="member-name">{{ person.name }}</text>
                <text class="meta">{{ person.university_id }}</text>
                <text class="meta">{{ formatActingAssignedAt(person.assigned_at) }}</text>
              </view>
              <view class="acting-side">
                <text class="tag tag-amber">Acting</text>
                <button
                  v-if="canManageMembers"
                  class="small-danger-btn"
                  :disabled="actingRevoking || actingAssigning"
                  @click="confirmRemoveActingPresident(person)"
                >{{ actingRevokingStudentId === person.student_id ? 'Removing…' : 'Remove' }}</button>
              </view>
            </view>
          </view>
          <view v-else class="state-inline">
            <text class="state-title">No acting president assigned</text>
            <text class="state-copy">Assign a student to temporarily manage this organization.</text>
          </view>

          <view v-if="canManageMembers && !actingAssignOpen" class="acting-actions">
            <button class="primary-btn" :disabled="actingRevoking" @click="openActingAssignPanel">Assign acting president</button>
            <button v-if="actingPresidents.length" class="secondary-btn danger-text" :disabled="actingRevoking || actingAssigning" @click="confirmRemoveAllActingPresidents">
              {{ actingRevokingAll ? 'Removing…' : 'Remove all' }}
            </button>
          </view>

          <view v-if="canManageMembers && actingAssignOpen" class="assign-panel">
            <view class="assign-head">
              <text class="section-title-small">Assign acting president</text>
              <text class="link-btn" @click="closeActingAssignPanel">Cancel</text>
            </view>
            <template v-if="!actingSelectedStudent">
              <up-input v-model="actingQuery" placeholder="Search by name or university student ID" border="surround" clearable @confirm="searchActingStudentsNow" />
              <view v-if="actingSearching" class="state-inline compact">
                <up-loading-icon mode="circle" />
                <text>Searching students…</text>
              </view>
              <view v-else-if="actingSearchError" class="state-inline compact">
                <text class="state-copy">{{ actingSearchError }}</text>
                <button class="retry-btn" @click="searchActingStudentsNow">Try again</button>
              </view>
              <text v-else-if="actingQuery.trim().length < 2" class="meta">Enter at least 2 characters to search students.</text>
              <text v-else-if="actingHasSearched && !actingSearchResults.length" class="meta">No students found. Try another name or student ID.</text>
              <view v-else-if="actingSearchResults.length" class="result-list">
                <view v-for="student in actingSearchResults" :key="student.student_id" class="result-row" @click="selectActingStudent(student)">
                  <view class="member-avatar small">{{ (student.name || '?').slice(0, 1).toUpperCase() }}</view>
                  <view class="result-copy">
                    <text class="member-name">{{ student.name }}</text>
                    <text class="meta">{{ student.university_id }}<template v-if="student.department"> · {{ student.department }}</template><template v-if="student.year"> · Year {{ student.year }}</template></text>
                  </view>
                  <up-icon name="arrow-right" color="#c8c9cc" size="16" />
                </view>
              </view>
            </template>
            <template v-else>
              <view class="selected-card">
                <view class="member-avatar">{{ actingSelectedStudent.name.slice(0, 1).toUpperCase() }}</view>
                <view class="result-copy">
                  <text class="member-name">{{ actingSelectedStudent.name }}</text>
                  <text class="meta">{{ actingSelectedStudent.university_id }}</text>
                </view>
              </view>
              <text v-if="actingSelectedAlreadyActing" class="meta">This student is already an acting president.</text>
              <view class="acting-actions">
                <button class="secondary-btn" :disabled="actingAssigning" @click="clearActingSelectedStudent">Back</button>
                <button class="primary-btn" :disabled="actingAssigning || actingSelectedAlreadyActing" @click="assignActingPresident">
                  {{ actingAssigning ? 'Assigning…' : 'Confirm assignment' }}
                </button>
              </view>
            </template>
          </view>
        </template>
      </view>
    </template>

    <!-- Change History (Audit) -->
    <template v-else>
      <view class="section-card">
        <view class="section-head">
          <view>
            <text class="section-title">Change History (Audit)</text>
            <text class="section-subtitle">Who granted or revoked which powers, in Asia/Shanghai time.</text>
          </view>
        </view>
        <view v-if="auditLoading" class="state-inline">
          <up-loading-icon mode="circle" />
          <text>Loading change history…</text>
        </view>
        <view v-else-if="auditError" class="state-inline">
          <text class="state-copy">{{ auditError }}</text>
          <button class="retry-btn" @click="loadAudit()">Try again</button>
        </view>
        <view v-else-if="!auditRows.length" class="state-inline">
          <text class="state-title">No power changes recorded yet</text>
          <text class="state-copy">Grants and revocations will appear here.</text>
        </view>
        <view v-else class="audit-list">
          <view v-for="row in auditRows" :key="row.entry.id" class="audit-row">
            <view :class="['audit-dot', `audit-dot--${row.view.action}`]" />
            <view class="audit-copy">
              <text class="audit-text">{{ row.view.text }}</text>
              <text class="meta">{{ row.view.action === 'granted' ? 'Granted' : 'Revoked' }}</text>
            </view>
          </view>
        </view>
      </view>
    </template>

    <!-- Add Member Sheet -->
    <up-popup :show="showAddSheet" mode="bottom" round="24" @close="closeAddSheet">
      <view class="sheet">
        <view class="sheet-head">
          <view>
            <text class="sheet-title">Add Member</text>
            <text class="sheet-subtitle">Delegate operational powers without sharing your account.</text>
          </view>
          <up-icon name="close" size="20" color="#666666" @click="closeAddSheet" />
        </view>

        <view v-if="addFeedback" class="feedback error">
          <up-icon name="error-circle" size="16" color="#c1121f" />
          <text>{{ addFeedback }}</text>
        </view>

        <view v-if="!addSelectedStudent" class="form-block">
          <text class="field-label">Student</text>
          <up-input v-model="addQuery" placeholder="Search by name or university student ID" border="surround" clearable />
          <text v-if="addQuery.trim().length < 2" class="meta">Enter at least 2 characters to search students.</text>
          <view v-else-if="addSearching" class="state-inline compact">
            <up-loading-icon mode="circle" />
            <text>Searching students…</text>
          </view>
          <view v-else-if="addSearchError" class="state-inline compact">
            <text class="state-copy">{{ addSearchError }}</text>
            <button class="retry-btn" @click="runAddSearch(addQuery.trim(), addSearchSequence)">Try again</button>
          </view>
          <text v-else-if="addHasSearched && !addSearchResults.length" class="meta">No students found. Try another name or student ID.</text>
          <view v-else-if="addSearchResults.length" class="result-list">
            <view v-for="student in addSearchResults" :key="student.student_id" class="result-row" @click="selectAddStudent(student)">
              <view class="member-avatar small">{{ (student.name || '?').slice(0, 1).toUpperCase() }}</view>
              <view class="result-copy">
                <text class="member-name">{{ student.name }}</text>
                <text class="meta">{{ student.university_id }}<template v-if="student.department"> · {{ student.department }}</template><template v-if="student.year"> · Year {{ student.year }}</template></text>
              </view>
              <up-icon name="arrow-right" color="#c8c9cc" size="16" />
            </view>
          </view>
        </view>
        <view v-else class="form-block">
          <text class="field-label">Student</text>
          <view class="selected-card">
            <view class="member-avatar">{{ addSelectedStudent.name.slice(0, 1).toUpperCase() }}</view>
            <view class="result-copy">
              <text class="member-name">{{ addSelectedStudent.name }}</text>
              <text class="meta">{{ addSelectedStudent.university_id }}<template v-if="addSelectedStudent.department"> · {{ addSelectedStudent.department }}</template></text>
            </view>
            <text class="link-btn" @click="clearAddStudent">Change</text>
          </view>
        </view>

        <view class="form-block">
          <text class="field-label">Display title (optional)</text>
          <up-input v-model="addDisplayTitle" placeholder="Event Ops, Media Lead..." border="surround" :maxlength="64" />
          <text class="meta">Cosmetic only — it doesn’t change permissions.</text>
        </view>

        <view class="form-block">
          <text class="field-label">Quick presets</text>
          <view class="chip-row">
            <view
              :class="['choice-chip', { active: addSelectedPowers.length === 0 }]"
              @click="selectAddPreset(null)"
            >
              <text>No extra powers</text>
            </view>
            <view
              v-for="preset in catalog.presets"
              :key="preset.id"
              :class="['choice-chip', { active: addPresetId === preset.id }]"
              @click="selectAddPreset(preset.id)"
            >
              <text>{{ preset.label }}</text>
            </view>
          </view>
          <text v-if="addPresetId" class="meta">{{ catalog.presets.find((item) => item.id === addPresetId)?.description }}</text>
        </view>

        <view class="form-block accordion">
          <view class="accordion-head" role="button" @click="addCustomizeOpen = !addCustomizeOpen">
            <text class="field-label">Customize powers</text>
            <text class="meta">{{ addCustomizeOpen ? 'Hide' : 'Show' }}</text>
          </view>
          <template v-if="addCustomizeOpen">
            <view v-for="group in categoryGroups" :key="group.category" class="power-group">
              <text class="power-group-label">{{ group.label }}</text>
              <view
                v-for="power in group.items"
                :key="power.id"
                class="power-row"
                role="checkbox"
                :aria-checked="addSelectedPowers.includes(power.id)"
                @click="toggleAddPower(power.id)"
              >
                <view :class="['checkbox', { checked: addSelectedPowers.includes(power.id) }]">
                  <up-icon v-if="addSelectedPowers.includes(power.id)" name="checkmark" size="12" color="#ffffff" />
                </view>
                <view class="power-copy">
                  <text class="power-label">{{ power.label }}</text>
                  <text class="power-desc">{{ power.description }}</text>
                </view>
              </view>
            </view>
            <view v-if="addImpliedPowers.length" class="implied-block">
              <text class="power-group-label">Auto-included</text>
              <view class="chip-row">
                <text v-for="item in addImpliedPowers" :key="item.id" class="implied-chip">{{ item.label }}</text>
              </view>
            </view>
          </template>
        </view>

        <view class="form-block">
          <text class="field-label">Access expires</text>
          <view class="chip-row">
            <view
              v-for="option in EXPIRY_OPTIONS"
              :key="option.value"
              :class="['choice-chip', { active: addExpiryMode === option.value }]"
              @click="selectAddExpiry(option.value)"
            >
              <text>{{ option.label }}</text>
            </view>
          </view>
          <view v-if="addExpiryMode === 'custom'" class="date-field" role="button" @click="openAddDatePicker">
            <text>{{ addCustomExpiryDate || 'Choose a future date' }}</text>
            <up-icon name="calendar" size="16" color="#667085" />
          </view>
        </view>

        <view class="sheet-actions">
          <button class="secondary-btn" :disabled="addSaving" @click="closeAddSheet">Cancel</button>
          <button class="primary-btn" :disabled="addSaving || !addSelectedStudent" @click="submitAddMember">
            {{ addSaving ? 'Adding…' : 'Add Member' }}
          </button>
        </view>
        <up-datetime-picker
          v-model:show="showAddDatePicker"
          v-model="addDatePickerValue"
          mode="date"
          title="Expiry date"
          :min-date="minExpiryTimestamp"
          @confirm="confirmAddDatePicker"
        />
      </view>
    </up-popup>

    <!-- Edit Member Sheet -->
    <up-popup :show="showEditSheet" mode="bottom" round="24" @close="closeEditSheet">
      <view class="sheet">
        <view class="sheet-head">
          <view>
            <text class="sheet-title">{{ editingMember?.name || 'Edit member' }}</text>
            <text class="sheet-subtitle">{{ editingMember?.university_id }}<template v-if="editingMember?.display_title"> · {{ editingMember.display_title }}</template></text>
          </view>
          <up-icon name="close" size="20" color="#666666" @click="closeEditSheet" />
        </view>

        <view v-if="editFeedback" class="feedback error">
          <up-icon name="error-circle" size="16" color="#c1121f" />
          <text>{{ editFeedback }}</text>
        </view>

        <view class="form-block">
          <text class="field-label">Display title (optional)</text>
          <up-input v-model="editDisplayTitle" placeholder="Event Ops, Media Lead..." border="surround" :maxlength="64" />
        </view>

        <view class="form-block">
          <text class="field-label">Quick presets</text>
          <view class="chip-row">
            <view
              :class="['choice-chip', { active: editSelectedPowers.length === 0 }]"
              @click="selectEditPreset(null)"
            >
              <text>No extra powers</text>
            </view>
            <view
              v-for="preset in catalog.presets"
              :key="preset.id"
              :class="['choice-chip', { active: editPresetId === preset.id }]"
              @click="selectEditPreset(preset.id)"
            >
              <text>{{ preset.label }}</text>
            </view>
          </view>
          <text v-if="editPresetId" class="meta">{{ catalog.presets.find((item) => item.id === editPresetId)?.description }}</text>
        </view>

        <view class="form-block accordion">
          <view class="accordion-head" role="button" @click="editCustomizeOpen = !editCustomizeOpen">
            <text class="field-label">Customize powers</text>
            <text class="meta">{{ editCustomizeOpen ? 'Hide' : 'Show' }}</text>
          </view>
          <template v-if="editCustomizeOpen">
            <view v-for="group in categoryGroups" :key="group.category" class="power-group">
              <text class="power-group-label">{{ group.label }}</text>
              <view
                v-for="power in group.items"
                :key="power.id"
                class="power-row"
                role="checkbox"
                :aria-checked="editSelectedPowers.includes(power.id)"
                @click="toggleEditPower(power.id)"
              >
                <view :class="['checkbox', { checked: editSelectedPowers.includes(power.id) }]">
                  <up-icon v-if="editSelectedPowers.includes(power.id)" name="checkmark" size="12" color="#ffffff" />
                </view>
                <view class="power-copy">
                  <text class="power-label">{{ power.label }}</text>
                  <text class="power-desc">{{ power.description }}</text>
                </view>
              </view>
            </view>
            <view v-if="editImpliedPowers.length" class="implied-block">
              <text class="power-group-label">Auto-included</text>
              <view class="chip-row">
                <text v-for="item in editImpliedPowers" :key="item.id" class="implied-chip">{{ item.label }}</text>
              </view>
            </view>
          </template>
        </view>

        <view class="form-block">
          <text class="field-label">Access expires</text>
          <view class="chip-row">
            <view
              v-for="option in EXPIRY_OPTIONS"
              :key="option.value"
              :class="['choice-chip', { active: editExpiryMode === option.value }]"
              @click="selectEditExpiry(option.value)"
            >
              <text>{{ option.label }}</text>
            </view>
          </view>
          <view v-if="editExpiryMode === 'custom'" class="date-field" role="button" @click="openEditDatePicker">
            <text>{{ editCustomExpiryDate || 'Choose a future date' }}</text>
            <up-icon name="calendar" size="16" color="#667085" />
          </view>
          <text v-if="memberExpiryLabel({ direct_powers: editingMember?.direct_powers ?? [] })" class="meta">{{ memberExpiryLabel({ direct_powers: editingMember?.direct_powers ?? [] }) }}</text>
        </view>

        <view class="remove-block">
          <button
            class="danger-btn"
            :disabled="editRemoving || editSaving || editingMember?.is_also_acting_president === true"
            @click="confirmRemoveEditingMember"
          >
            {{ editRemoving ? 'Removing…' : 'Remove Member' }}
          </button>
          <text v-if="editingMember?.is_also_acting_president" class="meta">Revoke acting president status first</text>
        </view>

        <view class="sheet-actions">
          <button class="secondary-btn" :disabled="editSaving || editRemoving" @click="closeEditSheet">Cancel</button>
          <button class="primary-btn" :disabled="editSaving || editRemoving" @click="submitEditMember">
            {{ editSaving ? 'Saving…' : 'Save Changes' }}
          </button>
        </view>
        <up-datetime-picker
          v-model:show="showEditDatePicker"
          v-model="editDatePickerValue"
          mode="date"
          title="Expiry date"
          :min-date="minExpiryTimestamp"
          @confirm="confirmEditDatePicker"
        />
      </view>
    </up-popup>
  </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.page {
  box-sizing: border-box;
  width: 100%;
  min-height: 100vh;
  margin: 0 auto;
  padding: calc(24rpx + var(--app-safe-top, env(safe-area-inset-top, 0px))) 24rpx calc(48rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px)));
  display: flex;
  flex-direction: column;
  gap: 22rpx;
  background: $background;
  color: $text-primary;
  font-family: $font-family;
  overflow-x: hidden;
}

.head { display: flex; flex-direction: column; gap: 16rpx; min-width: 0; }
.head-top { display: flex; align-items: center; gap: 16rpx; min-width: 0; }
.back-btn { width: 64rpx; height: 64rpx; flex-shrink: 0; display: flex; align-items: center; justify-content: center; border-radius: 50%; background: $surface; border: 1rpx solid $surface-dim; }
.head-copy { min-width: 0; display: flex; flex-direction: column; gap: 2rpx; }
.eyebrow { color: $text-secondary; font-size: 20rpx; font-weight: 700; letter-spacing: 1rpx; text-transform: uppercase; }
.title { color: $text-primary; font-size: 38rpx; font-weight: 800; line-height: 1.2; }
.org-switcher { width: 100%; white-space: nowrap; }
.org-pill { display: inline-flex; align-items: center; margin-right: 12rpx; padding: 10rpx 22rpx; border-radius: 999rpx; background: $surface; border: 1rpx solid rgba($primary, .18); color: $text-secondary; font-size: 21rpx; font-weight: 700; }
.org-pill.active { background: $primary-gradient; border-color: transparent; color: $text-on-primary; }

.tab-bar { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8rpx; padding: 8rpx; border-radius: 20rpx; background: $surface; border: 1rpx solid $surface-dim; }
.tab { min-width: 0; padding: 16rpx 6rpx; border-radius: 14rpx; text-align: center; color: $text-secondary; font-size: 21rpx; font-weight: 700; line-height: 1.25; }
.tab.active { background: $primary-gradient; color: $text-on-primary; box-shadow: 0 6rpx 14rpx rgba($primary, .2); }

.summary-card, .section-card, .state-card { box-sizing: border-box; width: 100%; padding: 24rpx; border-radius: 22rpx; background: $surface; border: 1rpx solid $surface-dim; box-shadow: $shadow-ambient; }
.summary-card { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; flex-wrap: wrap; }
.summary-main { display: flex; flex-direction: column; gap: 10rpx; min-width: 0; flex: 1; }
.president-row { display: flex; align-items: center; gap: 12rpx; min-width: 0; flex-wrap: wrap; }
.president-badge { flex-shrink: 0; padding: 6rpx 14rpx; border-radius: 999rpx; background: #fff1ee; color: $primary; font-size: 19rpx; font-weight: 800; }
.president-copy { display: flex; flex-direction: column; gap: 2rpx; min-width: 0; }
.president-name { font-size: 27rpx; font-weight: 800; word-break: break-word; }
.member-count { color: $text-secondary; font-size: 22rpx; font-weight: 600; }
.meta { color: $text-secondary; font-size: 21rpx; line-height: 1.45; word-break: break-word; }

.readonly-banner { padding: 18rpx 20rpx; border-radius: 16rpx; background: #fff8e6; border: 1rpx solid #f4d58d; color: #7a4b00; font-size: 22rpx; line-height: 1.45; }
.inline-error { padding: 16rpx 20rpx; border-radius: 14rpx; background: #fdecea; color: #b42318; font-size: 22rpx; line-height: 1.4; }

.state-card { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12rpx; min-height: 180rpx; text-align: center; color: $text-secondary; font-size: 23rpx; }
.state-inline { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10rpx; min-height: 160rpx; padding: 16rpx; text-align: center; color: $text-secondary; font-size: 22rpx; }
.state-inline.compact { min-height: 96rpx; padding: 10rpx; }
.state-title { color: $text-primary; font-size: 27rpx; font-weight: 800; }
.state-copy { color: $text-secondary; font-size: 22rpx; line-height: 1.5; }

.member-list, .acting-list, .audit-list, .result-list { display: flex; flex-direction: column; gap: 12rpx; }
.member-card { display: flex; align-items: flex-start; gap: 16rpx; padding: 22rpx; border-radius: 20rpx; background: $surface; border: 1rpx solid $surface-dim; box-shadow: $shadow-ambient; box-sizing: border-box; width: 100%; }
.member-card.tappable { cursor: pointer; }
.member-avatar { width: 68rpx; height: 68rpx; flex-shrink: 0; display: flex; align-items: center; justify-content: center; border-radius: 50%; background: $primary-gradient; color: #fff; font-size: 28rpx; font-weight: 800; }
.member-avatar.small { width: 56rpx; height: 56rpx; font-size: 23rpx; }
.member-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6rpx; }
.member-name-row { display: flex; align-items: center; gap: 10rpx; flex-wrap: wrap; min-width: 0; }
.member-name { font-size: 27rpx; font-weight: 800; word-break: break-word; }
.tag-row { display: flex; flex-wrap: wrap; gap: 8rpx; margin-top: 4rpx; }
.tag { display: inline-flex; align-items: center; padding: 5rpx 12rpx; border-radius: 999rpx; font-size: 19rpx; font-weight: 700; line-height: 1.3; max-width: 100%; word-break: break-word; }
.tag-title { background: #eef2ff; color: #3730a3; }
.tag-preset { background: #e9f7ec; color: #2e7d32; }
.tag-expiry { background: #fff1db; color: #a45d00; }
.tag-amber { background: #fff1db; color: #a45d00; }

.section-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12rpx; margin-bottom: 16rpx; }
.section-title { display: block; color: $text-primary; font-size: 29rpx; font-weight: 800; }
.section-title-small { color: $text-primary; font-size: 25rpx; font-weight: 800; }
.section-subtitle { display: block; margin-top: 4rpx; color: $text-secondary; font-size: 21rpx; line-height: 1.45; }

.feedback { display: flex; align-items: center; gap: 8rpx; padding: 12rpx 16rpx; border-radius: 14rpx; font-size: 22rpx; line-height: 1.4; margin-bottom: 12rpx; }
.feedback.success { background: #edf7ee; color: #2e7d32; }
.feedback.error { background: #fdecea; color: #c1121f; }

.acting-person { display: flex; align-items: center; gap: 14rpx; padding: 20rpx; border-radius: 18rpx; background: $surface-container-low; border: 1rpx solid $divider; }
.acting-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3rpx; }
.acting-side { flex-shrink: 0; display: flex; flex-direction: column; align-items: flex-end; gap: 8rpx; }
.acting-actions { display: flex; gap: 12rpx; margin-top: 16rpx; flex-wrap: wrap; }
.acting-actions > * { flex: 1; min-width: 200rpx; }
.assign-panel { display: flex; flex-direction: column; gap: 14rpx; margin-top: 16rpx; padding: 20rpx; border-radius: 18rpx; background: #fff9f8; border: 1rpx solid rgba($primary, .18); }
.assign-head { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; }
.selected-card { display: flex; align-items: center; gap: 14rpx; padding: 16rpx; border-radius: 16rpx; background: $surface; border: 1rpx solid $divider; min-width: 0; }
.result-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3rpx; }
.result-row { display: flex; align-items: center; gap: 14rpx; padding: 16rpx 4rpx; border-bottom: 1rpx solid $divider; min-width: 0; }
.result-list { max-height: 420rpx; overflow-y: auto; }

.audit-row { display: flex; align-items: flex-start; gap: 14rpx; padding: 16rpx 4rpx; border-bottom: 1rpx solid $divider; }
.audit-dot { width: 16rpx; height: 16rpx; margin-top: 8rpx; flex-shrink: 0; border-radius: 50%; background: #2e7d32; }
.audit-dot--revoked { background: #c1121f; }
.audit-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4rpx; }
.audit-text { font-size: 23rpx; line-height: 1.5; color: $text-primary; word-break: break-word; }

.primary-btn, .secondary-btn, .danger-btn, .retry-btn, .small-danger-btn.primary-btn, .danger-btn { min-height: 76rpx; margin: 0; padding: 0 28rpx; border-radius: 16rpx; font-size: 24rpx; font-weight: 800; line-height: 1.2; display: inline-flex; align-items: center; justify-content: center; }
.primary-btn::after, .secondary-btn::after, .danger-btn::after, .retry-btn::after, .small-danger-btn::after { border: 0; }
.primary-btn { background: $primary-gradient; color: $text-on-primary; box-shadow: 0 8rpx 16rpx rgba($primary, .2); }
.secondary-btn { background: $surface-container; color: $text-primary; border: 1rpx solid $divider; }
.danger-btn { background: #fdecea; color: #b42318; border: 1rpx solid #f5b5ae; width: 100%; }
.danger-text { color: #b42318; }
.small-danger-btn { min-height: 56rpx; margin: 0; padding: 0 20rpx; border-radius: 12rpx; background: #fdecea; color: #b42318; font-size: 21rpx; font-weight: 700; }
.retry-btn { min-height: 64rpx; background: #fff4ee; color: $primary; border: 1rpx solid rgba($primary, .2); font-size: 22rpx; }
.primary-btn[disabled], .secondary-btn[disabled], .danger-btn[disabled], .small-danger-btn[disabled], .retry-btn[disabled] { opacity: .5; }
.add-btn { flex-shrink: 0; min-height: 68rpx; padding: 0 22rpx; font-size: 22rpx; }

.sheet { display: flex; flex-direction: column; gap: 18rpx; max-height: 88vh; overflow-y: auto; box-sizing: border-box; background: #fff; padding: 28rpx 28rpx calc(26rpx + var(--app-safe-bottom, env(safe-area-inset-bottom, 0px))); }
.sheet-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16rpx; }
.sheet-title { display: block; color: $text-primary; font-size: 33rpx; font-weight: 800; }
.sheet-subtitle { display: block; margin-top: 4rpx; color: $text-secondary; font-size: 21rpx; line-height: 1.4; }
.form-block { display: flex; flex-direction: column; gap: 10rpx; min-width: 0; }
.field-label { color: $text-primary; font-size: 23rpx; font-weight: 800; }
.chip-row { display: flex; flex-wrap: wrap; gap: 10rpx; }
.choice-chip { padding: 12rpx 20rpx; border-radius: 999rpx; background: $surface-container; border: 1rpx solid $divider; color: $text-secondary; font-size: 21rpx; font-weight: 700; }
.choice-chip.active { background: $primary-gradient; border-color: transparent; color: $text-on-primary; }
.accordion { padding: 18rpx; border-radius: 16rpx; background: $surface-container-low; border: 1rpx solid $divider; }
.accordion-head { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; }
.power-group { display: flex; flex-direction: column; gap: 8rpx; margin-top: 12rpx; }
.power-group-label { color: $text-secondary; font-size: 19rpx; font-weight: 800; letter-spacing: .5rpx; text-transform: uppercase; }
.power-row { display: flex; align-items: flex-start; gap: 12rpx; padding: 12rpx 0; border-bottom: 1rpx solid $divider; }
.checkbox { width: 36rpx; height: 36rpx; flex-shrink: 0; display: flex; align-items: center; justify-content: center; border-radius: 10rpx; border: 2rpx solid #cbd5e1; background: #fff; margin-top: 2rpx; }
.checkbox.checked { border-color: transparent; background: $primary; }
.power-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2rpx; }
.power-label { color: $text-primary; font-size: 23rpx; font-weight: 700; line-height: 1.35; }
.power-desc { color: $text-secondary; font-size: 20rpx; line-height: 1.4; }
.implied-block { display: flex; flex-direction: column; gap: 8rpx; margin-top: 12rpx; }
.implied-chip { display: inline-flex; padding: 6rpx 12rpx; border-radius: 999rpx; background: #eef2f6; color: $text-secondary; font-size: 19rpx; font-weight: 600; }
.date-field { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; min-height: 76rpx; padding: 0 20rpx; border-radius: 14rpx; border: 1rpx solid #e5e7eb; background: #fff; color: $text-primary; font-size: 23rpx; }
.remove-block { display: flex; flex-direction: column; gap: 8rpx; padding-top: 8rpx; border-top: 1rpx solid $divider; }
.sheet-actions { display: flex; gap: 12rpx; padding-top: 4rpx; }
.sheet-actions > * { flex: 1; min-width: 0; }
.link-btn { color: $primary; font-size: 22rpx; font-weight: 800; padding: 8rpx 4rpx; }
</style>
