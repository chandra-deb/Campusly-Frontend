const configuredBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

function resolveDefaultBaseUrl(): string {
    let fallback = 'http://localhost:8000/api';
    // #ifdef MP-WEIXIN
    fallback = '';
    // #endif
    return fallback;
}

function isHttpsUrl(value: string): boolean {
    return /^https:\/\//i.test(value);
}

function isLoopbackUrl(value: string): boolean {
    return /^https?:\/\/(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0)(?::\d+)?(?:\/|$)/i.test(value);
}

const resolvedBaseUrl = configuredBaseUrl || resolveDefaultBaseUrl();

export const API_CONFIG = {
    BASE_URL: resolvedBaseUrl,
    REQUEST_TIMEOUT_MS: 30000,
    REFRESH_ENDPOINT: '/auth/refresh',
} as const;

export function getRequestUrlConfigError(url: string): string | null {
    // #ifdef MP-WEIXIN
    if (!url) {
        return 'Set VITE_API_BASE_URL to your public HTTPS API before running the WeChat Mini Program.';
    }

    if (!isHttpsUrl(url)) {
        return 'WeChat Mini Programs require HTTPS API requests. Set VITE_API_BASE_URL to an HTTPS domain.';
    }

    if (isLoopbackUrl(url)) {
        return 'WeChat Mini Programs cannot reach localhost or 127.0.0.1. Use a public HTTPS API domain and whitelist it in WeChat.';
    }
    // #endif

    return null;
}

export const AUTH_ENDPOINTS = {
    LOGIN: '/auth/login',
    ME: '/auth/me',
    REFRESH: '/auth/refresh',
    REGISTER_STUDENT: '/auth/register',
    REGISTER_ADMIN: '/auth/register/admin',
    VERIFY_EMAIL: '/auth/verify-email',
    RESEND_VERIFICATION: '/auth/resend-verification',
    FORGOT_PASSWORD: '/auth/forgot-password',
    RESET_PASSWORD: '/auth/reset-password',
} as const;

export const ACTIVITY_ENDPOINTS = {
    LIST: '/activities',
    ORGANIZATION_INFO: (orgId: number | string) => `/activities/organizations/${orgId}`,
    PARTICIPATION_HISTORY: '/me/participation-history',
    MY_REGISTRATIONS: '/me/registrations',
    MY_VOLUNTEER_WINDOW: '/me/volunteer-window',
    DETAIL: (activityId: number | string) => `/activities/${activityId}`,
    DETAIL_FOR_STUDENT: (activityId: number | string) =>
        `/activities/${activityId}/for-student`,
    CREATE: '/activities',
    PUBLISH: (activityId: number | string) => `/activities/${activityId}/publish`,
    SESSIONS: (activityId: number | string) => `/activities/${activityId}/sessions`,
    SESSION: (activityId: number | string, sessionId: number | string) =>
        `/activities/${activityId}/sessions/${sessionId}`,
    STAMP_RULES: (activityId: number | string) => `/activities/${activityId}/stamp-rules`,
    REGISTER: (activityId: number | string) => `/activities/${activityId}/register`,
    WITHDRAW: (activityId: number | string) => `/activities/${activityId}/withdraw`,
    WAITLIST_LEAVE: (activityId: number | string) => `/activities/${activityId}/waitlist/leave`,
    PENDING_ANSWERS: (activityId: number | string) =>
        `/activities/${activityId}/registrations/me/pending-answers`,
    TRACKS: (activityId: number | string) => `/activities/${activityId}/tracks`,
    TRACK: (activityId: number | string, trackId: number | string) =>
        `/activities/${activityId}/tracks/${trackId}`,
    REGISTRATIONS: (activityId: number | string) => `/activities/${activityId}/registrations`,
    REGISTRATIONS_PENDING: (activityId: number | string) =>
        `/activities/${activityId}/registrations/pending`,
    APPROVE_PENDING_REGISTRATION: (activityId: number | string, registrationId: number | string) =>
        `/activities/${activityId}/registrations/${registrationId}/approve`,
    REJECT_PENDING_REGISTRATION: (activityId: number | string, registrationId: number | string) =>
        `/activities/${activityId}/registrations/${registrationId}/reject`,
    CANCEL_REGISTRATION: (activityId: number | string, studentId: number | string) =>
        `/activities/${activityId}/registrations/${studentId}/cancel`,
    PARTICIPANTS: (activityId: number | string) => `/activities/${activityId}/participants`,
    ATTENDANCE_PROGRESS: (activityId: number | string) =>
        `/activities/${activityId}/progress`,
    STAMP_ELIGIBILITY: (activityId: number | string) =>
        `/activities/${activityId}/stamp-eligibility`,
    MEMBER_INVITE: (activityId: number | string) => `/activities/${activityId}/member-invite`,
    TEAMS: (activityId: number | string) => `/activities/${activityId}/teams`,
    TEAM_JOIN: (activityId: number | string) => `/activities/${activityId}/teams/join`,
    TEAM: (activityId: number | string, teamId: number | string) =>
        `/activities/${activityId}/teams/${teamId}`,
    TEAM_ME: (activityId: number | string, teamId: number | string) =>
        `/activities/${activityId}/teams/${teamId}/me`,
    TEAM_LEADER_ANSWERS: (activityId: number | string, teamId: number | string) =>
        `/activities/${activityId}/teams/${teamId}/leader-answers`,
    TEAM_MEMBER_ANSWERS: (activityId: number | string, teamId: number | string) =>
        `/activities/${activityId}/teams/${teamId}/members/me/answers`,
    TEAM_SUBMIT: (activityId: number | string, teamId: number | string) =>
        `/activities/${activityId}/teams/${teamId}/submit`,
    TEAMS_PENDING: (activityId: number | string) => `/activities/${activityId}/teams/pending`,
    APPROVE_TEAM: (activityId: number | string, teamId: number | string) =>
        `/activities/${activityId}/teams/${teamId}/approve`,
    REJECT_TEAM: (activityId: number | string, teamId: number | string) =>
        `/activities/${activityId}/teams/${teamId}/reject`,
    VOLUNTEER_SUMMARY: (activityId: number | string) =>
        `/activities/${activityId}/volunteers/summary`,
    ATTENDANCE_CHECK: (token: string) => `/attendance/check?token=${encodeURIComponent(token)}`,
    ATTENDANCE_MARK: '/attendance/mark',
} as const;

export const ATTENDANCE_ENDPOINTS = {
    SESSION_WINDOWS: (sessionId: number | string) => `/attendance/sessions/${sessionId}/windows`,
    WINDOW: (windowId: number | string) => `/attendance/windows/${windowId}`,
    WINDOW_ACTIVATE: (windowId: number | string) => `/attendance/windows/${windowId}/activate`,
    WINDOW_DEACTIVATE: (windowId: number | string) =>
        `/attendance/windows/${windowId}/deactivate`,
    WINDOW_EXTEND: (windowId: number | string) => `/attendance/windows/${windowId}/extend`,
    WINDOW_STATS: (activityId: number | string, windowId: number | string) =>
        `/attendance/activities/${activityId}/windows/${windowId}/stats`,
    SESSION_STATS: (activityId: number | string, sessionId: number | string) =>
        `/attendance/activities/${activityId}/sessions/${sessionId}/stats`,
} as const;

export const VOLUNTEER_ENDPOINTS = {
    SESSION_VOLUNTEERS: (sessionId: number | string) => `/sessions/${sessionId}/volunteers`,
    SESSION_VOLUNTEER: (sessionId: number | string, studentId: number | string) =>
        `/sessions/${sessionId}/volunteers/${studentId}`,
    SESSION_VOLUNTEER_STATS: (sessionId: number | string) =>
        `/sessions/${sessionId}/volunteers/stats`,
    START_SHIFT: (sessionId: number | string) => `/sessions/${sessionId}/volunteer/start`,
    END_SHIFT: (sessionId: number | string) => `/sessions/${sessionId}/volunteer/end`,
    SHIFT_STATUS: (sessionId: number | string) => `/sessions/${sessionId}/volunteer/status`,
    SHIFT_SCANS: (sessionId: number | string) => `/sessions/${sessionId}/volunteer/scans`,
    TIME_CHECK: (sessionId: number | string) => `/sessions/${sessionId}/volunteer/time-check`,
    STUDENT_SEARCH: '/students/search',
} as const;

export const PRESIDENT_ENDPOINTS = {
    ORGANIZATION_MEMBERS: (orgId: number | string) => `/president/organizations/${orgId}/members`,
    ORGANIZATION_MEMBER: (orgId: number | string, studentId: number | string) =>
        `/president/organizations/${orgId}/members/${studentId}`,
} as const;

export const ADMIN_ENDPOINTS = {
    STATS_OVERVIEW: '/admin/stats/overview',
    ORGANIZATIONS: '/admin/organizations',
    ORGANIZATION_DETAIL: (orgId: number | string) => `/admin/organizations/${orgId}`,
    ORGANIZATION_PRESIDENT: (orgId: number | string) => `/admin/organizations/${orgId}/president`,
} as const;
