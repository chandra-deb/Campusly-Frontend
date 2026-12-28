import test from 'node:test';
import assert from 'node:assert/strict';
import { pageHarness, flush, ApiError } from './special-check-harness.mjs';

const now = Date.now();

function volunteerShiftHarness(uniOverrides = {}, apiOverrides = {}) {
    const toasts = [];
    const shiftInfo = {
        assignmentId: 12,
        studentId: 9001,
        secretKey: 'synthetic-secret',
        sessionId: 501,
        sessionNumber: 1,
        activityTitle: 'Annual Hackathon 2099',
        activeWindows: [{
            id: 700,
            windowNumber: 1,
            opensAt: new Date(now - 60_000).toISOString(),
            closesAt: new Date(now + 3_600_000).toISOString(),
        }],
        serverTime: new Date(now).toISOString(),
    };
    const scans = [{
        studentName: 'Bob Li',
        universityStudentId: '2023-0002',
        scannedAt: new Date(now).toISOString(),
        windowNumber: 1,
        matchedActivityId: 102,
        roleLabel: 'Audience',
    }];
    const results = [
        { studentId: 1, universityId: '2023-0001', name: 'Alice Zhang', department: 'CST', year: 2, activityId: 101, roleLabel: 'Participant', isWalkInCandidate: false },
        { studentId: 2, universityId: '2023-0002', name: 'Bob Li', department: 'CSE', year: 1, activityId: 102, roleLabel: 'Audience', isWalkInCandidate: true },
    ];
    const markCalls = [];
    const h = pageHarness('src/modules/volunteer/pages/volunteer-shift.vue', {
        uqrcodejs: { default: class { make() { this.modules = []; } } },
        '@/app/data/api/volunteer.api': {
            startVolunteerShift: async () => shiftInfo,
            getVolunteerRecentScans: async () => ({ scans, totalCount: scans.length, serverTime: new Date(now).toISOString() }),
            searchRegisteredStudents: async () => ({ query: '2023', results, total: results.length }),
            markManualAttendance: async (sessionId, windowId, studentNumber) => {
                markCalls.push([sessionId, windowId, studentNumber]);
                return {
                    success: true,
                    markedAt: new Date(now).toISOString(),
                    message: 'Attendance marked',
                    verifiedBy: 'Volunteer',
                    matchedActivityId: 102,
                    roleLabel: 'Audience',
                };
            },
            endVolunteerShift: async () => ({ message: 'Ended', durationMinutes: 5, totalScans: 1 }),
            ...apiOverrides,
        },
        '@/app/core/crypto/hmac': {
            currentInterval: () => 1,
            volunteerToken: async () => 'test-token',
        },
        '@/app/core/services/public-web-origin.service': { getPublicWebOrigin: () => 'https://example.test' },
        '@/app/core/utils/attendance-links': {
            buildVolunteerAttendanceLink: () => 'https://example.test/a?t=v&w=700&v=9001&k=test-token',
            resolveQrBaseUrl: () => 'https://example.test',
        },
        uni: {
            showToast: (options) => toasts.push(options.title),
            navigateBack() {},
            stopPullDownRefresh() {},
            vibrateShort() {},
            setKeepScreenOn() {},
            ...uniOverrides,
        },
    });
    return { ...h, toasts, markCalls };
}

test('volunteer shift swallows rejected wake-lock and haptic promises', async () => {
    const unhandled = [];
    const listener = (reason) => unhandled.push(reason);
    process.on('unhandledRejection', listener);
    try {
        const h = volunteerShiftHarness({
            setKeepScreenOn: () => Promise.reject(new Error('unsupported')),
            vibrateShort: () => Promise.reject(new Error('unsupported')),
        });
        await h.fire('onLoad', { sessionId: '501', activityId: '101' });
        await h.state.startShift();
        h.state.manualRefresh();
        await flush();
        await new Promise((resolve) => setTimeout(resolve, 20));
        assert.deepEqual(unhandled, []);
    } finally {
        process.off('unhandledRejection', listener);
    }
});

test('volunteer scan log, manual search and manual mark display matched role labels', async () => {
    const h = volunteerShiftHarness();
    await h.fire('onLoad', { sessionId: '501', activityId: '101' });
    await h.state.startShift();
    h.state.manualRefresh();
    await flush();
    let html = await h.html();
    assert.match(html, /Bob Li/);
    assert.match(html, /Checked in · Audience/);

    h.state.manualQuery.value = '2023';
    await h.state.runManualSearch('2023');
    await flush();
    html = await h.html();
    assert.match(html, /Alice Zhang/);
    assert.match(html, /Walk-in · Audience/);
    assert.match(html, /class="role-badge"/);
    assert.equal((html.match(/class="role-badge/g) ?? []).length, 2);

    h.state.manualTarget.value = h.state.manualResults.value[1];
    h.state.showMarkConfirm.value = true;
    await h.state.confirmManualMark();
    await flush();
    assert.deepEqual(h.markCalls.at(-1), [501, 700, '2023-0002']);
    assert.ok(h.toasts.includes('Checked in · Audience'), `expected role toast, got ${JSON.stringify(h.toasts)}`);
    html = await h.html();
    assert.match(html, /Checked in · Audience/);
});

test('student attendance confirmation shows the matched role label after scanning', async () => {
    const h = pageHarness('src/modules/student/pages/attendance-confirmation.vue', {
        '@/app/data/repositories/student-activities.repository': {
            checkStudentAttendanceEligibility: async () => ({ status: 'ready' }),
            confirmStudentAttendanceByToken: async () => ({ success: true, marked_at: new Date(now).toISOString(), message: 'Marked', matched_activity_id: 101, role_label: 'Participant' }),
            confirmStudentAttendanceByVolunteer: async () => ({
                success: true,
                marked_at: new Date(now).toISOString(),
                message: 'Attendance marked',
                verified_by: 'Volunteer',
                session_number: 1,
                window_number: 1,
                matched_activity_id: 102,
                role_label: 'Audience',
            }),
        },
        '@/app/core/services/native-scanner.service': { scanQrCode: async () => ({ status: 'error', message: 'cancelled' }) },
        uni: { showToast() {}, redirectTo() {}, navigateTo() {} },
    });
    await h.fire('onLoad', { t: 'v', w: '700', v: '9001', k: 'test-token' });
    await flush();
    assert.equal(h.state.pageState.value, 'ready');
    await h.state.onConfirmAttendance();
    await flush();
    assert.equal(h.state.pageState.value, 'completed');
    assert.equal(h.state.successMessage.value, 'Checked in · Audience');
    const html = await h.html();
    assert.match(html, /Checked in · Audience/);
    assert.match(html, /class="receipt-key">Role</);
    assert.match(html, />Audience</);
});

function roleErrorHarness(code) {
    return pageHarness('src/modules/student/pages/attendance-confirmation.vue', {
        '@/app/data/repositories/student-activities.repository': {
            checkStudentAttendanceEligibility: async () => {
                throw new ApiError('Forbidden', 403, { detail: 'Blocked by role rule', error_code: code });
            },
            confirmStudentAttendanceByToken: async () => {
                throw new ApiError('Forbidden', 403, { detail: 'Blocked by role rule', error_code: code });
            },
            confirmStudentAttendanceByVolunteer: async () => ({}),
        },
        '@/app/core/services/native-scanner.service': { scanQrCode: async () => ({ status: 'error', message: 'cancelled' }) },
        uni: { showToast() {}, redirectTo() {}, navigateTo() {} },
    });
}

test('attendance confirmation explains canonical role check-in errors without rescan advice', async () => {
    const cases = [
        ['ROLE_NOT_ELIGIBLE_FOR_SESSION', /not eligible for this session/i, /session schedule/i],
        ['CANCELLED_FROM_EVENT', /removed from this event by an organizer/i, /cannot check in/i],
        ['ALREADY_IN_OTHER_ROLE', /already have an active role/i, /only one active role/i],
        ['VOLUNTEER_VERIFICATION_REQUIRED', /volunteer must verify this check-in/i, /phone/i],
    ];
    for (const [code, expectedMessage, expectedSuggestion] of cases) {
        const h = roleErrorHarness(code);
        await h.fire('onLoad', { token: 'token-123' });
        await flush();
        assert.equal(h.state.pageState.value, 'error');
        assert.equal(h.state.errorCode.value, code);
        assert.match(h.state.errorMessage.value, expectedMessage);
        const html = await h.html();
        assert.match(html, expectedSuggestion);
        assert.doesNotMatch(html, /Try scanning the QR code again/);
        assert.doesNotMatch(html, /Most attendance issues are fixed by a fresh scan\./);
    }
});

test('attendance confirmation maps role errors raised during confirm instead of generic copy', async () => {
    const h = pageHarness('src/modules/student/pages/attendance-confirmation.vue', {
        '@/app/data/repositories/student-activities.repository': {
            checkStudentAttendanceEligibility: async () => ({ status: 'ready' }),
            confirmStudentAttendanceByToken: async () => {
                throw new ApiError('Forbidden', 403, { detail: 'Removed', error_code: 'CANCELLED_FROM_EVENT' });
            },
            confirmStudentAttendanceByVolunteer: async () => ({}),
        },
        '@/app/core/services/native-scanner.service': { scanQrCode: async () => ({ status: 'error', message: 'cancelled' }) },
        uni: { showToast() {}, redirectTo() {}, navigateTo() {} },
    });
    await h.fire('onLoad', { token: 'token-123' });
    await flush();
    assert.equal(h.state.pageState.value, 'ready');
    await h.state.onConfirmAttendance();
    await flush();
    assert.equal(h.state.pageState.value, 'error');
    assert.equal(h.state.errorCode.value, 'CANCELLED_FROM_EVENT');
    assert.match(h.state.errorMessage.value, /removed from this event by an organizer/i);
    const html = await h.html();
    assert.doesNotMatch(html, /Try scanning the QR code again/);
});

test('volunteer manual mark maps canonical role errors to actionable copy', async () => {
    const cases = [
        ['ROLE_NOT_ELIGIBLE_FOR_SESSION', /not eligible for this session/i],
        ['CANCELLED_FROM_EVENT', /removed from the event by an organizer/i],
        ['ALREADY_IN_OTHER_ROLE', /already has an active role/i],
        ['VOLUNTEER_VERIFICATION_REQUIRED', /volunteer verification is required/i],
    ];
    for (const [code, expected] of cases) {
        const h = volunteerShiftHarness({}, {
            markManualAttendance: async () => {
                throw new ApiError('Conflict', 409, { detail: 'Blocked', error_code: code });
            },
        });
        await h.fire('onLoad', { sessionId: '501', activityId: '101' });
        await h.state.startShift();
        h.state.manualQuery.value = '2023';
        await h.state.runManualSearch('2023');
        h.state.manualTarget.value = h.state.manualResults.value[1];
        h.state.showMarkConfirm.value = true;
        await h.state.confirmManualMark();
        await flush();
        assert.match(h.state.markError.value, expected);
        const html = await h.html();
        assert.match(html, expected);
    }
});
