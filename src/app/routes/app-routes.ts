export const APP_ROUTES = {
    INDEX: 'pages/index/index',
    AUTH_LOGIN: 'modules/auth/pages/login',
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
