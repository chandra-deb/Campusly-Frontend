// Endpoints already start with '/', so strip any trailing slash to avoid
// producing URLs like /api//auth/login.
const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim().replace(/\/+$/, '');
const configuredPublicWebBaseUrl = (
    (import.meta.env.VITE_PUBLIC_WEB_BASE_URL as string | undefined) ??
    (import.meta.env.VITE_ATTENDANCE_PUBLIC_BASE_URL as string | undefined)
)?.trim().replace(/\/+$/, '');

// Any build that does not inject VITE_API_BASE_URL (notably the DCloud cloud
// packaging used for the Android APK) must talk to the public backend, never
// to localhost. Local development keeps using localhost via .env.development.
export const API_CONFIG = {
    BASE_URL: configuredBaseUrl || 'https://api.nuistcams.icu/api',
    PUBLIC_WEB_BASE_URL: configuredPublicWebBaseUrl || 'https://ncams.tech',
    REQUEST_TIMEOUT_MS: 30000,
    REFRESH_ENDPOINT: '/auth/refresh',
} as const;

export const AUTH_ENDPOINTS = {
    LOGIN: '/auth/login',
    ME: '/auth/me',
    UPDATE_ME: '/auth/me',
    REFRESH: '/auth/refresh',
    REGISTER_STUDENT: '/auth/register',
    VERIFY_EMAIL: '/auth/verify-email',
    RESEND_VERIFICATION: '/auth/resend-verification',
    FORGOT_PASSWORD: '/auth/forgot-password',
    RESET_PASSWORD: '/auth/reset-password',
} as const;

export const ACTIVITY_ENDPOINTS = {
    LIST: '/activities',
    LIST_FOR_STUDENT: '/activities/for-student',
    PARTICIPATION_HISTORY: '/me/participation-history',
    MY_REGISTRATIONS: '/me/registrations',
    DETAIL: (activityId: number | string) => `/activities/${activityId}`,
    DETAIL_FOR_STUDENT: (activityId: number | string) =>
        `/activities/${activityId}/for-student`,
    REGISTER: (activityId: number | string) => `/activities/${activityId}/register`,
    WITHDRAW: (activityId: number | string) => `/activities/${activityId}/withdraw`,
    WAITLIST_LEAVE: (activityId: number | string) => `/activities/${activityId}/waitlist/leave`,
    REGISTER_APPLICATION: (activityId: number | string) =>
        `/activities/${activityId}/register-application`,
    REGISTRATION_QUESTIONNAIRE: (activityId: number | string) =>
        `/activities/${activityId}/registration/questionnaire`,
    PARTICIPANTS: (activityId: number | string) => `/activities/${activityId}/participants`,
    ATTENDANCE_PROGRESS: (activityId: number | string) =>
        `/activities/${activityId}/progress`,
    ATTENDANCE_CHECK: (token: string) => `/attendance/check?token=${encodeURIComponent(token)}`,
    ATTENDANCE_MARK: '/attendance/mark',
    LEADERBOARD: (activityId: number | string) => `/competitions/activities/${activityId}/results`,
    MY_COMPETITION_RESULT: (activityId: number | string) => `/activities/${activityId}/my-competition-result`,
    REGISTRATIONS: (activityId: number | string) => `/activities/${activityId}/registrations`,
    REVIEW_REGISTRATION: (activityId: number | string, registrationId: number | string) =>
        `/activities/${activityId}/registrations/${registrationId}/review`,
    ROLES: (activityId: number | string) => `/activities/${activityId}/roles`,
    ROLE_LINK: (hostActivityId: number | string) => `/activities/${hostActivityId}/roles/link`,
    ROLE_UNLINK: (hostActivityId: number | string, childActivityId: number | string) =>
        `/activities/${hostActivityId}/roles/${childActivityId}/link`,
    SESSION_ROLES: (hostActivityId: number | string, sessionId: number | string) =>
        `/activities/${hostActivityId}/sessions/${sessionId}/roles`,
} as const;

export const COMPETITION_PROFILE_ENDPOINTS = {
    LIST: '/me/competition-profiles',
    ADD: '/me/competition-profiles',
} as const;

export const VOLUNTEER_ENDPOINTS = {
    START_SHIFT: (sessionId: number | string) => `/sessions/${sessionId}/volunteer/start`,
    END_SHIFT: (sessionId: number | string) => `/sessions/${sessionId}/volunteer/end`,
    SCANS: (sessionId: number | string) => `/sessions/${sessionId}/volunteer/scans`,
    MY_WINDOW: '/me/volunteer-window',
    MY_CURRENT_ASSIGNMENT: '/me/volunteer/current',
    SESSION_VOLUNTEERS: (sessionId: number | string) => `/sessions/${sessionId}/volunteers`,
    SESSION_VOLUNTEER: (sessionId: number | string, studentId: number | string) => `/sessions/${sessionId}/volunteers/${studentId}`,
    REGISTERED_STUDENTS: (sessionId: number | string, query: string, limit = 20) =>
        `/sessions/${sessionId}/volunteer/registered-students?q=${encodeURIComponent(query)}&limit=${limit}`,
    MARK_MANUAL: (sessionId: number | string, windowId: number | string) =>
        `/sessions/${sessionId}/volunteer/windows/${windowId}/mark-manual`,
} as const;

export const MESSAGING_ENDPOINTS = {
    TOKEN: '/messaging/token',
    DMS: '/messaging/dms',
    GROUPS: '/messaging/groups',
    GROUPS_RESOLVE: '/messaging/groups/resolve',
    GROUP: (cid: string) => `/messaging/groups/${cid}`,
    GROUP_ROLE: (cid: string) => `/messaging/groups/${cid}/members/role`,
    GROUP_INVITES: (cid: string) => `/messaging/groups/${cid}/invites`,
    GROUP_INVITES_REVOKE: (cid: string) => `/messaging/groups/${cid}/invites/revoke`,
    GROUP_ASSISTANT_SETTINGS: (cid: string) =>
        `/messaging/groups/${cid}/assistant/settings`,
    GROUP_ASSISTANT_KNOWLEDGE: (cid: string) =>
        `/messaging/groups/${cid}/assistant/knowledge`,
    GROUP_ASSISTANT_KNOWLEDGE_ITEM: (cid: string, itemId: number | string) =>
        `/messaging/groups/${cid}/assistant/knowledge/${itemId}`,
    GROUP_ASSISTANT_ESCALATIONS: (cid: string) =>
        `/messaging/groups/${cid}/assistant/escalations`,
    GROUP_ASSISTANT_ESCALATION_DISMISS: (cid: string, escalationId: number | string) =>
        `/messaging/groups/${cid}/assistant/escalations/${escalationId}/dismiss`,
    GROUP_ASSISTANT_CONFLICT_RESOLVE: (cid: string, conflictId: number | string) =>
        `/messaging/groups/${cid}/assistant/conflicts/${conflictId}/resolve`,
    ASSISTANT_ELIGIBLE_ACTIVITIES: '/messaging/assistant/eligible-activities',
    ASSISTANT_LED_GROUPS: '/messaging/assistant/led-groups',
    ASSISTANT_DRAFT_REPLY: '/messaging/assistant/draft-reply',
    PERSONAL_DM: '/messaging/assistant/personal-dm',
    PROPOSAL_DETAIL: (id: string) => `/messaging/assistant/proposals/${id}`,
    PROPOSAL_DECISIONS: (id: string) =>
        `/messaging/assistant/proposals/${id}/decisions`,
    PROPOSAL_DRAFT: (id: string) => `/messaging/assistant/proposals/${id}/draft`,
    ASSISTANT_ACTION_SCHEMA: '/messaging/assistant/action-schema',
    // Slice 1 — Core Scheduled Actions (`GET`/`PATCH` share SCHEDULED_ACTION_DETAIL)
    SCHEDULED_ACTIONS: '/messaging/assistant/scheduled-actions',
    SCHEDULED_ACTION_DETAIL: (id: string) =>
        `/messaging/assistant/scheduled-actions/${id}`,
    SCHEDULED_ACTION_RESUME: (id: string) =>
        `/messaging/assistant/scheduled-actions/${id}/resume`,
    SCHEDULED_ACTION_CANCEL: (id: string) =>
        `/messaging/assistant/scheduled-actions/${id}/cancel`,
    SCHEDULED_ACTION_RUN_NOW: (id: string) =>
        `/messaging/assistant/scheduled-actions/${id}/run-now`,
    GROUP_ASSISTANT_ENABLE: (cid: string) =>
        `/messaging/groups/${encodeURIComponent(cid)}/assistant/enable`,
    GROUP_ACTIVITIES: (cid: string) =>
        `/messaging/groups/${encodeURIComponent(cid)}/activities`,
    GROUP_ACTIVITY_ITEM: (cid: string, aid: number) =>
        `/messaging/groups/${encodeURIComponent(cid)}/activities/${aid}`,
    GROUP_VIEWER_STATUSES: (cid: string) =>
        `/messaging/groups/${encodeURIComponent(cid)}/viewer-statuses`,
    ACTIVITY_GROUPS: (aid: number) => `/messaging/activities/${aid}/groups`,
    INVITE_PREVIEW: (code: string) => `/messaging/invites/${encodeURIComponent(code)}`,
    INVITE_REDEEM: (code: string) => `/messaging/invites/${encodeURIComponent(code)}/redeem`,
    PRINCIPALS_RESOLVE: '/messaging/principals/resolve',
    PRINCIPALS_SEARCH: '/messaging/principals/search',
} as const;

export const BLOCK_ENDPOINTS = {
    LIST: (orgId: number | string) => `/organizations/${orgId}/blocks`,
    CREATE: (orgId: number | string) => `/organizations/${orgId}/blocks`,
    CANDIDATES: (orgId: number | string, sourceActivityIds: number[]) =>
        `/organizations/${orgId}/blocks/candidates?source_activity_ids=${sourceActivityIds.join(',')}`,
    UNBLOCK_BATCH: (orgId: number | string, batchId: number | string) =>
        `/organizations/${orgId}/block-batches/${batchId}/unblock`,
    UNBLOCK_STUDENTS: (orgId: number | string) => `/organizations/${orgId}/blocks/unblock`,
} as const;

export const PRESIDENT_ENDPOINTS = {
    CREATE_ACTIVITY: '/activities',
    DETAIL: (activityId: number | string) => `/activities/${activityId}`,
    PUBLISH: (activityId: number | string) => `/activities/${activityId}/publish`,
    SESSIONS: (activityId: number | string) => `/activities/${activityId}/sessions`,
    SESSION: (activityId: number | string, sessionId: number | string) =>
        `/activities/${activityId}/sessions/${sessionId}`,
    CANCEL_REGISTRATION: (activityId: number | string, studentId: number | string) =>
        `/activities/${activityId}/registrations/${studentId}/cancel`,
    ROSTER_SUMMARY: (activityId: number | string) => `/activities/${activityId}/attendance-roster/summary`,
    ROSTER: (activityId: number | string) => `/activities/${activityId}/attendance-roster`,
    STUDENT_ATTENDANCE_PROGRESS: (activityId: number | string, studentId: number | string) =>
        `/activities/${activityId}/students/${studentId}/progress`,
    SESSION_STATS: (activityId: number | string, sessionId: number | string) =>
        `/attendance/activities/${activityId}/sessions/${sessionId}/stats`,
    WINDOW_STATS: (activityId: number | string, windowId: number | string) =>
        `/attendance/activities/${activityId}/windows/${windowId}/stats`,
    SESSION_WINDOWS: (sessionId: number | string) => `/attendance/sessions/${sessionId}/windows`,
    WINDOW: (windowId: number | string) => `/attendance/windows/${windowId}`,
    WINDOW_ACTIVATE: (windowId: number | string) => `/attendance/windows/${windowId}/activate`,
    WINDOW_DEACTIVATE: (windowId: number | string) => `/attendance/windows/${windowId}/deactivate`,
    WINDOW_EXTEND: (windowId: number | string) => `/attendance/windows/${windowId}/extend`,
    STUDENT_SEARCH: (query: string, limit = 20) =>
        `/students/search?q=${encodeURIComponent(query)}&limit=${limit}`,
    STUDENT_ACTIVITIES: (orgId: number | string, studentId: number | string) =>
        `/organizations/${orgId}/students/${studentId}/activities`,
    ACTING_PRESIDENT: (orgId: number | string) =>
        `/organizations/${orgId}/acting-president`,
    ACTING_PRESIDENT_MEMBER: (orgId: number | string, studentId: number | string) =>
        `/organizations/${orgId}/acting-president/${studentId}`,
} as const;

export const ORG_TEAM_ENDPOINTS = {
    POWER_CATALOG: '/organizations/power-catalog',
    MEMBERS: (orgId: number | string) => `/organizations/${orgId}/members`,
    MEMBER: (orgId: number | string, studentId: number | string) =>
        `/organizations/${orgId}/members/${studentId}`,
    MEMBER_POWERS: (orgId: number | string, studentId: number | string) =>
        `/organizations/${orgId}/members/${studentId}/powers`,
    POWER_AUDIT: (orgId: number | string, limit = 50) =>
        `/organizations/${orgId}/power-audit?limit=${limit}`,
} as const;

export const TEAM_ENDPOINTS = {
    TEAM_CANDIDATES: (activityId: number | string, query: string, limit = 20) =>
        `/activities/${activityId}/team-candidates?q=${encodeURIComponent(query)}&limit=${limit}`,
    TEAMS: (activityId: number | string) => `/activities/${activityId}/teams`,
    MY_TEAM: (activityId: number | string) => `/activities/${activityId}/teams/me`,
    TEAM_DETAIL: (activityId: number | string, teamId: number | string) =>
        `/activities/${activityId}/teams/${teamId}`,
    TEAM_MEMBERS: (activityId: number | string, teamId: number | string) =>
        `/activities/${activityId}/teams/${teamId}/members`,
    TEAM_LEAVE: (activityId: number | string, teamId: number | string) =>
        `/activities/${activityId}/teams/${teamId}/leave`,
    TEAM_MEMBER_REMOVE: (activityId: number | string, teamId: number | string, studentId: number | string) =>
        `/activities/${activityId}/teams/${teamId}/members/${studentId}/remove`,
    TEAM_WITHDRAW: (activityId: number | string, teamId: number | string) =>
        `/activities/${activityId}/teams/${teamId}/withdraw`,
    TEAM_ADMIN_ACTIONS: (activityId: number | string, teamId: number | string) =>
        `/activities/${activityId}/teams/${teamId}/admin-actions`,
    TEAM_EVENTS: (activityId: number | string, teamId: number | string, cursor?: number, limit = 20) =>
        `/activities/${activityId}/teams/${teamId}/events?${cursor ? `cursor=${encodeURIComponent(cursor)}&` : ''}limit=${encodeURIComponent(limit)}`,
    CANCEL_ACTIVITY: (activityId: number | string) => `/activities/${activityId}/cancel`,
    CORRECT_TEAM_SCHEDULE: (activityId: number | string) => `/activities/${activityId}/correct-team-schedule`,
    ACTIVITY_TEAM_EVENTS: (activityId: number | string, cursor?: number, limit = 20) =>
        `/activities/${activityId}/team-events?${cursor ? `cursor=${encodeURIComponent(cursor)}&` : ''}limit=${encodeURIComponent(limit)}`,
    REGISTRATION_SETTINGS: (activityId: number | string) =>
        `/activities/${activityId}/registration-settings`,
} as const;

export const SPECIAL_CHECK_ENDPOINTS = {
    WINDOW_OPEN: (activityId: number | string) => `/activities/${activityId}/special-checks/window/open`,
    WINDOW_CLOSE: (activityId: number | string) => `/activities/${activityId}/special-checks/window/close`,
    WINDOW: (activityId: number | string) => `/activities/${activityId}/special-checks/window`,
    LIST: (activityId: number | string) => `/activities/${activityId}/special-checks`,
    MY_QR: (activityId: number | string) => `/activities/${activityId}/special-checks/my-qr`,
    MY_HISTORY: '/me/special-checks',
    VOLUNTEER_STATUS: (activityId: number | string) => `/activities/${activityId}/special-checks/volunteer/status`,
    SCAN: (activityId: number | string) => `/activities/${activityId}/special-checks/scan`,
    PREVIEW: (activityId: number | string) => `/activities/${activityId}/special-checks/preview`,
    MARK_MANUAL: (activityId: number | string) => `/activities/${activityId}/special-checks/mark-manual`,
    BULK_MARK: (activityId: number | string) => `/activities/${activityId}/special-checks/bulk-mark`,
    REGISTERED_STUDENTS: (activityId: number | string, query: string, limit = 20) =>
        `/activities/${activityId}/special-checks/volunteer/registered-students?q=${encodeURIComponent(query)}&limit=${limit}`,
} as const;
