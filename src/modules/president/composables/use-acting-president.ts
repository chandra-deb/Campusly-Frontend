import { ref, watch, type Ref } from 'vue';
import {
    assignActingPresident,
    getActingPresident,
    revokeActingPresident,
    searchStudents,
} from '@/app/data/api/president.api';
import type { ActingPresident, StudentSearchResult } from '@/app/data/models/president.models';
import { handlePresidentApiError } from './use-president-org';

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

export function useActingPresident(orgId: Ref<number | null>, canManage: Ref<boolean>) {
    const showSheet = ref(false);
    const actingPresident = ref<ActingPresident | null>(null);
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
    const revoking = ref(false);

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
            const response = await getActingPresident(id);
            if (sequence !== loadSequence) return;
            actingPresident.value = response.acting_president;
        } catch (error) {
            if (sequence !== loadSequence) return;
            if (!handlePresidentApiError(error)) {
                loadError.value = errorMessage(error, 'Could not load acting president. Please try again.');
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
            const found = await searchStudents(term, 20);
            if (sequence !== searchSequence) return;
            searchResults.value = found;
        } catch (error) {
            if (sequence !== searchSequence) return;
            searchResults.value = [];
            if (!handlePresidentApiError(error)) {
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
        if (!canManage.value || assigning.value) return;
        const id = orgId.value;
        const student = selectedStudent.value;
        if (!id || !student) return;

        assigning.value = true;
        feedback.value = null;
        try {
            const response = await assignActingPresident(id, student.student_id);
            actingPresident.value = response.acting_president ?? {
                student_id: student.student_id,
                university_id: student.university_id,
                name: student.name,
                assigned_by_user_id: '',
                assigned_at: new Date().toISOString(),
            };
            const name = actingPresident.value.name || student.name;
            feedback.value = { type: 'success', message: `${name} is now acting president.` };
            assignPanelOpen.value = false;
            resetSearch();
        } catch (error) {
            if (!handlePresidentApiError(error)) {
                const status = (error as { statusCode?: number })?.statusCode;
                const message = status === 404
                    ? 'Student not found. Choose another student.'
                    : status === 400
                        ? 'The organization’s real president can’t be assigned as acting president.'
                        : errorMessage(error, 'Could not assign acting president. Please try again.');
                feedback.value = { type: 'error', message };
            }
        } finally {
            assigning.value = false;
        }
    }

    async function revoke() {
        if (!canManage.value || revoking.value) return;
        const id = orgId.value;
        if (!id) return;

        revoking.value = true;
        feedback.value = null;
        try {
            await revokeActingPresident(id);
            actingPresident.value = null;
            feedback.value = { type: 'success', message: 'Acting president access revoked.' };
            if (assignPanelOpen.value) resetAssignFlow();
        } catch (error) {
            if (!handlePresidentApiError(error)) {
                feedback.value = {
                    type: 'error',
                    message: errorMessage(error, 'Could not revoke acting president. Please try again.'),
                };
            }
        } finally {
            revoking.value = false;
        }
    }

    function confirmRevoke() {
        if (!canManage.value || revoking.value || !actingPresident.value) return;
        const acting = actingPresident.value;
        uni.showModal({
            title: 'Revoke acting president?',
            content: `${acting.name} will immediately lose president access to this organization.`,
            confirmText: 'Revoke',
            confirmColor: '#C1121F',
            success: (result) => {
                if (!result.confirm) return;
                return revoke();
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
        actingPresident.value = null;
        loading.value = false;
        loadError.value = '';
        feedback.value = null;
        showSheet.value = false;
        resetAssignFlow();
    }, { immediate: true });

    return {
        showSheet,
        actingPresident,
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
        assigning,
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
        revoke,
        confirmRevoke,
        dispose,
    };
}
