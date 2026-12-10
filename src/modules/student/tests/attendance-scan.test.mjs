import test from 'node:test';
import assert from 'node:assert/strict';
import { Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { effectScope } from 'vue';
import { pageHarness, flush } from '../../volunteer/tests/special-check-harness.mjs';
import { harness } from './social-harness.mjs';

const PAGE = 'src/modules/student/pages/attendance-scan.vue';
const CONFIRM_ROUTE = 'modules/student/pages/attendance-confirmation';
const SCAN_ROUTE = 'modules/student/pages/attendance-scan';

function fakeZoomFeature({ supported = true, min = 1, max = 4, step = 0.5, value = 1 } = {}, applied = []) {
    return {
        isSupported: () => supported,
        min: () => min,
        max: () => max,
        step: () => step,
        value: () => value,
        apply: async (next) => { applied.push(next); },
    };
}

function scannerDouble(
    instances,
    failStart = false,
    zoomFeature = fakeZoomFeature({ supported: false }),
    trackSettings = { width: 2560, height: 1440 },
) {
    return {
        Html5QrcodeSupportedFormats: { QR_CODE: Html5QrcodeSupportedFormats.QR_CODE },
        Html5Qrcode: class {
            constructor(id, config) {
                this.id = id;
                this.config = config;
                this.started = false;
                this.stops = 0;
                this.clears = 0;
                instances.push(this);
            }
            async start(camera, config) {
                this.cameraConfig = camera;
                this.scanConfig = config;
                if (failStart) throw new Error('permission denied');
                this.started = true;
            }
            getRunningTrackCameraCapabilities() {
                return { zoomFeature: () => zoomFeature };
            }
            getRunningTrackSettings() {
                return trackSettings;
            }
            async stop() { this.stops++; }
            clear() { this.clears++; }
        },
    };
}

function fixture({ failStart = false, zoomFeature, trackSettings } = {}) {
    const instances = [];
    const h = pageHarness(PAGE, {
        'html5-qrcode': scannerDouble(instances, failStart, zoomFeature, trackSettings),
        '@/app/routes/app-routes': {
            APP_ROUTES: { STUDENT_ATTENDANCE_CONFIRMATION: CONFIRM_ROUTE },
            toPageUrl: route => `/pages/${route}`,
        },
    });
    return { h, instances };
}

async function openScanner(h) {
    await h.fire('mount');
    await h.fire('onShow');
}

test('scanning a volunteer QR redirects to the confirmation page with its exact params', async () => {
    const { h } = fixture();
    let url = '';
    h.uni.redirectTo = ({ url: target }) => { url = target; };
    await openScanner(h);
    await h.state.handleScan('https://campus.example/a?t=v&w=12&v=34&k=abc123');
    assert.equal(url, `/pages/${CONFIRM_ROUTE}?t=v&w=12&v=34&k=abc123`);
    await h.fire('unmount');
});

test('a decoded QR that is not an attendance link is reported without navigating', async () => {
    const { h } = fixture();
    let url = '';
    h.uni.redirectTo = ({ url: target }) => { url = target; };
    await openScanner(h);
    await h.state.handleScan('https://example.com/profile?id=9');
    assert.equal(url, '');
    assert.match(h.state.scanError.value, /attendance/i);
    assert.equal(h.state.handled.value, false);
    await h.fire('unmount');
});

test('a second decode after a successful scan cannot mark attendance twice', async () => {
    const { h } = fixture();
    let redirects = 0;
    h.uni.redirectTo = () => { redirects++; };
    await openScanner(h);
    await h.state.handleScan('/a?t=v&w=1&v=2&k=tok');
    await h.state.handleScan('/a?t=v&w=1&v=2&k=tok');
    assert.equal(redirects, 1);
    await h.fire('unmount');
});

test('camera starts on show, stops on hide and is released on unmount', async () => {
    const { h, instances } = fixture();
    await openScanner(h);
    assert.equal(instances.length, 1);
    assert.equal(instances[0].id, 'attendance-qr-reader');
    assert.equal(instances[0].started, true);
    await h.fire('onHide');
    assert.equal(instances[0].stops, 1);
    await h.fire('onShow');
    assert.equal(instances.length, 2);
    assert.equal(instances[1].started, true);
    await h.fire('unmount');
    assert.equal(instances[1].stops, 1);
    assert.equal(instances[1].clears, 1);
});

test('camera is tuned for QR-only, high-resolution, continuous-focus decoding', async () => {
    const { h, instances } = fixture();
    await openScanner(h);
    const instance = instances[0];
    assert.deepEqual(instance.config.formatsToSupport, [Html5QrcodeSupportedFormats.QR_CODE]);
    assert.equal(instance.config.verbose, false);
    assert.deepEqual(instance.cameraConfig, { facingMode: 'environment' });
    assert.equal(instance.scanConfig.fps, 15);
    assert.equal(instance.scanConfig.disableFlip, true);
    // videoConstraints replaces the camera config, so the rear camera must be
    // present here too — otherwise we would silently scan with the front one.
    assert.deepEqual(instance.scanConfig.videoConstraints, {
        facingMode: { ideal: 'environment' },
        width: { ideal: 3840 },
        height: { ideal: 2160 },
        focusMode: { ideal: 'continuous' },
    });
    assert.equal(instance.scanConfig.qrbox, undefined);
    assert.equal(instance.scanConfig.frameRate, undefined); // decode fps stays 15
    await h.fire('unmount');
});

test('zoom control is hidden when the device does not support camera zoom', async () => {
    const { h } = fixture({ zoomFeature: fakeZoomFeature({ supported: false }) });
    await openScanner(h);
    assert.equal(h.state.zoomSupported.value, false);
    await h.fire('unmount');
});

test('zoom buttons take fixed 0.5 steps, clamp at the device range and reset', async () => {
    const applied = [];
    // The device reports a 1x step — the buttons still move by a predictable 0.5.
    const zoom = fakeZoomFeature({ supported: true, min: 1, max: 2, step: 1, value: 1 }, applied);
    const { h } = fixture({ zoomFeature: zoom });
    await openScanner(h);
    assert.equal(h.state.zoomSupported.value, true);
    assert.equal(h.state.zoomMin.value, 1);
    assert.equal(h.state.zoomMax.value, 2);

    await h.state.changeZoom(1);
    assert.equal(h.state.zoomFactor.value, 1.5);
    await h.state.changeZoom(1);
    assert.equal(h.state.zoomFactor.value, 2);
    // Already at max: no extra write.
    await h.state.changeZoom(1);
    assert.deepEqual(applied, [1.5, 2]);

    await h.state.changeZoom(-1);
    assert.equal(h.state.zoomFactor.value, 1.5);
    await h.state.applyZoom(h.state.zoomMin.value); // Reset
    assert.equal(h.state.zoomFactor.value, 1);

    await h.fire('unmount');
    assert.equal(h.state.zoomSupported.value, false);
    assert.equal(h.state.zoomFactor.value, 1);
});

test('zoom pill puts the reset icon above the step buttons', async () => {
    const zoom = fakeZoomFeature({ supported: true, min: 1, max: 2, value: 1 });
    const { h } = fixture({ zoomFeature: zoom });
    await openScanner(h);

    const html = await h.html();
    const pill = html.slice(html.indexOf('zoom-control'), html.indexOf('zoom-control') + 1600);
    assert.match(pill, /data-name="reload"/);
    assert.ok(pill.indexOf('Reset zoom') < pill.indexOf('Zoom out'));
    assert.ok(pill.indexOf('Zoom out') < pill.indexOf('Zoom in'));
    await h.fire('unmount');
});

test('a device-rejected zoom leaves the last confirmed factor unchanged', async () => {
    const zoom = fakeZoomFeature({ supported: true, min: 1, max: 3, step: 0.5, value: 1 });
    zoom.apply = async () => { throw new Error('level unsupported'); };
    const { h } = fixture({ zoomFeature: zoom });
    await openScanner(h);

    await h.state.changeZoom(1);
    assert.equal(h.state.zoomFactor.value, 1);
    await h.fire('unmount');
});

test('pinch gesture maps the distance ratio onto clamped zoom factors', async () => {
    const applied = [];
    const zoom = fakeZoomFeature({ supported: true, min: 1, max: 3, step: 0.5, value: 1 }, applied);
    const { h } = fixture({ zoomFeature: zoom });
    await openScanner(h);

    assert.equal(h.state.zoomFromPinch(1, 1.8), 1.8);
    assert.equal(h.state.zoomFromPinch(1, 0), 1);

    const touches = distance => [{ clientX: 0, clientY: 0 }, { clientX: distance, clientY: 0 }];
    h.state.onTouchStart({ touches: touches(100) });
    await h.state.onTouchMove({ touches: touches(200) });
    assert.equal(h.state.zoomFactor.value, 2);
    h.state.onTouchEnd({ touches: [] });

    await h.state.applyZoom(10); // clamped by the device range
    assert.equal(h.state.zoomFactor.value, 3);
    await h.fire('unmount');
});

test('double tap toggles between default and last zoom factor', async () => {
    const applied = [];
    const zoom = fakeZoomFeature({ supported: true, min: 1, max: 4, step: 0.5, value: 1 }, applied);
    const { h } = fixture({ zoomFeature: zoom });
    await openScanner(h);

    await h.state.applyZoom(2.5);
    const oneFinger = [{ clientX: 100, clientY: 100 }];
    h.state.onTouchStart({ touches: oneFinger });
    h.state.onTouchStart({ touches: oneFinger }); // second tap within 300ms
    await flush();
    assert.equal(h.state.zoomFactor.value, 1);

    h.state.onTouchStart({ touches: oneFinger });
    h.state.onTouchStart({ touches: oneFinger });
    await flush();
    assert.equal(h.state.zoomFactor.value, 2.5);
    await h.fire('unmount');
});

test('native pull-to-refresh is disabled only while the scanner is visible', async () => {
    const toggles = [];
    globalThis.document = {
        documentElement: { classList: { toggle: (name, active) => toggles.push([name, active]) } },
    };
    try {
        const { h } = fixture();
        await openScanner(h);
        assert.deepEqual(toggles[0], ['attendance-scan-no-pull', true]);

        await h.fire('onHide');
        assert.deepEqual(toggles[1], ['attendance-scan-no-pull', false]);
        await h.fire('onShow');
        assert.deepEqual(toggles[2], ['attendance-scan-no-pull', true]);

        await h.fire('unmount');
        assert.deepEqual(toggles[3], ['attendance-scan-no-pull', false]);
    } finally {
        delete globalThis.document;
    }
});

test('resolution chip shows the negotiated camera resolution', async () => {
    const { h } = fixture({ trackSettings: { width: 1280, height: 720 } });
    await openScanner(h);
    assert.equal(h.state.actualResolution.value, '1280×720');
    await h.fire('unmount');
    assert.equal(h.state.actualResolution.value, '');
});

test('resolution chip stays hidden when the browser reports no dimensions', async () => {
    const { h } = fixture({ trackSettings: {} });
    await openScanner(h);
    assert.equal(h.state.actualResolution.value, '');
    await h.fire('unmount');
});

test('Back leaves the scanner for Home and stops the camera immediately', async () => {
    const instances = [];
    const relaunches = [];
    const h = pageHarness(PAGE, {
        'html5-qrcode': scannerDouble(instances),
        '@/app/routes/app-routes': {
            APP_ROUTES: { STUDENT_ATTENDANCE_CONFIRMATION: CONFIRM_ROUTE, STUDENT_HOME: 'modules/student/pages/home' },
            toPageUrl: route => `/pages/${route}`,
        },
        uni: {
            reLaunch: ({ url }) => relaunches.push(url),
            navigateBack() { throw new Error('must not rely on the page stack'); },
            redirectTo() {}, showToast() {},
        },
    });
    await openScanner(h);
    assert.equal(instances.length, 1);

    h.state.goBack();
    await flush();
    // Camera is released before the navigation settles.
    assert.equal(instances[0].stops, 1);
    assert.deepEqual(relaunches, ['/pages/modules/student/pages/home']);

    // A lifecycle re-show during the transition must not start a fresh reader.
    await h.fire('onHide');
    await h.fire('onShow');
    assert.equal(instances.length, 1);
    await h.fire('unmount');
});

test('repeated Back taps cannot navigate twice', async () => {
    const relaunches = [];
    const h = pageHarness(PAGE, {
        'html5-qrcode': scannerDouble([]),
        '@/app/routes/app-routes': {
            APP_ROUTES: { STUDENT_ATTENDANCE_CONFIRMATION: CONFIRM_ROUTE, STUDENT_HOME: 'modules/student/pages/home' },
            toPageUrl: route => `/pages/${route}`,
        },
        uni: { reLaunch: ({ url }) => relaunches.push(url), navigateBack() {}, redirectTo() {}, showToast() {} },
    });
    await openScanner(h);
    h.state.goBack();
    h.state.goBack();
    assert.equal(relaunches.length, 1);
    await h.fire('unmount');
});

test('camera failure shows a retry path and does not mark attendance', async () => {
    const { h } = fixture({ failStart: true });
    let url = '';
    h.uni.redirectTo = ({ url: target }) => { url = target; };
    await openScanner(h);
    await flush();
    assert.equal(h.state.cameraError.value, true);
    assert.equal(url, '');
    const html = await h.html();
    assert.match(html, /Camera unavailable/);
    assert.match(html, /Retry/);
    await h.fire('unmount');
});

test('home scan button opens the in-app scanner instead of the coming-soon toast', () => {
    let url = '';
    const h = harness({
        '../composables/use-activity-discovery': { useActivityDiscovery: () => ({
            preview: { value: [] }, loading: { value: false }, error: { value: '' }, now: { value: 0 },
            load: async () => {}, setVisible: () => {},
        }) },
        '@/modules/writing/composables/use-writing-feed': { useWritingFeed: () => ({
            items: { value: [] }, loading: { value: false }, error: { value: null },
            hasMore: { value: false }, refreshError: { value: null }, load: async () => {}, reset: () => {},
        }) },
        '@/modules/writing/composables/use-writing-access': { useWritingAccess: () => ({
            config: { value: null }, loading: { value: false }, error: { value: '' },
            enabled: { value: false }, canCompose: { value: false }, load: async () => {},
        }) },
        '@/modules/writing/composables/use-post-interactions': { usePostInteractions: () => ({
            canLike: { value: false }, pending: { value: {} }, errors: { value: {} },
        }) },
        '@/app/core/services/president-shortcut.service': { hasPresidentShortcut: () => false },
        '@/app/store/auth.store': { useAuthStore: () => ({ user: { value: { name: 'Student' } } }) },
        '@/modules/writing/components/post-composer-modal.vue': { default: { setup: () => () => null } },
        '@/app/routes/app-routes': {
            APP_ROUTES: { STUDENT_ATTENDANCE_SCAN: SCAN_ROUTE, STUDENT_ACTIVITY_BROWSE: 'browse', MY_WRITING: 'writing' },
            toPageUrl: route => `/pages/${route}`,
        },
    });
    const scope = effectScope();
    globalThis.uni = {
        navigateTo: ({ url: target }) => { url = target; },
        showToast: () => { throw new Error('scan button must not show Coming soon'); },
        pageScrollTo() {}, stopPullDownRefresh() {}, redirectTo() {},
    };
    try {
        const s = scope.run(() => h.setup('modules/student/pages/home.vue'));
        s.openAttendanceScanner();
        assert.equal(url, `/pages/${SCAN_ROUTE}`);
    } finally {
        scope.stop();
        delete globalThis.uni;
    }
});

test('home scan button on APP-PLUS launches native scan directly and navigates straight to confirmation', async () => {
    const navigated = [];
    const scanCalls = [];
    globalThis.plus = {};
    const h = harness({
        '../composables/use-activity-discovery': { useActivityDiscovery: () => ({
            preview: { value: [] }, loading: { value: false }, error: { value: '' }, now: { value: 0 },
            load: async () => {}, setVisible: () => {},
        }) },
        '@/modules/writing/composables/use-writing-feed': { useWritingFeed: () => ({
            items: { value: [] }, loading: { value: false }, error: { value: null },
            hasMore: { value: false }, refreshError: { value: null }, load: async () => {}, reset: () => {},
        }) },
        '@/modules/writing/composables/use-writing-access': { useWritingAccess: () => ({
            config: { value: null }, loading: { value: false }, error: { value: '' },
            enabled: { value: false }, canCompose: { value: false }, load: async () => {},
        }) },
        '@/modules/writing/composables/use-post-interactions': { usePostInteractions: () => ({
            canLike: { value: false }, pending: { value: {} }, errors: { value: {} },
        }) },
        '@/app/core/services/president-shortcut.service': { hasPresidentShortcut: () => false },
        '@/app/store/auth.store': { useAuthStore: () => ({ user: { value: { name: 'Student' } } }) },
        '@/modules/writing/components/post-composer-modal.vue': { default: { setup: () => () => null } },
        '@/app/core/services/native-scanner.service': {
            scanQrCode: async () => {
                scanCalls.push('called');
                return { status: 'success', text: 'https://ncams.tech/a?t=v&w=12&v=34&k=abc123' };
            },
        },
        '@/app/routes/app-routes': {
            APP_ROUTES: {
                STUDENT_ATTENDANCE_SCAN: SCAN_ROUTE,
                STUDENT_ATTENDANCE_CONFIRMATION: CONFIRM_ROUTE,
                STUDENT_ACTIVITY_BROWSE: 'browse',
                MY_WRITING: 'writing',
            },
            toPageUrl: route => `/pages/${route}`,
        },
    });
    const scope = effectScope();
    globalThis.uni = {
        navigateTo: ({ url: target }) => { navigated.push(target); },
        showToast: () => {},
        pageScrollTo() {}, stopPullDownRefresh() {}, redirectTo() {},
    };
    try {
        const s = scope.run(() => h.setup('modules/student/pages/home.vue'));
        await s.openAttendanceScanner();
        assert.equal(scanCalls.length, 1);
        assert.deepEqual(navigated, [`/pages/${CONFIRM_ROUTE}?t=v&w=12&v=34&k=abc123`]);
    } finally {
        scope.stop();
        delete globalThis.uni;
        delete globalThis.plus;
    }
});
