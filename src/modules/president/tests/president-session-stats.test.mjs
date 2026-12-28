import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pageHarness, flush } from '../../volunteer/tests/special-check-harness.mjs';

const orgRole = {
    org_id: 7,
    org_name: 'CS Club',
    role: 'PRESIDENT',
    is_active: true,
    is_acting: false,
    can_manage_members: true,
    powers: ['activity.create', 'activity.edit', 'activity.publish', 'activity.read_internal', 'attendance.manage', 'attendance.read_stats', 'registration.read', 'registration.review', 'volunteer.manage'],
};

function statsHarness({ sessionStats: sessionStatsOverride, windowStats: windowStatsOverride } = {}) {
    const sessionStatsWithRoles = {
        session_id: 501,
        session_number: 1,
        session_date: '2099-12-30',
        start_time: '2099-12-30T14:00:00Z',
        end_time: '2099-12-30T16:00:00Z',
        location: 'Hall A',
        activity_id: 1,
        activity_name: 'Annual Hackathon 2099',
        total_registered: 44,
        total_windows: 1,
        completion_stats: { completed_all: 20, completed_partial: 4, completed_none: 20 },
        windows: [
            { window_id: 700, window_number: 1, opens_at: '2099-12-30T14:00:00Z', closes_at: '2099-12-30T14:30:00Z', is_active: false, is_expired: true, total_scanned: 26, scan_percentage: 59 },
        ],
        role_breakdown: [
            { activity_id: 1, role_label: 'Participant', total_registered: 30, total_attended: 20 },
            { activity_id: 2, role_label: 'Audience', total_registered: 14, total_attended: 0 },
        ],
    };
    const windowStats = {
        window_id: 700,
        window_number: 1,
        opens_at: '2099-12-30T14:00:00Z',
        closes_at: '2099-12-30T14:30:00Z',
        is_active: false,
        is_expired: true,
        activity_id: 1,
        activity_name: 'Annual Hackathon 2099',
        session_number: 1,
        total_registered: 44,
        total_scanned: 26,
        role_breakdown: [
            { activity_id: 1, role_label: 'Participant', total_registered: 30, total_attended: 26 },
            { activity_id: 2, role_label: 'Audience', total_registered: 14, total_attended: 0 },
        ],
        students: [
            { student_id: 1, student_number: 'S1', name: 'Alice Zhang', activity_id: 1, role_label: 'Participant', scanned: true, scanned_at: '2099-12-30T14:05:00Z' },
            { student_id: 2, student_number: 'S2', name: 'Bob Li', activity_id: 2, role_label: 'Audience', scanned: false },
        ],
    };
    const h = pageHarness('src/modules/president/pages/president-session-stats.vue', {
        '@/app/data/api/auth.api': { meRequest: async () => ({ id: 'user-1', organization_roles: [orgRole] }) },
        '@/app/data/api/president.api': {
            getSessionAttendanceStats: async () => (
                typeof sessionStatsOverride === 'function' ? sessionStatsOverride() : (sessionStatsOverride ?? sessionStatsWithRoles)
            ),
            getWindowAttendanceStats: async (activityId, windowId) => (
                typeof windowStatsOverride === 'function'
                    ? windowStatsOverride(activityId, windowId)
                    : (windowStatsOverride ?? windowStats)
            ),
        },
        '@/app/core/services/president-shortcut.service': { rememberPresidentShortcut() {}, removePresidentShortcut() {}, hasPresidentShortcut: () => true },
        uni: { showToast() {}, navigateTo() {}, redirectTo() {}, reLaunch() {} },
    });
    return h;
}

test('session stats show role breakdown, role filter pills, window role rows and student role badges', async () => {
    const h = statsHarness();
    await h.fire('onLoad', { activityId: 1, sessionId: 501 });
    await flush();
    let html = await h.html();
    assert.match(html, /Attendance by role/);
    assert.match(html, /20 \/ 30/);
    assert.match(html, /0 \/ 14/);
    assert.match(html, /class="role-filter-row"/);
    assert.match(html, />All</);
    assert.match(html, />Participant</);
    assert.match(html, />Audience</);
    assert.match(html, /class="window-role-row"/);

    h.state.toggleCompletionFilter('FULL');
    await flush();
    html = await h.html();
    assert.match(html, /Alice Zhang/);
    assert.doesNotMatch(html, /Bob Li/);
    assert.match(html, /student-role-badge/);
    assert.match(html, /Participant/);

    h.state.toggleRoleFilter('Audience');
    await flush();
    html = await h.html();
    assert.doesNotMatch(html, /Alice Zhang/);
    assert.doesNotMatch(html, /Bob Li/);

    h.state.toggleCompletionFilter('NONE');
    await flush();
    html = await h.html();
    assert.match(html, /Bob Li/);
    assert.doesNotMatch(html, /Alice Zhang/);
    assert.match(html, /Audience/);

    h.state.toggleRoleFilter('Audience');
    await flush();
    html = await h.html();
    assert.match(html, /Bob Li/);
    assert.doesNotMatch(html, /Alice Zhang/);
});

test('standalone attendance stats hide role breakdown, role filters and window role rows', async () => {
    const unlabelledBreakdown = [
        { activity_id: 1, role_label: null, total_registered: 44, total_attended: 26 },
    ];
    const h = statsHarness({
        sessionStats: {
            session_id: 501,
            session_number: 1,
            session_date: '2099-12-30',
            activity_id: 1,
            activity_name: 'Standalone Workshop',
            total_registered: 44,
            total_windows: 1,
            completion_stats: { completed_all: 20, completed_partial: 4, completed_none: 20 },
            windows: [
                { window_id: 700, window_number: 1, opens_at: '2099-12-30T14:00:00Z', closes_at: '2099-12-30T14:30:00Z', is_active: false, is_expired: true, total_scanned: 26, scan_percentage: 59 },
            ],
            role_breakdown: unlabelledBreakdown,
        },
        windowStats: {
            window_id: 700,
            window_number: 1,
            opens_at: '2099-12-30T14:00:00Z',
            closes_at: '2099-12-30T14:30:00Z',
            is_active: false,
            is_expired: true,
            activity_id: 1,
            activity_name: 'Standalone Workshop',
            session_number: 1,
            total_registered: 44,
            total_scanned: 26,
            role_breakdown: unlabelledBreakdown,
            students: [
                { student_id: 1, student_number: 'S1', name: 'Alice Zhang', activity_id: 1, role_label: null, scanned: true },
            ],
        },
    });
    await h.fire('onLoad', { activityId: 1, sessionId: 501 });
    await flush();
    const html = await h.html();
    assert.doesNotMatch(html, /Attendance by role/);
    assert.doesNotMatch(html, /Unlabelled role/);
    assert.doesNotMatch(html, /role-filter-row/);
    assert.doesNotMatch(html, /window-role-breakdown/);
    assert.doesNotMatch(html, /window-role-row/);
});

test('stats refresh recomputes completion roster and surfaces retryable window snapshot failures', async () => {
    let sessionCall = 0;
    let windowCall = 0;
    const firstSession = {
        session_id: 501,
        session_number: 1,
        session_date: '2099-12-30',
        activity_id: 1,
        activity_name: 'Annual Hackathon 2099',
        total_registered: 44,
        total_windows: 1,
        completion_stats: { completed_all: 20, completed_partial: 4, completed_none: 20 },
        windows: [
            { window_id: 700, window_number: 1, opens_at: '2099-12-30T14:00:00Z', closes_at: '2099-12-30T14:30:00Z', is_active: false, is_expired: true, total_scanned: 26, scan_percentage: 59 },
        ],
        role_breakdown: [],
    };
    const secondSession = { ...firstSession, total_registered: 50, completion_stats: { completed_all: 30, completed_partial: 5, completed_none: 15 } };
    const aliceSnapshot = {
        window_id: 700,
        window_number: 1,
        opens_at: '2099-12-30T14:00:00Z',
        closes_at: '2099-12-30T14:30:00Z',
        is_active: false,
        is_expired: true,
        activity_id: 1,
        activity_name: 'Annual Hackathon 2099',
        session_number: 1,
        total_registered: 44,
        total_scanned: 26,
        role_breakdown: [],
        students: [
            { student_id: 1, student_number: 'S1', name: 'Alice Zhang', activity_id: 1, role_label: 'Participant', scanned: true },
            { student_id: 2, student_number: 'S2', name: 'Bob Li', activity_id: 1, role_label: 'Participant', scanned: false },
        ],
    };
    const caraSnapshot = {
        ...aliceSnapshot,
        students: [
            { student_id: 3, student_number: 'S3', name: 'Cara New', activity_id: 1, role_label: 'Participant', scanned: true },
        ],
    };
    const h = statsHarness({
        sessionStats: () => {
            sessionCall += 1;
            return sessionCall === 1 ? firstSession : secondSession;
        },
        windowStats: () => {
            windowCall += 1;
            if (windowCall === 1) throw new Error('snapshot down');
            return windowCall === 2 ? aliceSnapshot : caraSnapshot;
        },
    });
    await h.fire('onLoad', { activityId: 1, sessionId: 501 });
    await flush();
    let html = await h.html();
    assert.match(html, /window-stats-notice/);
    assert.match(html, /Could not load 1 window breakdown/i);

    h.state.retryWindowStats();
    await flush();
    html = await h.html();
    assert.doesNotMatch(html, /window-stats-notice/);

    h.state.toggleCompletionFilter('FULL');
    await flush();
    html = await h.html();
    assert.match(html, /Alice Zhang/);
    assert.doesNotMatch(html, /Cara New/);

    await h.state.loadStats();
    await flush();
    html = await h.html();
    assert.match(html, /Cara New/);
    assert.doesNotMatch(html, /Alice Zhang/);
    assert.doesNotMatch(html, /window-stats-notice/);
});

test('role pills wrap safely at 360px and error codes are secondary copy', async () => {
    const lookup = readFileSync('src/modules/president/pages/president-student-lookup.vue', 'utf8');
    const progress = readFileSync('src/modules/student/pages/progress-list.vue', 'utf8');
    const stats = readFileSync('src/modules/president/pages/president-session-stats.vue', 'utf8');
    for (const source of [lookup, progress, stats]) {
        assert.match(source, /overflow-wrap:\s*anywhere/);
        assert.match(source, /white-space:\s*normal/);
        assert.match(source, /max-width:\s*100%/);
    }
    const detail = readFileSync('src/modules/president/pages/president-activity-detail.vue', 'utf8');
    assert.match(detail, /role-form-sheet\s*\{[^}]*var\(--app-safe-bottom,\s*env\(safe-area-inset-bottom,\s*0px\)\)/s);
    assert.ok(detail.indexOf('class="role-form-error"') < detail.indexOf('class="role-form-error-code"'));
});
