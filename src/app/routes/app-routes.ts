export const APP_ROUTES = {
    INDEX: 'pages/index/index',
    AUTH_LOGIN: 'modules/auth/pages/login',
    AUTH_REGISTER: 'modules/auth/pages/register',
    AUTH_VERIFY_EMAIL: 'modules/auth/pages/verify-email',
    STUDENT_HOME: 'modules/student/pages/home',
    STUDENT_ACTIVITY_LIST: 'modules/student/pages/activity-list',
    STUDENT_PROGRESS_LIST: 'modules/student/pages/progress-list',
    STUDENT_PROGRESS_DETAIL: 'modules/student/pages/progress-detail',
} as const;

const PROTECTED_ROUTES = new Set<string>([
    APP_ROUTES.STUDENT_HOME,
    APP_ROUTES.STUDENT_ACTIVITY_LIST,
    APP_ROUTES.STUDENT_PROGRESS_LIST,
    APP_ROUTES.STUDENT_PROGRESS_DETAIL,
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
