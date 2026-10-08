export const APP_ROUTES = {
    INDEX: 'pages/index/index',
    AUTH_LOGIN: 'modules/auth/pages/login',
    AUTH_REGISTER: 'modules/auth/pages/register',
    AUTH_VERIFY_EMAIL: 'modules/auth/pages/verify-email',
    AUTH_FORGOT_PASSWORD: 'modules/auth/pages/forgot-password',
    AUTH_RESET_PASSWORD: 'modules/auth/pages/reset-password',
    STUDENT_HOME: 'modules/student/pages/home',
    STUDENT_ACTIVITY_LIST: 'modules/student/pages/activity-list',
    STUDENT_ACTIVITY_DETAIL: 'modules/student/pages/activity-detail',
    STUDENT_ACTIVITY_PARTICIPANTS: 'modules/student/pages/activity-participants',
    STUDENT_ACTIVITY_RANKINGS: 'modules/student/pages/activity-rankings',
    STUDENT_PROGRESS_LIST: 'modules/student/pages/progress-list',
    STUDENT_PROGRESS_DETAIL: 'modules/student/pages/progress-detail',
    STUDENT_ATTENDANCE: 'modules/student/pages/attendance-confirmation',
    STUDENT_ATTENDANCE_ENTRY: 'modules/student/pages/attendance-entry',
    STUDENT_ATTENDANCE_CONFIRMATION: 'modules/student/pages/attendance-confirmation',
    STUDENT_ACTIVITY_REGISTRATIONS: 'modules/student/pages/activity-registrations',
    VOLUNTEER_SHIFT: 'modules/volunteer/pages/volunteer-shift',
} as const;

const PROTECTED_ROUTES = new Set<string>([
    APP_ROUTES.STUDENT_HOME,
    APP_ROUTES.STUDENT_ACTIVITY_LIST,
    APP_ROUTES.STUDENT_ACTIVITY_DETAIL,
    APP_ROUTES.STUDENT_ACTIVITY_PARTICIPANTS,
    APP_ROUTES.STUDENT_ACTIVITY_RANKINGS,
    APP_ROUTES.STUDENT_PROGRESS_LIST,
    APP_ROUTES.STUDENT_PROGRESS_DETAIL,
    APP_ROUTES.STUDENT_ATTENDANCE,
    APP_ROUTES.STUDENT_ATTENDANCE_ENTRY,
    APP_ROUTES.STUDENT_ATTENDANCE_CONFIRMATION,
    APP_ROUTES.STUDENT_ACTIVITY_REGISTRATIONS,
    APP_ROUTES.VOLUNTEER_SHIFT,
]);

export function normalizeRoutePath(urlOrPath: string): string {
    const withoutQuery = urlOrPath.split('?')[0] ?? '';
    return withoutQuery.replace(/^\//, '');
}

export function isProtectedRoute(urlOrPath: string): boolean {
    const normalized = normalizeRoutePath(urlOrPath);
    return PROTECTED_ROUTES.has(normalized);
}

export function toPageUrl(path: string): string {
    return path.startsWith('/') ? path : `/${path}`;
}

export function isValidInternalRoute(urlOrPath: string): boolean {
    return urlOrPath.startsWith('/') && !urlOrPath.startsWith('//') && !urlOrPath.includes('://');
}
