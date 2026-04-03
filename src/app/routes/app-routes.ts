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
    STUDENT_TEAM_WORKSPACE: 'modules/student/pages/team-workspace',
    STUDENT_PROGRESS_LIST: 'modules/student/pages/progress-list',
    STUDENT_PROGRESS_DETAIL: 'modules/student/pages/progress-detail',
    STUDENT_ATTENDANCE: 'modules/student/pages/attendance-confirmation',
    STUDENT_ATTENDANCE_ENTRY: 'modules/student/pages/attendance-entry',
    STUDENT_ATTENDANCE_CONFIRMATION: 'modules/student/pages/attendance-confirmation',
    PRESIDENT_HOME: 'modules/president/pages/home',
    PRESIDENT_COPILOT: 'modules/president/pages/copilot',
    PRESIDENT_ACTIVITY_LIST: 'modules/president/pages/activity-list',
    PRESIDENT_ACTIVITY_BUILDER: 'modules/president/pages/activity-builder',
    PRESIDENT_MEMBERS: 'modules/president/pages/members',
    PRESIDENT_REGISTRATIONS: 'modules/president/pages/activity-registrations',
    PRESIDENT_INVITE: 'modules/president/pages/activity-invite',
    PRESIDENT_WINDOWS: 'modules/president/pages/session-windows',
    PRESIDENT_SESSION_ANALYTICS: 'modules/president/pages/session-analytics',
    PRESIDENT_WINDOW_DETAIL: 'modules/president/pages/window-detail',
    PRESIDENT_VOLUNTEERS: 'modules/president/pages/volunteer-management',
    PRESIDENT_STAMP_REVIEW: 'modules/president/pages/stamp-review',
    VOLUNTEER_HOME: 'modules/volunteer/pages/home',
    VOLUNTEER_SHIFT: 'modules/volunteer/pages/shift-live',
    VOLUNTEER_SUMMARY: 'modules/volunteer/pages/shift-summary',
    ADMIN_HOME: 'modules/admin/pages/home',
    ADMIN_ORGANIZATIONS: 'modules/admin/pages/organizations',
    ADMIN_ORGANIZATION_DETAIL: 'modules/admin/pages/organization-detail',
} as const;

const PROTECTED_ROUTES = new Set<string>([
    APP_ROUTES.STUDENT_HOME,
    APP_ROUTES.STUDENT_ACTIVITY_LIST,
    APP_ROUTES.STUDENT_ACTIVITY_DETAIL,
    APP_ROUTES.STUDENT_ACTIVITY_PARTICIPANTS,
    APP_ROUTES.STUDENT_TEAM_WORKSPACE,
    APP_ROUTES.STUDENT_PROGRESS_LIST,
    APP_ROUTES.STUDENT_PROGRESS_DETAIL,
    APP_ROUTES.STUDENT_ATTENDANCE,
    APP_ROUTES.STUDENT_ATTENDANCE_ENTRY,
    APP_ROUTES.STUDENT_ATTENDANCE_CONFIRMATION,
    APP_ROUTES.PRESIDENT_HOME,
    APP_ROUTES.PRESIDENT_COPILOT,
    APP_ROUTES.PRESIDENT_ACTIVITY_LIST,
    APP_ROUTES.PRESIDENT_ACTIVITY_BUILDER,
    APP_ROUTES.PRESIDENT_MEMBERS,
    APP_ROUTES.PRESIDENT_REGISTRATIONS,
    APP_ROUTES.PRESIDENT_INVITE,
    APP_ROUTES.PRESIDENT_WINDOWS,
    APP_ROUTES.PRESIDENT_SESSION_ANALYTICS,
    APP_ROUTES.PRESIDENT_WINDOW_DETAIL,
    APP_ROUTES.PRESIDENT_VOLUNTEERS,
    APP_ROUTES.PRESIDENT_STAMP_REVIEW,
    APP_ROUTES.VOLUNTEER_HOME,
    APP_ROUTES.VOLUNTEER_SHIFT,
    APP_ROUTES.VOLUNTEER_SUMMARY,
    APP_ROUTES.ADMIN_HOME,
    APP_ROUTES.ADMIN_ORGANIZATIONS,
    APP_ROUTES.ADMIN_ORGANIZATION_DETAIL,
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
