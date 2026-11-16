import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, deferred, flush, pageHarness } from '../../volunteer/tests/special-check-harness.mjs';

const path = 'src/modules/student/pages/special-check-qr.vue';
const activation = secret => ({ studentId: 456, activityId: 789, activityTitle: 'Campus', secretKey: secret, serverTime: 1731790000 });
const history = { checks: [{ activityId: 789, activityTitle: 'Past activity', markedAt: '2026-11-16', method: 'MANUAL' }] };
function fixture(api = {}, crypto = {}) {
    const h = pageHarness(path, {
        '@/app/store/auth.store': { useAuthStore: () => ({ user: { value: { name: 'Student' } } }) },
        '@/app/data/api/special-checks.api': { activateMySpecialQr: async () => activation('A'), getMySpecialCheckHistory: async () => history, ...api },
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

for (const pending of ['activation', 'HMAC', 'history']) {
    test(`I7 unmount during ${pending} prevents secret/state/timer resurrection`, async () => {
        const wait = deferred();
        const h = fixture(
            pending === 'activation' ? { activateMySpecialQr: () => wait.promise } :
                pending === 'history' ? { getMySpecialCheckHistory: () => wait.promise } : {},
            pending === 'HMAC' ? { specialQrToken: () => wait.promise } : {},
        );
        const loading = pending === 'history' ? h.state.loadHistory() : h.state.loadQr();
        await flush(); await h.fire('unmount');
        wait.resolve(pending === 'activation' ? activation('late-secret') : pending === 'HMAC' ? 'late-token' : history);
        await loading; await flush();
        assert.equal(h.state.secretKey.value, '');
        assert.equal(h.state.qr.value, null);
        assert.equal(h.state.currentQrPayload.value, '');
        assert.deepEqual(h.state.qrModules.value, []);
        assert.equal(h.state.history.value, null);
        assert.equal(h.timers.size, 0);
    });
}

test('I8 closed-window activation error still renders successful history independently', async () => {
    const h = fixture({ activateMySpecialQr: async () => { throw new ApiError('Closed', 400, { message: 'Window is closed' }); } });
    await h.fire('onLoad', { activityId: '789' });
    const html = await h.html();
    assert.match(html, /Window is closed/);
    assert.match(html, /Past activity/);
    assert.match(html, /Marked Special/);
    await h.fire('unmount');
});

test('I8 history has independent loading, failure/retry and empty states', async () => {
    const wait = deferred(); let calls = 0;
    const h = fixture({ getMySpecialCheckHistory: () => ++calls === 1 ? wait.promise : Promise.resolve({ checks: [] }) });
    const loading = h.state.loadHistory(); await flush();
    assert.match(await h.html(), /Loading history/);
    wait.reject(new Error('History offline')); await loading;
    let html = await h.html();
    assert.match(html, /History offline/);
    assert.match(html, /Retry history/);
    assert.doesNotMatch(html, /No special checks yet/);
    await h.state.loadHistory();
    html = await h.html();
    assert.match(html, /No special checks yet/);
    await h.fire('unmount');
});

test('I8 history failure without a server message still renders an error rather than empty history', async () => {
    const h = fixture({ getMySpecialCheckHistory: async () => { throw new ApiError('', 500, {}); } });
    await h.state.loadHistory();
    const html = await h.html();
    assert.match(html, /Unable to load history/);
    assert.match(html, /Retry history/);
    assert.doesNotMatch(html, /No special checks yet/);
    await h.fire('unmount');
});
