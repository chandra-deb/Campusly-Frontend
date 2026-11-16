import test from 'node:test';
import assert from 'node:assert/strict';
import { ref } from 'vue';
import { ApiError, pageHarness, flush } from './special-check-harness.mjs';

const path = 'src/modules/volunteer/pages/volunteer-shift.vue';
// Real StartShiftResponse shape: intentionally NO activity_id.
const shift = windows => ({
    assignment_id: 3, student_id: 456, secret_key: 'memory-only',
    session_id: 12, session_number: 1, activity_title: 'Identical title',
    active_windows: windows, server_time: Math.floor(Date.now() / 1000),
});
const attendanceWindow = () => ({ id: 41, window_number: 1,
    opens_at: new Date(Date.now() - 60000).toISOString(), closes_at: new Date(Date.now() + 600000).toISOString() });

function fixture({ windows = [], known = false, match = true, fail = false } = {}) {
    const calls = [], navigation = [], ends = [];
    let failing = fail;
    const request = async ({ url }) => {
        calls.push(url);
        if (url.endsWith('/volunteer/start')) return shift(windows);
        if (url.endsWith('/volunteer/end')) { ends.push(url); return { stats: {} }; }
        if (url.includes('/volunteer/scans')) return { scans: [] };
        if (failing) throw new Error('Context offline');
        if (url.startsWith('/activities?')) {
            const q = new URLSearchParams(url.split('?')[1]);
            if (q.get('status') !== 'PUBLISHED') return [];
            // Force pagination; the target is not in the first page.
            return q.get('skip') === '0'
                ? Array.from({ length: 100 }, (_, i) => ({ id: i + 100, title: 'Identical title', org_id: 1,
                    status: 'PUBLISHED', type: 'GENERAL', has_waitlist: false }))
                : [{ id: 789, title: 'Identical title', org_id: 1, status: 'PUBLISHED', type: 'GENERAL', has_waitlist: false }];
        }
        if (url.startsWith('/activities/')) {
            const id = Number(url.split('/')[2]);
            return { id, sessions: [{ id: id === 789 && match ? 12 : id + 1000 }] };
        }
        throw new Error(`Unexpected URL ${url}`);
    };
    const h = pageHarness(path, {
        '@/app/data/api/http.client': { ApiError, request },
        '@/app/core/crypto/hmac': { currentInterval: () => 1, volunteerToken: async () => 'token' },
        uqrcodejs: { default: class { make() { this.modules = [[{ isBlack: true }]]; } } },
        uni: { navigateTo: options => navigation.push(options.url) },
    });
    return { ...h, calls, navigation, ends, known, recover() { failing = false; } };
}

for (const known of [true, false]) {
    for (const hasAttendance of [true, false]) {
        test(`I1/I2 ${known ? 'known activity' : 'session-only Home/deep link'} reaches Special Check ${hasAttendance ? 'with' : 'without'} attendance windows`, async () => {
            const h = fixture({ known, windows: hasAttendance ? [attendanceWindow()] : [] });
            await h.fire('onLoad', { sessionId: '12', ...(known ? { activityId: '789' } : {}) });
            await h.state.startShift(); await h.state.loadSpecialCheckContext(); await flush();
            const html = await h.html();
            assert.match(html, /Special Check/);
            if (!hasAttendance) assert.match(html, /No attendance window is available/);
            h.state.openSpecialCheck();
            assert.match(h.navigation.at(-1) ?? '', /special-check-scan\?activityId=789$/);
            assert.doesNotMatch(h.navigation.at(-1), /activityId=12$/);
            h.state.requestEndShift();
            assert.match(await h.html(), /Are you sure\?/);
            if (known) assert.equal(h.calls.some(url => url.startsWith('/activities?')), false);
            else assert.ok(h.calls.some(url => url.includes('skip=100')), 'resolve beyond first activity page');
            await h.fire('unmount');
            assert.equal(h.ends.length, 1, 'acquired no-window shifts must also be released');
        });
    }
}

test('I1 unmatched activity context is honest, cannot navigate, and offers retry', async () => {
    const h = fixture({ match: false });
    await h.fire('onLoad', { sessionId: '12' });
    await h.state.startShift(); await h.state.loadSpecialCheckContext(); await flush();
    h.state.openSpecialCheck();
    assert.equal(h.navigation.length, 0);
    const html = await h.html();
    assert.match(html, /Activity context unavailable/);
    assert.match(html, /Retry context/);
    await h.fire('unmount');
});

test('I1 context lookup failure retries without reacquiring an already acquired shift', async () => {
    const h = fixture({ fail: true });
    await h.fire('onLoad', { sessionId: '12' });
    await h.state.startShift(); await h.state.loadSpecialCheckContext(); await flush();
    assert.match(await h.html(), /Context offline/);
    h.recover();
    await h.state.loadSpecialCheckContext();
    h.state.openSpecialCheck();
    assert.match(h.navigation.at(-1), /activityId=789$/);
    assert.equal(h.calls.filter(url => url.endsWith('/volunteer/start')).length, 1);
    await h.fire('unmount');
});

test('I2 failed shift acquisition never exposes actionable Special Check', async () => {
    const h = pageHarness(path, {
        '@/app/data/api/volunteer.api': { startVolunteerShift: async () => { throw new Error('Not assigned'); } },
        uni: { navigateTo() { assert.fail('must not navigate'); } },
    });
    await h.fire('onLoad', { sessionId: '12', activityId: '789' });
    await h.state.startShift();
    h.state.openSpecialCheck();
    assert.doesNotMatch(await h.html(), /special-check-card/);
    await h.fire('unmount');
});

test('I1 known president activity-detail caller carries activityId into shift navigation', async () => {
    const navigation = [];
    const h = pageHarness('src/modules/president/pages/president-activity-detail.vue', {
        '../components/president-volunteer-manager.vue': {},
        '../composables/use-president-org': { usePresidentOrg: () => ({ org: ref(null), load: async () => null }) },
        uni: { navigateTo: ({ url }) => navigation.push(url) },
    });
    h.state.activity.value = { id: 789 };
    h.state.showQr({ id: 12 });
    assert.match(navigation[0], /sessionId=12&activityId=789$/);
});

test('I1 president list caller and copied shift link carry the known owning activity', () => {
    const navigation = [], copies = [];
    const h = pageHarness('src/modules/president/pages/president-activity-list.vue', {
        '../components/president-volunteer-manager.vue': {},
        '../composables/use-president-org': { usePresidentOrg: () => ({ org: ref(null), load: async () => null }) },
        uni: { navigateTo: ({ url }) => navigation.push(url), setClipboardData: ({ data }) => copies.push(data) },
    });
    h.state.activities.value = [{ id: 789, status: 'PUBLISHED' }];
    h.state.priorityDetail.value = { id: 789, sessions: [{ id: 12, status: 'SCHEDULED' }] };
    h.state.showShiftQr();
    h.state.copyVolunteerShiftLink();
    assert.match(navigation[0], /sessionId=12&activityId=789$/);
    assert.match(copies[0], /sessionId=12&activityId=789$/);
});

test('I1 president session-detail caller carries its known activity into shift navigation', async () => {
    const navigation = [];
    const h = pageHarness('src/modules/president/pages/president-session-detail.vue', {
        '../composables/use-president-org': {
            usePresidentOrg: () => ({ load: async () => null }), bounceOutOfPresidentArea() {},
        },
        uni: { navigateTo: ({ url }) => navigation.push(url) },
    });
    await h.fire('onLoad', { sessionId: '12', activityId: '789' });
    h.state.goShift();
    assert.match(navigation[0], /sessionId=12&activityId=789$/);
    await h.fire('onUnload');
});
