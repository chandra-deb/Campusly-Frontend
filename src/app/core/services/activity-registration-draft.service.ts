import { getStorageValue, removeStorageValue, setStorageValue } from '@/app/core/services/storage.service';

const ACTIVITY_REGISTRATION_DRAFTS_KEY = 'cams.student.registration-drafts';

export interface StoredActivityRegistrationDraft {
    activityId: number;
    trackId: number;
    answers: Record<string, unknown>;
    updatedAt: number;
}

type ActivityRegistrationDraftStore = Record<string, StoredActivityRegistrationDraft>;

function readStore(): ActivityRegistrationDraftStore {
    return getStorageValue<ActivityRegistrationDraftStore>(ACTIVITY_REGISTRATION_DRAFTS_KEY) ?? {};
}

function writeStore(store: ActivityRegistrationDraftStore): void {
    if (!Object.keys(store).length) {
        removeStorageValue(ACTIVITY_REGISTRATION_DRAFTS_KEY);
        return;
    }

    setStorageValue(ACTIVITY_REGISTRATION_DRAFTS_KEY, store);
}

export function getStoredActivityRegistrationDraft(
    activityId: number,
): StoredActivityRegistrationDraft | null {
    const store = readStore();
    return store[String(activityId)] ?? null;
}

export function saveStoredActivityRegistrationDraft(
    activityId: number,
    trackId: number,
    answers: Record<string, unknown>,
): StoredActivityRegistrationDraft {
    const store = readStore();
    const nextEntry: StoredActivityRegistrationDraft = {
        activityId,
        trackId,
        answers,
        updatedAt: Date.now(),
    };

    store[String(activityId)] = nextEntry;
    writeStore(store);
    return nextEntry;
}

export function clearStoredActivityRegistrationDraft(activityId: number): void {
    const store = readStore();
    delete store[String(activityId)];
    writeStore(store);
}
