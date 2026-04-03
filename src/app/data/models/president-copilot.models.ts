import type { OrganizationMemberResponse } from '@/app/data/models/organization-member.models';
import type {
    ActivitySession,
    ActivityStatus,
    ActivitySummary,
    ActivityType,
    AttendanceMode,
    AttendanceWindowSummary,
    MemberInviteInfoResponse,
    VolunteerInfo,
} from '@/app/data/models/activity.models';
import type { OrgRole } from '@/app/data/models/auth.models';

export type PresidentCopilotToolSource = 'live' | 'mock';
export type PresidentCopilotToolStatus = 'completed' | 'failed' | 'planned';
export type PresidentCopilotMessageRole = 'user' | 'assistant';
export type PresidentCopilotActionStatus = 'pending' | 'confirmed' | 'cancelled';

export type PresidentCopilotToolName =
    | 'workspace_overview'
    | 'activity_resolver'
    | 'activity_sessions'
    | 'registrations'
    | 'session_analytics'
    | 'window_summary'
    | 'window_detail'
    | 'members'
    | 'member_search'
    | 'member_invite'
    | 'stamp_review'
    | 'volunteer_summary'
    | 'volunteer_roster'
    | 'student_search'
    | 'create_activity'
    | 'add_session'
    | 'publish_activity'
    | 'add_member'
    | 'remove_member'
    | 'cancel_registration'
    | 'create_window'
    | 'update_window'
    | 'assign_volunteer'
    | 'remove_volunteer'
    | 'copilot_router';

export type PresidentCopilotActionType =
    | 'create_activity'
    | 'add_session'
    | 'publish_activity'
    | 'generate_invite'
    | 'revoke_invite'
    | 'add_member'
    | 'remove_member'
    | 'cancel_registration'
    | 'create_window'
    | 'activate_window'
    | 'deactivate_window'
    | 'extend_window'
    | 'delete_window'
    | 'assign_volunteer'
    | 'remove_volunteer';

export interface PresidentCopilotScope {
    userId: string;
    orgId: number;
    orgName: string;
    userName: string;
}

interface PresidentCopilotBaseItem {
    id: string;
    createdAt: string;
}

export interface PresidentCopilotMessage extends PresidentCopilotBaseItem {
    kind: 'message';
    role: PresidentCopilotMessageRole;
    text: string;
}

export interface PresidentCopilotToolEvent extends PresidentCopilotBaseItem {
    kind: 'tool';
    toolName: PresidentCopilotToolName;
    title: string;
    source: PresidentCopilotToolSource;
    status: PresidentCopilotToolStatus;
    inputSummary: string;
    outputSummary: string;
}

export interface PresidentCopilotPendingAction extends PresidentCopilotBaseItem {
    kind: 'action';
    actionType: PresidentCopilotActionType;
    title: string;
    summary: string;
    status: PresidentCopilotActionStatus;
    confirmLabel: string;
    previewLines: string[];
    payload: Record<string, unknown>;
}

export type PresidentCopilotTimelineItem =
    | PresidentCopilotMessage
    | PresidentCopilotToolEvent
    | PresidentCopilotPendingAction;

export interface PresidentCopilotSession {
    id: string;
    userId: string;
    orgId: number;
    orgName: string;
    title: string;
    createdAt: string;
    updatedAt: string;
    timeline: PresidentCopilotTimelineItem[];
}

export interface PresidentCopilotMockActivity extends ActivitySummary {
    sessions: ActivitySession[];
}

export interface PresidentCopilotWindowOverride extends AttendanceWindowSummary {
    deleted?: boolean;
}

export interface PresidentCopilotRegistrationCancellation {
    activityId: number;
    studentId: number;
    reason: string;
    cancelledAt: string;
}

export interface PresidentCopilotMockState {
    createdActivities: PresidentCopilotMockActivity[];
    activitySessionAdds: Record<string, ActivitySession[]>;
    activityStatusOverrides: Record<string, ActivityStatus>;
    inviteOverrides: Record<string, MemberInviteInfoResponse>;
    memberAdds: OrganizationMemberResponse[];
    removedMemberStudentIds: string[];
    registrationCancellations: PresidentCopilotRegistrationCancellation[];
    windowCreates: Record<string, PresidentCopilotWindowOverride[]>;
    windowOverrides: Record<string, Partial<PresidentCopilotWindowOverride>>;
    volunteerAdds: Record<string, VolunteerInfo[]>;
    volunteerRemovals: Record<string, number[]>;
    counters: {
        activityId: number;
        sessionId: number;
        roleId: number;
        windowId: number;
        inviteSeed: number;
        volunteerId: number;
    };
}

export interface PresidentCopilotPersistedState {
    sessionsByScope: Record<string, PresidentCopilotSession[]>;
    mockStateByScope: Record<string, PresidentCopilotMockState>;
}

export interface PresidentCopilotMemberDraft {
    studentId: number;
    universityId: string;
    name: string;
    email: string;
    department: string;
    year: number;
    role: Extract<OrgRole, 'MEMBER' | 'VICE_PRESIDENT'>;
}

export interface PresidentCopilotActivityDraftPayload {
    title: string;
    type: ActivityType;
    description: string | null;
    category: string | null;
    maxParticipants: number | null;
    hasWaitlist: boolean;
    waitlistMax: number | null;
    priorityDepartments: string[];
}

export interface PresidentCopilotSessionDraftPayload {
    activityId: number;
    activityTitle: string;
    sessionDate: string;
    startTime: string;
    endTime: string;
    location: string | null;
}

export interface PresidentCopilotWindowDraftPayload {
    sessionId: number;
    activityId: number;
    activityTitle: string;
    sessionNumber: number;
    mode: AttendanceMode;
    opensAt: string;
    closesAt: string;
    durationMinutes: number;
}

