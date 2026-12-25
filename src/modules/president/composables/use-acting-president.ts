import { computed, ref, watch, type Ref } from 'vue';
import * as presidentApi from '@/app/data/api/president.api';
import type { ActingPresident, ActingPresidentResponse, StudentSearchResult } from '@/app/data/models/president.models';
import { handlePresidentApiError } from './use-president-org';

export interface ActingPresidentApi {
    getActingPresident(orgId: number): Promise<ActingPresidentResponse>;
    assignActingPresident(orgId: number, studentId: number): Promise<ActingPresidentResponse>;
    unassignActingPresident(orgId: number, studentId: number): Promise<ActingPresidentResponse>;
    revokeActingPresident(orgId: number): Promise<ActingPresidentResponse>;
    searchStudents(query: string, limit?: number): Promise<StudentSearchResult[]>;
}

export interface ActingPresidentFeedback {
    type: 'success' | 'error';
    message: string;
}

function errorMessage(error: unknown, fallback: string): string {
    const message = error && typeof error === 'object' && 'message' in error
        ? String((error as { message?: unknown }).message ?? '').trim()
        : '';
    return message && message !== 'Request failed' ? message : fallback;
}

async function permissionErrorMessage(error: unknown, fallback: string): Promise<string> {
    const status = (error as { statusCode?: number })?.statusCode;
    if (status === 403) {
        await handlePresidentApiError(error);
        return 'Only the organization’s real president can change acting presidents.';
    }
    return errorMessage(error, fallback);
}

export function useActingPresident(
    orgId: Ref<number | null>,
    canManage: Ref<boolean>,
    api: ActingPresidentApi = presidentApi,
) {
    const showSheet = ref(false);
    const actingPresidents = ref<ActingPresident[]>([]);
    const loading = ref(false);
    const loadError = ref('');
    const feedback = ref<ActingPresidentFeedback | null>(null);

    const assignPanelOpen = ref(false);
    const query = ref('');
    const searchResults = ref<StudentSearchResult[]>([]);
    const searching = ref(false);
    const searchError = ref('');
    const hasSearched = ref(false);
    const selectedStudent = ref<StudentSearchResult | null>(null);
    const assigning = ref(false);
    const revokingStudentId = ref<number | null>(null);
    const revokingAll = ref(false);
    const revoking = computed(() => revokingStudentId.value !== null || revokingAll.value);
    const selectedAlreadyActing = computed(() => Boolean(
        selectedStudent.value
        && actingPresidents.value.some((item) => item.student_id === selectedStudent.value?.student_id),
    ));

    let loadSequence = 0;
    let searchSequence = 0;
    let searchTimer: ReturnType<typeof setTimeout> | null = null;

    function clearSearchTimer() {
        if (searchTimer) clearTimeout(searchTimer);
        searchTimer = null;
    }

    function resetSearch() {
        clearSearchTimer();
        searchSequence += 1;
        query.value = '';
        searchResults.value = [];
        searching.value = false;
        searchError.value = '';
        hasSearched.value = false;
        selectedStudent.value = null;
    }

    function resetAssignFlow() {
        assignPanelOpen.value = false;
        resetSearch();
    }

    async function load() {
        const id = orgId.value;
        if (!id) return;
        const sequence = ++loadSequence;
        loading.value = true;
        loadError.value = '';
        try {
            const response = await api.getActingPresident(id);
            if (sequence !== loadSequence) return;
            actingPresidents.value = response.acting_presidents;
        } catch (error) {
            if (sequence !== loadSequence) return;
            if (!await handlePresidentApiError(error)) {
                loadError.value = errorMessage(error, 'Could not load acting presidents. Please try again.');
            }
        } finally {
            if (sequence === loadSequence) loading.value = false;
        }
    }

    function open() {
        if (!orgId.value) return;
        feedback.value = null;
        resetAssignFlow();
        showSheet.value = true;
        void load();
    }

    function close() {
        if (assigning.value || revoking.value) return;
        showSheet.value = false;
        resetAssignFlow();
    }

    function openAssign() {
        if (!canManage.value) return;
        feedback.value = null;
        resetSearch();
        assignPanelOpen.value = true;
    }

    function closeAssign() {
        if (assigning.value) return;
        assignPanelOpen.value = false;
        resetSearch();
    }

    async function runSearch(term: string, sequence: number) {
        searching.value = true;
        searchError.value = '';
        hasSearched.value = true;
        try {
            const found = await api.searchStudents(term, 20);
            if (sequence !== searchSequence) return;
            searchResults.value = found;
        } catch (error) {
            if (sequence !== searchSequence) return;
            searchResults.value = [];
            if (!await handlePresidentApiError(error)) {
                searchError.value = errorMessage(error, 'Could not search students. Please try again.');
            }
        } finally {
            if (sequence === searchSequence) searching.value = false;
        }
    }

    watch(query, (value) => {
        if (!assignPanelOpen.value) return;
        clearSearchTimer();
        const sequence = ++searchSequence;
        searchError.value = '';
        searchResults.value = [];
        hasSearched.value = false;
        selectedStudent.value = null;
        const term = value.trim();
        if (term.length < 2) {
            searching.value = false;
            return;
        }
        searching.value = true;
        searchTimer = setTimeout(() => { void runSearch(term, sequence); }, 300);
    });

    function searchNow() {
        if (!canManage.value) return;
        clearSearchTimer();
        const term = query.value.trim();
        if (term.length < 2) {
            searchSequence += 1;
            searching.value = false;
            hasSearched.value = false;
            searchError.value = '';
            searchResults.value = [];
            return;
        }
        const sequence = ++searchSequence;
        void runSearch(term, sequence);
    }

    function selectStudent(student: StudentSearchResult) {
        if (!canManage.value || assigning.value) return;
        clearSearchTimer();
        searchSequence += 1;
        searching.value = false;
        searchError.value = '';
        selectedStudent.value = student;
    }

    function clearSelectedStudent() {
        if (assigning.value) return;
        selectedStudent.value = null;
    }

    async function assign() {
        if (!canManage.value || assigning.value || revoking.value) return;
        const id = orgId.value;
        const student = selectedStudent.value;
        if (!id || !student) return;

        assigning.value = true;
        feedback.value = null;
        try {
            const response = await api.assignActingPresident(id, student.student_id);
            if (response.acting_presidents.length) {
                actingPresidents.value = response.acting_presidents;
            } else if (!actingPresidents.value.some((item) => item.student_id === student.student_id)) {
                actingPresidents.value = [
                    ...actingPresidents.value,
                    {
                        student_id: student.student_id,
                        university_id: student.university_id,
                        name: student.name,
                        assigned_by_user_id: null,
                        assigned_at: new Date().toISOString(),
                    },
                ];
            }
            const name = actingPresidents.value.find((item) => item.student_id === student.student_id)?.name || student.name;
            feedback.value = { type: 'success', message: `${name} is now acting president.` };
            assignPanelOpen.value = false;
            resetSearch();
        } catch (error) {
            const status = (error as { statusCode?: number })?.statusCode;
            const message = status === 404
                ? 'Student not found. Choose another student.'
                : status === 400
                    ? 'The organization’s real president can’t be assigned as acting president.'
                    : await permissionErrorMessage(error, 'Could not assign acting president. Please try again.');
            feedback.value = { type: 'error', message };
        } finally {
            assigning.value = false;
        }
    }

    async function remove(student: ActingPresident) {
        if (!canManage.value || revoking.value || assigning.value) return;
        const id = orgId.value;
        if (!id) return;

        revokingStudentId.value = student.student_id;
        feedback.value = null;
        try {
            const response = await api.unassignActingPresident(id, student.student_id);
            actingPresidents.value = response.acting_presidents.length
                ? response.acting_presidents
                : actingPresidents.value.filter((item) => item.student_id !== student.student_id);
            feedback.value = { type: 'success', message: `${student.name} was removed as acting president.` };
            if (assignPanelOpen.value) resetAssignFlow();
        } catch (error) {
            feedback.value = {
                type: 'error',
                message: await permissionErrorMessage(error, 'Could not remove acting president. Please try again.'),
            };
        } finally {
            revokingStudentId.value = null;
        }
    }

    function confirmRemove(student: ActingPresident) {
        if (!canManage.value || revoking.value || assigning.value || !student) return;
        uni.showModal({
            title: 'Remove acting president?',
            content: `${student.name} will immediately lose president access to this organization.`,
            confirmText: 'Remove',
            confirmColor: '#C1121F',
            success: (result) => {
                if (!result.confirm) return;
                return remove(student);
            },
        });
    }

    async function revokeAll() {
        if (!canManage.value || revoking.value || assigning.value || !actingPresidents.value.length) return;
        const id = orgId.value;
        if (!id) return;

        revokingAll.value = true;
        feedback.value = null;
        try {
            await api.revokeActingPresident(id);
            actingPresidents.value = [];
            feedback.value = { type: 'success', message: 'All acting presidents were removed.' };
            if (assignPanelOpen.value) resetAssignFlow();
        } catch (error) {
            feedback.value = {
                type: 'error',
                message: await permissionErrorMessage(error, 'Could not remove acting presidents. Please try again.'),
            };
        } finally {
            revokingAll.value = false;
        }
    }

    function confirmRemoveAll() {
        if (!canManage.value || revoking.value || assigning.value || !actingPresidents.value.length) return;
        const count = actingPresidents.value.length;
        uni.showModal({
            title: 'Remove all acting presidents?',
            content: `${count} acting president${count === 1 ? '' : 's'} will immediately lose president access to this organization.`,
            confirmText: 'Remove all',
            confirmColor: '#C1121F',
            success: (result) => {
                if (!result.confirm) return;
                return revokeAll();
            },
        });
    }

    function dispose() {
        clearSearchTimer();
        loadSequence += 1;
        searchSequence += 1;
    }

    watch(orgId, () => {
        loadSequence += 1;
        actingPresidents.value = [];
        loading.value = false;
        loadError.value = '';
        feedback.value = null;
        showSheet.value = false;
        revokingStudentId.value = null;
        revokingAll.value = false;
        resetAssignFlow();
    }, { immediate: true });

    return {
        showSheet,
        actingPresidents,
        loading,
        loadError,
        feedback,
        assignPanelOpen,
        query,
        searchResults,
        searching,
        searchError,
        hasSearched,
        selectedStudent,
        selectedAlreadyActing,
        assigning,
        revokingStudentId,
        revokingAll,
        revoking,
        load,
        open,
        close,
        openAssign,
        closeAssign,
        searchNow,
        selectStudent,
        clearSelectedStudent,
        assign,
        remove,
        confirmRemove,
        revokeAll,
        confirmRemoveAll,
        dispose,
    };
}
