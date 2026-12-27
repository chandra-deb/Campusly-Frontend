export const APP_ROUTES = {
    INDEX: 'pages/index/index',
    AUTH_LOGIN: 'modules/auth/pages/login',
    AUTH_REGISTER: 'modules/auth/pages/register',
    AUTH_VERIFY_EMAIL: 'modules/auth/pages/verify-email',
    AUTH_FORGOT_PASSWORD: 'modules/auth/pages/forgot-password',
    AUTH_RESET_PASSWORD: 'modules/auth/pages/reset-password',
    STUDENT_ME: 'modules/student/pages/me',
    STUDENT_HOME: 'modules/student/pages/home',
    STUDENT_ACTIVITY_BROWSE: 'modules/student/pages/activity-browse',
    STUDENT_ACTIVITY_DETAIL: 'modules/student/pages/activity-detail',
    STUDENT_ACTIVITY_PARTICIPANTS: 'modules/student/pages/activity-participants',
    STUDENT_ACTIVITY_RANKINGS: 'modules/student/pages/activity-rankings',
    ACTIVITY_REGISTRATIONS: 'modules/shared/pages/activity-registrations',
    STUDENT_PROGRESS_LIST: 'modules/student/pages/progress-list',
    STUDENT_PROGRESS_DETAIL: 'modules/student/pages/progress-detail',
    STUDENT_ATTENDANCE: 'modules/student/pages/attendance-confirmation',
    STUDENT_ATTENDANCE_ENTRY: 'modules/student/pages/attendance-entry',
    STUDENT_ATTENDANCE_CONFIRMATION: 'modules/student/pages/attendance-confirmation',
    STUDENT_ATTENDANCE_SCAN: 'modules/student/pages/attendance-scan',
    STUDENT_SPECIAL_CHECK_QR: 'modules/student/pages/special-check-qr',
    VOLUNTEER_SHIFT: 'modules/volunteer/pages/volunteer-shift',
    VOLUNTEER_SPECIAL_CHECK_SCAN: 'modules/volunteer/pages/special-check-scan',
    VOLUNTEER_SPECIAL_CHECK_START: 'modules/volunteer/pages/special-check-start',
    PRESIDENT_ACTIVITY_LIST: 'modules/president/pages/president-activity-list',
    PRESIDENT_ACTIVITY_DETAIL: 'modules/president/pages/president-activity-detail',
    PRESIDENT_CREATE_ACTIVITY: 'modules/president/pages/create-activity',
    PRESIDENT_SESSION_DETAIL: 'modules/president/pages/president-session-detail',
    PRESIDENT_ROSTER: 'modules/president/pages/president-roster',
    PRESIDENT_STUDENT_LOOKUP: 'modules/president/pages/president-student-lookup',
    PRESIDENT_SESSION_STATS: 'modules/president/pages/president-session-stats',
    PRESIDENT_REGISTRATIONS: 'modules/president/pages/president-registrations',
    PRESIDENT_BLOCKS: 'modules/president/pages/president-blocks',
    PRESIDENT_BLOCK_CREATE: 'modules/president/pages/president-block-create',
    PRESIDENT_SPECIAL_CHECKS: 'modules/president/pages/president-special-checks',
    PRESIDENT_ORG_TEAM: 'modules/president/pages/org-team',
    WRITING_FEED: 'modules/writing/pages/feed',
    WRITING_POST_DETAIL: 'modules/writing/pages/post-detail',
    WRITING_PROFILE: 'modules/writing/pages/profile',
    WRITING_COLLECTION_DETAIL: 'modules/writing/pages/collection-detail',
    MY_WRITING: 'modules/writing/pages/my-writing',
    MY_WRITING_COLLECTIONS: 'modules/writing/pages/my-collections',
    WRITING_COLLECTION_EDITOR: 'modules/writing/pages/collection-editor',
    ACTIVITY_REFLECTIONS: 'modules/writing/pages/activity-reflections',
    CHAT_INBOX: 'modules/chat/pages/inbox',
    CHAT_ROOM: 'modules/chat/pages/room',
    CHAT_GROUP_INFO: 'modules/chat/pages/group-info',
    CHAT_CREATE_GROUP: 'modules/chat/pages/create-group',
    CHAT_JOIN: 'modules/chat/pages/join',
    CHAT_SCHEDULED: 'modules/chat/pages/scheduled',
} as const;

const PROTECTED_ROUTES = new Set<string>([
    APP_ROUTES.STUDENT_ME,
    APP_ROUTES.STUDENT_HOME,
    APP_ROUTES.STUDENT_ACTIVITY_BROWSE,
    APP_ROUTES.STUDENT_ACTIVITY_DETAIL,
    APP_ROUTES.STUDENT_ACTIVITY_PARTICIPANTS,
    APP_ROUTES.STUDENT_ACTIVITY_RANKINGS,
    APP_ROUTES.ACTIVITY_REGISTRATIONS,
    APP_ROUTES.STUDENT_PROGRESS_LIST,
    APP_ROUTES.STUDENT_PROGRESS_DETAIL,
    APP_ROUTES.STUDENT_ATTENDANCE,
    APP_ROUTES.STUDENT_ATTENDANCE_ENTRY,
    APP_ROUTES.STUDENT_ATTENDANCE_CONFIRMATION,
    APP_ROUTES.STUDENT_ATTENDANCE_SCAN,
    APP_ROUTES.STUDENT_SPECIAL_CHECK_QR,
    APP_ROUTES.VOLUNTEER_SHIFT,
    APP_ROUTES.VOLUNTEER_SPECIAL_CHECK_SCAN,
    APP_ROUTES.VOLUNTEER_SPECIAL_CHECK_START,
    APP_ROUTES.PRESIDENT_ACTIVITY_LIST,
    APP_ROUTES.PRESIDENT_ACTIVITY_DETAIL,
    APP_ROUTES.PRESIDENT_CREATE_ACTIVITY,
    APP_ROUTES.PRESIDENT_SESSION_DETAIL,
    APP_ROUTES.PRESIDENT_ROSTER,
    APP_ROUTES.PRESIDENT_STUDENT_LOOKUP,
    APP_ROUTES.PRESIDENT_SESSION_STATS,
    APP_ROUTES.PRESIDENT_REGISTRATIONS,
    APP_ROUTES.PRESIDENT_BLOCKS,
    APP_ROUTES.PRESIDENT_BLOCK_CREATE,
    APP_ROUTES.PRESIDENT_SPECIAL_CHECKS,
    APP_ROUTES.PRESIDENT_ORG_TEAM,
    APP_ROUTES.WRITING_FEED,
    APP_ROUTES.WRITING_POST_DETAIL,
    APP_ROUTES.WRITING_PROFILE,
    APP_ROUTES.WRITING_COLLECTION_DETAIL,
    APP_ROUTES.MY_WRITING,
    APP_ROUTES.MY_WRITING_COLLECTIONS,
    APP_ROUTES.WRITING_COLLECTION_EDITOR,
    APP_ROUTES.ACTIVITY_REFLECTIONS,
    APP_ROUTES.CHAT_INBOX,
    APP_ROUTES.CHAT_ROOM,
    APP_ROUTES.CHAT_GROUP_INFO,
    APP_ROUTES.CHAT_CREATE_GROUP,
    APP_ROUTES.CHAT_JOIN,
    APP_ROUTES.CHAT_SCHEDULED,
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
