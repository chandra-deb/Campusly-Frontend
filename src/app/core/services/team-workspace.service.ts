import { getStorageValue, removeStorageValue, setStorageValue } from '@/app/core/services/storage.service';

const TEAM_WORKSPACE_STORAGE_KEY = 'cams.student.team-workspaces';

export interface StoredTeamWorkspaceEntry {
    activityId: number;
    trackId: number | null;
    teamId: number;
    updatedAt: number;
}

type TeamWorkspaceStore = Record<string, StoredTeamWorkspaceEntry>;

function readStore(): TeamWorkspaceStore {
    return getStorageValue<TeamWorkspaceStore>(TEAM_WORKSPACE_STORAGE_KEY) ?? {};
}

function writeStore(store: TeamWorkspaceStore): void {
    if (!Object.keys(store).length) {
        removeStorageValue(TEAM_WORKSPACE_STORAGE_KEY);
        return;
    }

    setStorageValue(TEAM_WORKSPACE_STORAGE_KEY, store);
}

export function getStoredTeamWorkspace(activityId: number): StoredTeamWorkspaceEntry | null {
    const store = readStore();
    return store[String(activityId)] ?? null;
}

export function saveStoredTeamWorkspace(
    activityId: number,
    teamId: number,
    trackId?: number | null,
): StoredTeamWorkspaceEntry {
    const store = readStore();
    const nextEntry: StoredTeamWorkspaceEntry = {
        activityId,
        teamId,
        trackId: typeof trackId === 'number' ? trackId : null,
        updatedAt: Date.now(),
    };

    store[String(activityId)] = nextEntry;
    writeStore(store);
    return nextEntry;
}

export function clearStoredTeamWorkspace(activityId: number): void {
    const store = readStore();
    delete store[String(activityId)];
    writeStore(store);
}
