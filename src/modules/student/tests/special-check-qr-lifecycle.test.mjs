import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, deferred, flush, pageHarness } from '../../volunteer/tests/special-check-harness.mjs';

const path = 'src/modules/student/pages/special-check-qr.vue';
const activation = secret => ({ studentId: 456, activityId: 789, activityTitle: 'Campus', secretKey: secret, serverTime: 1731790000 });
const unmarked = { total: 0, checks: [] };
const marked = {
  total: 1,
  checks: [{ activityId: 789, activityTitle: 'Campus', method: 'MANUAL', markedAt: '2026-11-17', markedByName: 'Vol' }],
};
function fixture(api = {}, crypto = {}) {
    const h = pageHarness(path, {
        '@/app/store/auth.store': { useAuthStore: () => ({ user: { value: { name: 'Student' } } }) },
        '@/app/data/api/special-checks.api': {
            activateMySpecialQr: async () => activation('A'),
            getMySpecialCheckHistory: async () => unmarked,
            ...api,
        },
        '@/app/routes/app-routes': {
            APP_ROUTES: { STUDENT_PROGRESS_DETAIL: 'progress-detail', STUDENT_HOME: 'home' },
            toPageUrl: route => `/pages/${route}`,
        },
        '@/app/core/crypto/special-check': {
            SPECIAL_QR_INTERVAL_SECONDS: 30, specialQrInterval: sec => Math.floor(sec / 30),
            specialQrRemainingSeconds: () => 20, specialQrToken: async secret => secret,
            specialQrPayload: (student, activity, token) => `${student}:${activity}:${token}`, ...crypto,
        },
        uqrcodejs: { default: class { make() { this.modules = [[{ isBlack: true }]]; } } },
    });
    h.state.activityId.value = 789;
    return h;
}

// --- Recognition: the reason this page exists ---

test('already-marked student skips QR activation and enters recognition immediately', async () => {
    let activations = 0;
    const h = fixture({
        getMySpecialCheckHistory: async () => marked,
        activateMySpecialQr: async () => { activations++; return activation('A'); },
    });
    await h.fire('onLoad', { activityId: '789' });
    assert.equal(h.state.phase.value, 'recognized');
    assert.equal(activations, 0);
    assert.equal(h.state.recognizedTitle.value, 'Campus');
    assert.equal(h.timers.size, 0);
    const html = await h.html();
    assert.match(html, /You are recognized as Special/);
    assert.match(html, /View my progress/);
    assert.doesNotMatch(html, /Show this QR/);
    assert.doesNotMatch(html, /Special Check history/);
    await h.fire('unmount');
});

test('unmarked student shows the QR, runs a one-second poll and no history card', async () => {
    const h = fixture();
    await h.fire('onLoad', { activityId: '789' });
    assert.equal(h.state.phase.value, 'active');
    assert.equal(h.timers.size, 2);
    assert.ok([...h.timers.values()].every(timer => timer.ms === 1000));
    const html = await h.html();
    assert.match(html, /Show this QR/);
    assert.doesNotMatch(html, /You are recognized as Special/);
    assert.doesNotMatch(html, /Special Check history/);
    await h.fire('unmount');
});

test('active QR section sits in a full-height wrapper that contains hero and card', async () => {
    const h = fixture();
    await h.fire('onLoad', { activityId: '789' });
    const html = await h.html();
    const layout = html.indexOf('qr-layout');
    assert.ok(layout >= 0);
    assert.ok(layout < html.indexOf('qr-hero'));
    assert.ok(layout < html.indexOf('qr-card'));
    await h.fire('unmount');
});

test('active QR page uses a branded hero and drops redundant copy', async () => {
    const h = fixture();
    await h.fire('onLoad', { activityId: '789' });
    const html = await h.html();
    assert.match(html, /qr-hero/);
    assert.match(html, /countdown-pill/);
    assert.match(html, /Show this QR to a volunteer/);
    assert.doesNotMatch(html, /Refresh now/);
    assert.doesNotMatch(html, /use a screenshot/);
    assert.doesNotMatch(html, /organizer-only flag/);
    await h.fire('unmount');
});

test('poll detects a new mark, stops all timers and clears the QR', async () => {
    let calls = 0;
    const h = fixture({ getMySpecialCheckHistory: async () => ++calls === 1 ? unmarked : marked });
    await h.fire('onLoad', { activityId: '789' });
    assert.equal(h.state.phase.value, 'active');
    await h.state.handleRecognitionCheck();
    assert.equal(h.state.phase.value, 'recognized');
    assert.equal(h.state.recognizedTitle.value, 'Campus');
    assert.equal(h.state.secretKey.value, '');
    assert.equal(h.state.currentQrPayload.value, '');
    assert.deepEqual(h.state.qrModules.value, []);
    assert.equal(h.timers.size, 0);
    await h.fire('unmount');
});

test('recognition check failures are silent and leave the QR and poll intact', async () => {
    const h = fixture({ getMySpecialCheckHistory: async () => { throw new Error('offline'); } });
    await h.fire('onLoad', { activityId: '789' });
    assert.equal(h.state.phase.value, 'active');
    assert.equal(h.timers.size, 2);
    await h.state.handleRecognitionCheck();
    assert.equal(h.state.phase.value, 'active');
    assert.equal(h.timers.size, 2);
    assert.match(await h.html(), /Show this QR/);
    await h.fire('unmount');
});

test('a slow recognition request is not overlapped by the next check', async () => {
    const wait = deferred();
    let calls = 0;
    const h = fixture({ getMySpecialCheckHistory: () => ++calls === 1 ? wait.promise : Promise.resolve(unmarked) });
    const first = h.state.handleRecognitionCheck();
    const second = h.state.handleRecognitionCheck();
    await flush();
    assert.equal(calls, 1);
    wait.resolve(unmarked);
    await first;
    await second;
    await h.state.handleRecognitionCheck();
    assert.equal(calls, 2);
    await h.fire('unmount');
});

test('poll pauses on hide and resumes on show while active', async () => {
    const h = fixture();
    await h.fire('onLoad', { activityId: '789' });
    assert.equal(h.timers.size, 2);
    await h.fire('onHide');
    assert.equal(h.timers.size, 1);
    await h.fire('onShow');
    assert.equal(h.timers.size, 2);
    await h.fire('unmount');
    assert.equal(h.timers.size, 0);
});

test('unmount during a pending recognition request prevents late recognition', async () => {
    const wait = deferred();
    const h = fixture({ getMySpecialCheckHistory: () => wait.promise });
    const pending = h.state.fetchMyRecognition();
    await flush();
    await h.fire('unmount');
    wait.resolve(marked);
    await pending;
    await flush();
    assert.equal(h.state.phase.value, 'loading');
    assert.equal(h.state.recognizedTitle.value, '');
    assert.equal(h.timers.size, 0);
});

test('View my progress opens this activity progress detail with the title', async () => {
    const h = fixture({ getMySpecialCheckHistory: async () => marked });
    await h.fire('onLoad', { activityId: '789' });
    let url = '';
    h.uni.navigateTo = ({ url: target }) => { url = target; };
    h.state.goProgress();
    assert.equal(url, '/pages/progress-detail?activityId=789&title=Campus');
    await h.fire('unmount');
});

test('Go home navigates to the student home page', async () => {
    const h = fixture({ getMySpecialCheckHistory: async () => marked });
    await h.fire('onLoad', { activityId: '789' });
    let url = '';
    h.uni.navigateTo = ({ url: target }) => { url = target; };
    h.state.goHome();
    assert.equal(url, '/pages/home');
    await h.fire('unmount');
});

test('recognition overlay offers both View my progress and Go home', async () => {
    const h = fixture({ getMySpecialCheckHistory: async () => marked });
    await h.fire('onLoad', { activityId: '789' });
    const html = await h.html();
    assert.match(html, /View my progress/);
    assert.match(html, /Go home/);
    await h.fire('unmount');
});

// --- QR rotation and timeout/resurrection guards (unchanged behavior) ---

test('I6 pre-refresh HMAC cannot overwrite refreshed QR; refresh suspends tick and hides old QR', async () => {
    const old = deferred(), next = deferred(); let calls = 0;
    const h = fixture({ activateMySpecialQr: async () => ++calls === 1 ? activation('A') : next.promise },
        { specialQrToken: secret => secret === 'A' && calls === 1 && h.state.phase.value === 'active' ? old.promise : Promise.resolve(secret) });
    await h.state.loadQr();
    const rotation = h.state.rotateQr(); await flush();
    const refresh = h.state.refreshNow(); await flush();
    assert.equal(h.state.currentQrPayload.value, '');
    assert.deepEqual(h.state.qrModules.value, []);
    assert.equal(h.timers.size, 0);
    await h.state.tickRotation();
    next.resolve(activation('B')); await refresh;
    assert.equal(h.state.currentQrPayload.value, '456:789:B');
    assert.equal(h.state.qrRenderError.value, false);
    assert.equal(h.state.qrModules.value.length, 1);
    old.resolve('A'); await rotation;
    assert.equal(h.state.currentQrPayload.value, '456:789:B');
    await h.fire('unmount');
});

for (const pending of ['activation', 'HMAC', 'recognition']) {
    test(`I7 unmount during ${pending} prevents secret/state/timer resurrection`, async () => {
        const wait = deferred();
        const h = fixture(
            pending === 'activation' ? { activateMySpecialQr: () => wait.promise } :
                pending === 'recognition' ? { getMySpecialCheckHistory: () => wait.promise } : {},
            pending === 'HMAC' ? { specialQrToken: () => wait.promise } : {},
        );
        const loading = pending === 'recognition' ? h.state.fetchMyRecognition() : h.state.loadQr();
        await flush(); await h.fire('unmount');
        wait.resolve(pending === 'activation' ? activation('late-secret') : pending === 'HMAC' ? 'late-token' : marked);
        await loading; await flush();
        assert.equal(h.state.secretKey.value, '');
        assert.equal(h.state.qr.value, null);
        assert.equal(h.state.currentQrPayload.value, '');
        assert.deepEqual(h.state.qrModules.value, []);
        assert.equal(h.state.recognizedTitle.value, '');
        assert.equal(h.timers.size, 0);
    });
}

test('I8 closed-window activation error still renders the error state', async () => {
    const h = fixture({ activateMySpecialQr: async () => { throw new ApiError('Closed', 400, { message: 'Window is closed' }); } });
    await h.fire('onLoad', { activityId: '789' });
    const html = await h.html();
    assert.match(html, /Window is closed/);
    assert.equal(h.state.phase.value, 'error');
    assert.equal(h.timers.size, 0);
    await h.fire('unmount');
});
