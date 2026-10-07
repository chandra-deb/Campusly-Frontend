const configuredBaseUrl = import.meta.env.VITE_API_BASE_URL?.trim();

export const API_CONFIG = {
    BASE_URL: configuredBaseUrl || 'http://localhost:8000/api',
    REQUEST_TIMEOUT_MS: 30000,
    REFRESH_ENDPOINT: '/auth/refresh',
} as const;

export const AUTH_ENDPOINTS = {
    LOGIN: '/auth/login',
    ME: '/auth/me',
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
} as const;
