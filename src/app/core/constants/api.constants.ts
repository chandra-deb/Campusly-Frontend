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
    PARTICIPANTS: (activityId: number | string) => `/activities/${activityId}/participants`,
    ATTENDANCE_PROGRESS: (activityId: number | string) =>
        `/activities/${activityId}/progress`,
    ATTENDANCE_CHECK: (token: string) => `/attendance/check?token=${encodeURIComponent(token)}`,
    ATTENDANCE_MARK: '/attendance/mark',
} as const;
