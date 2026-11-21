import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createSSRApp, h, ref } from 'vue';
import { renderToString } from '@vue/server-renderer';
import { harness } from './social-harness.mjs';

const activity = {
    id: 7,
    org_id: 1,
    title: 'Design after hours',
    type: 'WORKSHOP',
    status: 'PUBLISHED',
    start_date: '2026-11-18T12:00:00',
    end_date: '2026-11-18T14:00:00',
    max_participants: 30,
    current_participants: 12,
    has_waitlist: false,
    registration_open: '2026-11-01T00:00:00',
    registration_close: '2026-12-01T00:00:00',
};

test('activity list root can use the full available page width', () => {
    const source = readFileSync(fileURLToPath(new URL('../pages/home.vue', import.meta.url)), 'utf8');
    const rootStyle = source.match(/\.home-page\s*\{([^}]*)\}/)?.[1] ?? '';
    assert.match(rootStyle, /width\s*:\s*100%/);
    assert.doesNotMatch(rootStyle, /max-width\s*:/);
});

test('activity list feed typography uses shared design tokens at the app scale', () => {
    const source = readFileSync(fileURLToPath(new URL('../pages/home.vue', import.meta.url)), 'utf8');
    const style = source.match(/<style scoped lang="scss">([\s\S]*?)<\/style>/)?.[1] ?? '';
    assert.match(style, /\.post-card__preview\)[^{]*\{[^}]*font-size:\$body-lg-size/);
    assert.match(style, /\.timestamp\)[^{]*\{[^}]*font-size:\$label-bold-size/);
    assert.match(style, /\.post-card__activities button\)[^{]*\{[^}]*font-size:\$label-bold-size/);
    assert.match(style, /\.post-actions \.action\)[^{]*\{[^}]*font-size:\$label-bold-size/);
    assert.match(style, /\.post-card__meta\)[^{]*\{[^}]*font-size:\$body-md-size/);
    assert.match(style, /\.inline-state\s*\{[^}]*font-size:\$body-md-size/);
    assert.doesNotMatch(style, /font-size:\d+(?:\.\d+)?(?:px|rpx)/);
});

test('activity list gutter and card padding match the app rhythm', () => {
    const source = readFileSync(fileURLToPath(new URL('../pages/home.vue', import.meta.url)), 'utf8');
    const style = source.match(/<style scoped lang="scss">([\s\S]*?)<\/style>/)?.[1] ?? '';
    assert.match(style, /\.feed-list\s*\{[^}]*padding:0 32rpx/);
    assert.match(style, /\.post-card\)[^{]*\{[^}]*padding:32rpx/);
});

async function renderHome(canCompose = true, activities = [activity]) {
    const discovery = {
        preview: ref(activities), loading: ref(false), error: ref(''), now: ref(Date.parse('2026-11-16T09:00:00')),
        load: async () => {}, setVisible: () => {},
    };
    const feed = {
        items: ref([]), loading: ref(false), error: ref(null), hasMore: ref(false), refreshError: ref(null),
        load: async () => {}, reset: () => {},
    };
    const access = {
        config: ref({ enabled: true }), loading: ref(false), error: ref(''), enabled: ref(true), canCompose: ref(canCompose),
        load: async () => {}, reset: () => {},
    };
    const social = {
        canLike: ref(true), pending: ref({}), errors: ref({}),
        activity() {}, open() {}, profile() {}, like() {}, comment() {}, menu() {},
    };
    const createHarness = harness({
        '../composables/use-activity-discovery': { useActivityDiscovery: () => discovery },
        '@/modules/writing/composables/use-writing-feed': { useWritingFeed: () => feed },
        '@/modules/writing/composables/use-writing-access': { useWritingAccess: () => access },
        '@/modules/writing/composables/use-post-interactions': { usePostInteractions: () => social },
        '@/app/core/services/president-shortcut.service': { hasPresidentShortcut: () => false },
        '../composables/use-president-shortcut-tab': { usePresidentShortcutTab: () => ({ isVisible: ref(false), refresh: async () => {} }) },
        '@/app/store/auth.store': { useAuthStore: () => ({ user: ref({ name: 'Aisha M.', user_type: 'STUDENT' }) }) },
        '@/modules/writing/components/post-composer-modal.vue': { default: { setup: () => () => null } },
    });
    const Page = createHarness.load('modules/student/pages/home.vue').default;
    const app = createSSRApp({ render: () => h(Page) });
    app.component('up-icon', { props: ['name', 'color', 'size'], setup: () => () => null });
    app.component('up-tabbar', { setup: (_, { slots }) => () => h('div', null, slots.default?.()) });
    app.component('up-tabbar-item', { props: ['text'], setup: (props) => () => h('span', props.text) });
    app.component('scroll-view', { setup: (_, { slots }) => () => h('scroll-view', null, slots.default?.()) });
    app.component('SessionRetryBanner', { setup: () => () => null });
    return renderToString(app);
}

test('activity list composes the branded composer prompt, coming up strip and campus voices feed', async () => {
    const html = await renderHome();
    assert.match(html, /Your campus life, one tap away/);
    assert.match(html, /aria-label="Create a post"/);
    assert.match(html, /Any thoughts\?/);
    assert.match(html, /Upcoming &amp; ongoing/);
    assert.match(html, /Campus voices/);
    assert.match(html, /My writing/);
});

test('activity list hides the activity strip when there are no active activities', async () => {
    const html = await renderHome(true, []);
    assert.doesNotMatch(html, /Upcoming &amp; ongoing/);
    assert.doesNotMatch(html, /No upcoming activities right now/);
});
