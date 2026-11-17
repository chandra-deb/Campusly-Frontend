import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, deferred, flush, pageHarness } from './special-check-harness.mjs';

const path = 'src/modules/volunteer/pages/special-check-scan.vue';
const snapshot = (open = true, count = 0) => ({ activityTitle: 'Activity', totalMarked: count, windowOpen: open, isOnShift: true });
function fixture(api = {}, options = {}) {
    const instances = [], posts = [];
    class Scanner {
        constructor() { this.running = false; this.cleared = false; this.starts = 0; this.stops = 0; instances.push(this); }
        async start(_camera, _config, decode) {
            this.decode = decode; this.starts++;
            if (options.start) await options.start.promise;
            assert.equal(instances.filter(i => i.running).length, 0, 'only one camera owner');
            this.running = true;
        }
        async stop() {
            this.stops++;
            if (!this.running) throw new Error('Cannot stop, scanner is not running or paused.');
            if (options.stop) await options.stop.promise;
            this.running = false;
        }
        clear() { assert.equal(this.running, false); this.cleared = true; }
    }
    const h = pageHarness(path, {
        'html5-qrcode': { Html5Qrcode: Scanner },
        '@/app/data/api/special-checks.api': {
            getVolunteerSpecialStatus: async () => snapshot(),
            previewSpecialQr: async () => ({
                status: 'ELIGIBLE',
                student: { studentId: 456, universityId: 'STU-1', name: 'A' },
                markedAt: '',
            }),
            scanSpecialQr: async (id, payload) => { posts.push({ id, payload }); return { status: 'MARKED' }; },
            ...api,
        },
    });
    h.state.activityId.value = 789;
    void h.fire('mount');
    return { ...h, instances, posts };
}

for (const transition of ['camera', 'hide', 'close', 'unmount']) {
    test(`I3 pending permission + ${transition} cleans the exact instance after start settles`, async () => {
        const start = deferred();
        const h = fixture({}, { start });
        await h.fire('onShow');
        const loading = h.state.loadStatus(); await flush();
        assert.equal(h.instances.length, 1);
        const first = h.instances[0];
        if (transition === 'camera') h.state.cameraError.value = true;
        if (transition === 'hide') await h.fire('onHide');
        if (transition === 'close') h.state.windowOpen.value = false;
        if (transition === 'unmount') await h.fire('unmount');
        await flush();
        assert.equal(first.cleared, false, 'do not clear/relinquish a pending start');
        assert.equal(first.stops, 0, 'library rejects stop while permission/start is pending');
        start.resolve(); await loading; await flush();
        assert.equal(first.running, false);
        assert.equal(first.cleared, true);
        if (transition === 'camera') {
            h.state.cameraError.value = false; await flush();
            assert.equal(h.instances.length, 2);
        }
        await h.fire('unmount');
    });
}

test('I3 stop/start cannot overlap on rapid camera-fallback/scanner changes', async () => {
    const stop = deferred(), h = fixture({}, { stop });
    await h.fire('onShow'); await h.state.loadStatus(); await flush();
    h.state.cameraError.value = true; await flush();
    h.state.cameraError.value = false; await flush();
    assert.equal(h.instances.length, 1, 'retain owner until asynchronous stop finishes');
    stop.resolve(); await flush();
    assert.equal(h.instances[0].cleared, true);
    assert.equal(h.instances.length, 2);
    await h.fire('unmount');
});

test('I4 a status response after hide/unmount cannot start camera or timers', async () => {
    for (const hook of ['onHide', 'unmount']) {
        const status = deferred(), h = fixture({ getVolunteerSpecialStatus: () => status.promise });
        await h.fire('onShow');
        const loading = h.state.loadStatus();
        await h.fire(hook);
        status.resolve(snapshot()); await loading; await flush();
        assert.equal(h.instances.length, 0);
        assert.equal(h.timers.size, 0);
    }
});

test('I4 returning while the initial status is pending revalidates instead of reviving its stale open snapshot', async () => {
    const old = deferred(), fresh = deferred(); let calls = 0;
    const h = fixture({ getVolunteerSpecialStatus: () => ++calls === 1 ? old.promise : fresh.promise });
    await h.fire('onShow');
    const initial = h.state.loadStatus();
    await h.fire('onHide'); await h.fire('onShow');
    assert.equal(calls, 2);
    fresh.resolve(snapshot(false)); await flush();
    old.resolve(snapshot(true)); await initial; await flush();
    assert.equal(h.state.windowOpen.value, false);
    assert.equal(h.instances.length, 0);
    await h.fire('unmount');
});

test('I5 slow polling never continually supersedes its own status request or drops a post-mark refresh', async () => {
    const slow = deferred(); let calls = 0;
    const h = fixture({ getVolunteerSpecialStatus: () => ++calls === 2 ? slow.promise : Promise.resolve(snapshot(false, calls)) });
    await h.fire('onShow'); await h.state.loadStatus(); await flush();
    const poll = [...h.timers.values()].find(timer => timer.ms === 3000);
    poll.fn(); await flush();
    poll.fn(); await flush();
    assert.equal(calls, 2, 'poll must not keep superseding an unfinished poll on slow connections');
    h.state.applyScanResult({ status: 'MARKED' }); await flush();
    assert.equal(calls, 3, 'mutation refresh is not dropped behind the earlier poll');
    slow.resolve(snapshot(true, 1)); await flush();
    assert.equal(h.state.totalMarked.value, 3);
    assert.equal(h.state.windowOpen.value, false);
    await h.fire('unmount');
});

for (const failure of ['network', '403', 'closed', 'off-shift', 'hide']) {
    test(`I4 ${failure} tears down camera, suppresses decode POST and recovers on fresh status`, async () => {
        let response = snapshot();
        const h = fixture({ getVolunteerSpecialStatus: async () => { if (response instanceof Error) throw response; return response; } });
        await h.fire('onShow'); await h.state.loadStatus(); await flush();
        const first = h.instances[0];
        if (failure === 'hide') await h.fire('onHide');
        else {
            response = failure === '403' ? new ApiError('Forbidden', 403, { message: 'Access revoked' }) :
                failure === 'network' ? new Error('Offline') : failure === 'off-shift' ? { ...snapshot(), isOnShift: false } : snapshot(false);
            await h.state.loadStatus(); await flush();
        }
        assert.equal(first.running, false);
        assert.equal(first.cleared, true);
        await first.decode('raw'); assert.equal(h.posts.length, 0);
        response = snapshot();
        if (failure === 'hide') await h.fire('onShow');
        else await h.state.loadStatus();
        await flush();
        assert.equal(h.instances.length, 2, 'fresh DOM gets a fresh reader');
        await first.decode('old reader callback after recovery'); assert.equal(h.posts.length, 0);
        await h.fire('unmount');
    });
}

test('I4 late preview and manual responses after unmount add no marks and no timers', async () => {
    for (const method of ['scan', 'manual']) {
        const mutation = deferred();
        const h = fixture({
            previewSpecialQr: () => mutation.promise,
            markSpecialManually: () => mutation.promise,
        });
        await h.fire('onShow'); await h.state.loadStatus(); await flush();
        if (method === 'scan') void h.instances[0].decode('unchanged:payload');
        else { h.state.manualTarget.value = { universityId: 'U1' }; h.state.confirmMark(); }
        await h.fire('unmount');
        mutation.resolve({ status: 'MARKED' }); await flush();
        assert.equal(h.state.recentMarks.value.length, 0);
        assert.equal(h.timers.size, 0);
    }
});

test('I3 permission pending across rapid camera-fallback/scanner changes never creates a second live owner', async () => {
    const start = deferred(), h = fixture({}, { start });
    await h.fire('onShow'); await h.state.loadStatus(); await flush();
    h.state.cameraError.value = true; await flush();
    h.state.cameraError.value = false; await flush();
    assert.equal(h.instances.length, 1);
    assert.equal(h.instances[0].cleared, false);
    start.resolve(); await flush();
    assert.equal(h.instances[0].cleared, true);
    assert.equal(h.instances.length, 2);
    assert.equal(h.instances.filter(instance => instance.running).length, 1);
    await h.instances[0].decode('canceled instance callback');
    assert.equal(h.posts.length, 0);
    await h.fire('unmount');
});

test('I4 scanner cannot start before mount, even with visible ready/open status', async () => {
    const h = fixture();
    h.state.mounted.value = false;
    await h.fire('onShow'); await h.state.loadStatus(); await flush();
    assert.equal(h.instances.length, 0);
    await h.fire('mount');
    assert.equal(h.instances.length, 1);
    await h.fire('unmount');
});

test('camera denial cleans owned instance and preserves mandatory manual fallback', async () => {
    const start = deferred(), h = fixture({}, { start });
    await h.fire('onShow'); await h.state.loadStatus(); await flush();
    start.reject(new Error('Permission denied')); await flush();
    assert.equal(h.state.cameraError.value, true);
    assert.equal(h.state.canMark.value, true, 'manual search stays available without the camera');
    assert.equal(h.instances[0].cleared, true);
    assert.equal(h.instances[0].running, false);
    await h.fire('unmount');
});

test('preview is called once while busy, and confirming posts the raw payload with a status refresh', async () => {
    const mutation = deferred(); let previews = 0, scans = 0, refreshes = 0;
    const h = fixture({
        getVolunteerSpecialStatus: async () => { refreshes++; return snapshot(); },
        previewSpecialQr: (id, payload) => {
            assert.equal(id, 789); assert.equal(payload, '456:789:UNCHANGED');
            previews++; return mutation.promise;
        },
        scanSpecialQr: (id, payload) => {
            assert.equal(id, 789); assert.equal(payload, '456:789:UNCHANGED');
            scans++;
            return {
                status: 'MARKED', message: 'Marked',
                student: { universityId: 'STU-1', name: 'A' },
                markedAt: '2026-11-16T15:02:11Z',
            };
        },
    });
    await h.fire('onShow'); await h.state.loadStatus(); await flush();
    const a = h.instances[0].decode('456:789:UNCHANGED');
    const b = h.instances[0].decode('456:789:UNCHANGED');
    assert.equal(previews, 1, 'busy lock guards duplicate decodes');
    mutation.resolve({
        status: 'ELIGIBLE', student: { studentId: 1, universityId: 'STU-1', name: 'A' }, markedAt: '',
    });
    await Promise.all([a, b]); await flush();
    assert.equal(h.state.showMarkConfirm.value, true);
    await h.state.confirmMark(); await flush();
    assert.equal(scans, 1);
    assert.equal(refreshes, 2);
    assert.equal(h.state.recentMarks.value.length, 1);
    assert.equal(h.state.recentMarks.value[0].universityId, 'STU-1');
    await h.fire('unmount');
});

test('expired QR 400 during preview revalidates context and restarts the reader when the window remains open', async () => {
    const h = fixture({ previewSpecialQr: async () => { throw new ApiError('Expired', 400, { message: 'QR expired' }); } });
    await h.fire('onShow'); await h.state.loadStatus(); await flush();
    const first = h.instances[0];
    await first.decode('expired-payload'); await flush();
    assert.equal(h.state.scanError.value, 'QR expired');
    assert.equal(first.cleared, true);
    assert.equal(h.instances.length, 2);
    assert.equal(h.instances[1].running, true);
    await h.fire('unmount');
});

for (const oldFails of [false, true]) {
    test(`I5 volunteer newer closed snapshot wins over older ${oldFails ? 'error' : 'open'} response`, async () => {
        const old = deferred(), fresh = deferred(); let calls = 0;
        const h = fixture({ getVolunteerSpecialStatus: () => (++calls === 1 ? old.promise : fresh.promise) });
        await h.fire('onShow');
        const a = h.state.loadStatus(), b = h.state.loadStatus();
        fresh.resolve(snapshot(false, 7)); await b;
        if (oldFails) old.reject(new Error('old error')); else old.resolve(snapshot(true, 1));
        await a; await flush();
        assert.equal(h.state.windowOpen.value, false);
        assert.equal(h.state.totalMarked.value, 7);
        assert.equal(h.state.phase.value, 'ready');
        await h.fire('unmount');
    });
}

test('I5 a successful mark requests a fresh status even while previous refresh is pending', async () => {
    const old = deferred(); let calls = 0;
    const h = fixture({ getVolunteerSpecialStatus: () => ++calls === 1 ? old.promise : Promise.resolve(snapshot(false, 9)) });
    await h.fire('onShow');
    const loading = h.state.loadStatus();
    h.state.applyScanResult({ status: 'MARKED' }); await flush();
    old.resolve(snapshot(true, 1)); await loading; await flush();
    assert.ok(calls >= 2);
    assert.equal(h.state.totalMarked.value, 9);
    assert.equal(h.state.windowOpen.value, false);
    await h.fire('unmount');
});
