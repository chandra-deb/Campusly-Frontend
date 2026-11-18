import test from 'node:test';
import assert from 'node:assert/strict';
import { effectScope } from 'vue';
import { pageHarness, flush } from '../../volunteer/tests/special-check-harness.mjs';
import { harness } from './social-harness.mjs';

const PAGE = 'src/modules/student/pages/attendance-scan.vue';
const CONFIRM_ROUTE = 'modules/student/pages/attendance-confirmation';
const SCAN_ROUTE = 'modules/student/pages/attendance-scan';

function scannerDouble(instances, failStart = false) {
    return {
        Html5Qrcode: class {
            constructor(id) {
                this.id = id;
                this.started = false;
                this.stops = 0;
                this.clears = 0;
                instances.push(this);
            }
            async start() {
                if (failStart) throw new Error('permission denied');
                this.started = true;
            }
            async stop() { this.stops++; }
            clear() { this.clears++; }
        },
    };
}

function fixture({ failStart = false } = {}) {
    const instances = [];
    const h = pageHarness(PAGE, {
        'html5-qrcode': scannerDouble(instances, failStart),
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
        const s = scope.run(() => h.setup('modules/student/pages/activity-list.vue'));
        s.openAttendanceScanner();
        assert.equal(url, `/pages/${SCAN_ROUTE}`);
    } finally {
        scope.stop();
        delete globalThis.uni;
    }
});
