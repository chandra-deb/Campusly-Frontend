import { STORAGE_KEYS } from '@/app/core/constants/storage-keys';
import { getStorageValue, setStorageValue } from '@/app/core/services/storage.service';
import type {
    PresidentCopilotMockState,
    PresidentCopilotPersistedState,
    PresidentCopilotScope,
    PresidentCopilotSession,
} from '@/app/data/models/president-copilot.models';

const MAX_SESSIONS_PER_SCOPE = 10;
const MAX_TIMELINE_ITEMS = 100;

function createEmptyMockState(): PresidentCopilotMockState {
    return {
        createdActivities: [],
        activitySessionAdds: {},
        activityStatusOverrides: {},
        inviteOverrides: {},
        memberAdds: [],
        removedMemberStudentIds: [],
        registrationCancellations: [],
        windowCreates: {},
        windowOverrides: {},
        volunteerAdds: {},
        volunteerRemovals: {},
        counters: {
            activityId: 900000,
            sessionId: 910000,
            roleId: 920000,
            windowId: 930000,
            inviteSeed: 1,
            volunteerId: 940000,
        },
    };
}

function createEmptyPersistedState(): PresidentCopilotPersistedState {
    return {
        sessionsByScope: {},
        mockStateByScope: {},
    };
}

function readPersistedState(): PresidentCopilotPersistedState {
    const stored = getStorageValue<PresidentCopilotPersistedState>(STORAGE_KEYS.PRESIDENT_COPILOT);

    if (!stored || typeof stored !== 'object') {
        return createEmptyPersistedState();
    }

    return {
        sessionsByScope: stored.sessionsByScope ?? {},
        mockStateByScope: stored.mockStateByScope ?? {},
    };
}

function writePersistedState(state: PresidentCopilotPersistedState): void {
    setStorageValue(STORAGE_KEYS.PRESIDENT_COPILOT, state);
}

function pruneSessions(sessions: PresidentCopilotSession[]): PresidentCopilotSession[] {
    return [...sessions]
        .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt))
        .slice(0, MAX_SESSIONS_PER_SCOPE)
        .map((session) => ({
            ...session,
            timeline: session.timeline.slice(-MAX_TIMELINE_ITEMS),
        }));
}

export function buildPresidentCopilotScopeKey(scope: PresidentCopilotScope): string {
    return `${scope.userId}:${scope.orgId}`;
}

export function getPresidentCopilotScopeState(scope: PresidentCopilotScope): {
    sessions: PresidentCopilotSession[];
    mockState: PresidentCopilotMockState;
} {
    const root = readPersistedState();
    const scopeKey = buildPresidentCopilotScopeKey(scope);

    return {
        sessions: root.sessionsByScope[scopeKey] ?? [],
        mockState: root.mockStateByScope[scopeKey] ?? createEmptyMockState(),
    };
}

export function savePresidentCopilotScopeState(
    scope: PresidentCopilotScope,
    sessions: PresidentCopilotSession[],
    mockState: PresidentCopilotMockState,
): void {
    const root = readPersistedState();
    const scopeKey = buildPresidentCopilotScopeKey(scope);

    root.sessionsByScope[scopeKey] = pruneSessions(sessions);
    root.mockStateByScope[scopeKey] = mockState;

    writePersistedState(root);
}

export function createPresidentCopilotMockState(): PresidentCopilotMockState {
    return createEmptyMockState();
}
