import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, deferred, flush, pageHarness } from './special-check-harness.mjs';

const path = 'src/modules/volunteer/pages/special-check-scan.vue';
const RAW = '456:789:UNCHANGED';
const snapshot = (open = true, count = 0) => ({
    activityTitle: 'Activity', totalMarked: count, windowOpen: open, isOnShift: true,
});

function eligible(over = {}) {
    return {
        status: 'ELIGIBLE',
        message: 'Jane Doe can be marked special for this activity.',
        student: { studentId: 456, universityId: 'STU-1', name: 'Jane Doe', department: 'CS', year: 3 },
        method: 'PREVIEW',
        markedAt: '',
        markedByName: null,
        ...over,
    };
}

function markedResult() {
    return {
        status: 'MARKED',
        message: 'Marked',
        student: { studentId: 456, universityId: 'STU-1', name: 'Jane Doe', department: 'CS', year: 3 },
        method: 'QR_SCAN',
        markedAt: '2026-11-16T15:02:11Z',
        markedByName: null,
    };
}

function fixture(api = {}, options = {}) {
    const instances = [], scanPosts = [], previewCalls = [];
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
            this.running = false;
        }
        clear() { assert.equal(this.running, false); this.cleared = true; }
    }
    const h = pageHarness(path, {
        'html5-qrcode': { Html5Qrcode: Scanner },
        '@/app/data/api/special-checks.api': {
            getVolunteerSpecialStatus: async () => snapshot(),
            previewSpecialQr: async (id, payload) => { previewCalls.push({ id, payload }); return eligible(); },
            scanSpecialQr: async (id, payload) => { scanPosts.push({ id, payload }); return markedResult(); },
            ...api,
        },
    });
    h.state.activityId.value = 789;
    void h.fire('mount');
    return { ...h, instances, scanPosts, previewCalls };
}

async function ready(h) {
    await h.fire('onShow');
    await h.state.loadStatus();
    await flush();
}

test('decoding resolves the student first, stops the scanner, and opens the shared confirm modal without marking', async () => {
    const h = fixture();
    await ready(h);
    const first = h.instances[0];

    await first.decode(RAW);
    await flush();

    assert.deepEqual(h.previewCalls, [{ id: 789, payload: RAW }], 'preview receives the raw payload verbatim');
    assert.equal(h.scanPosts.length, 0, 'no mark before the volunteer confirms');
    assert.equal(h.state.showMarkConfirm.value, true);
    assert.equal(h.state.manualTarget.value.studentId, 456);
    assert.equal(h.state.scanPayload.value, RAW);
    assert.equal(first.running, false, 'scanner released while the ask popup is open');
    assert.equal(h.instances.length, 1, 'no replacement reader while the modal is open');

    const html = await h.html();
    assert.match(html, /Jane Doe/);
    assert.match(html, /STU-1/);
    await h.fire('unmount');
});

test('confirming a scanned student posts the original raw payload and records the mark', async () => {
    const h = fixture();
    await ready(h);
    await h.instances[0].decode(RAW);
    await flush();

    await h.state.confirmMark();
    await flush();

    assert.deepEqual(h.scanPosts, [{ id: 789, payload: RAW }], 'the exact decoded text is posted on confirm');
    assert.equal(h.state.showMarkConfirm.value, false);
    assert.equal(h.state.recentMarks.value.length, 1);
    assert.equal(h.state.recentMarks.value[0].universityId, 'STU-1');
    await h.fire('unmount');
});

test('cancelling the ask popup records no mark and restarts the scanner', async () => {
    const h = fixture();
    await ready(h);
    await h.instances[0].decode(RAW);
    await flush();

    await h.state.cancelMark();
    await flush();

    assert.equal(h.state.showMarkConfirm.value, false);
    assert.equal(h.scanPosts.length, 0);
    assert.equal(h.instances.length, 2, 'a fresh reader resumes scanning');
    assert.equal(h.instances[1].running, true);
    await h.fire('unmount');
});

test('an already-marked preview shows the original mark time and cannot be marked again', async () => {
    const h = fixture({
        previewSpecialQr: async () => eligible({
            status: 'ALREADY_MARKED',
            markedAt: '2026-11-16T15:02:11Z',
            markedByName: 'Alice',
        }),
    });
    await ready(h);
    await h.instances[0].decode(RAW);
    await flush();

    assert.equal(h.state.alreadyMarkedAt.value, '2026-11-16T15:02:11Z');
    const html = await h.html();
    assert.match(html, /Already marked at/);

    await h.state.confirmMark();
    assert.equal(h.scanPosts.length, 0, 'no second mark for an already-marked student');
    await h.fire('unmount');
});

test('a preview 400 surfaces the server message verbatim and restarts the reader', async () => {
    const h = fixture({
        previewSpecialQr: async () => { throw new ApiError('Expired', 400, { message: 'QR expired' }); },
    });
    await ready(h);
    const first = h.instances[0];

    await first.decode('expired-payload');
    await flush();

    assert.equal(h.state.scanError.value, 'QR expired');
    assert.equal(h.state.showMarkConfirm.value, false);
    assert.equal(h.scanPosts.length, 0);
    assert.equal(first.cleared, true);
    assert.equal(h.instances.length, 2);
    assert.equal(h.instances[1].running, true);
    await h.fire('unmount');
});

test('a failed confirm keeps the ask popup open with a retryable error', async () => {
    const h = fixture({
        scanSpecialQr: async () => { throw new Error('Offline'); },
    });
    await ready(h);
    await h.instances[0].decode(RAW);
    await flush();

    await h.state.confirmMark();
    await flush();

    assert.equal(h.state.markError.value, 'Could not mark Special. Please try again.');
    assert.equal(h.state.showMarkConfirm.value, true);
    assert.equal(h.state.recentMarks.value.length, 0);
    await h.fire('unmount');
});

test('a preview response arriving after hide cannot open the modal or mark', async () => {
    const pending = deferred();
    const h = fixture({ previewSpecialQr: () => pending.promise });
    await ready(h);
    const decoding = h.instances[0].decode(RAW);
    await h.fire('onHide');

    pending.resolve(eligible());
    await decoding;
    await flush();

    assert.equal(h.state.showMarkConfirm.value, false);
    assert.equal(h.scanPosts.length, 0);
    await h.fire('unmount');
});
