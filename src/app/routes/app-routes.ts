export const APP_ROUTES = {
    INDEX: 'pages/index/index',
    AUTH_LOGIN: 'modules/auth/pages/login',
    AUTH_REGISTER: 'modules/auth/pages/register',
    AUTH_VERIFY_EMAIL: 'modules/auth/pages/verify-email',
    STUDENT_HOME: 'modules/student/pages/home',
} as const;

const PROTECTED_ROUTES = new Set<string>([APP_ROUTES.STUDENT_HOME]);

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
