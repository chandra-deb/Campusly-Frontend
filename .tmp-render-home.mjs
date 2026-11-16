import { createSSRApp, h, ref } from 'vue';
import { renderToString } from '@vue/server-renderer';
import { readFileSync, writeFileSync } from 'node:fs';
import { harness } from '/home/chandra/Projects/cams-h5/src/modules/student/tests/social-harness.mjs';

const activity = {
    id: 7, org_id: 1, title: 'Design after hours', type: 'WORKSHOP', status: 'PUBLISHED',
    start_date: '2026-11-18T12:00:00', end_date: '2026-11-18T14:00:00',
    max_participants: 30, current_participants: 12, has_waitlist: false,
    registration_open: '2026-11-01T00:00:00', registration_close: '2026-12-01T00:00:00',
};
const post = {
    id: 1,
    excerpt: 'I almost didn’t go. I walked into the workshop knowing nobody. An hour later, we were arguing about the best way to build a paper bridge. Sometimes showing up is the hardest part.',
    body_char_count: 600,
    is_anonymous: false,
    author: { student_id: 2, name: 'Aisha M.' },
    activities: [{ activity_id: 7, title: 'Design after hours', unavailable: false }],
    published_at: '2026-11-15T09:00:00Z',
    edited_at: null,
    like_count: 24,
    read_count: 128,
    comment_count: 6,
    viewer: { has_liked: false },
};
const discovery = {
    preview: ref([activity, { ...activity, id: 8, title: 'Campus open mic', type: 'GENERAL', start_date: '2026-11-20T18:00:00', max_participants: 80 }]),
    loading: ref(false), error: ref(''), now: ref(Date.parse('2026-11-16T09:00:00')),
    load: async () => {}, setVisible: () => {},
};
const feed = {
    items: ref([post]), loading: ref(false), error: ref(null), hasMore: ref(false), refreshError: ref(null),
    load: async () => {}, reset: () => {},
};
const access = {
    config: ref({ enabled: true }), loading: ref(false), error: ref(''), enabled: ref(true), canCompose: ref(true),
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
    '@/app/store/auth.store': { useAuthStore: () => ({ user: ref({ name: 'Aisha M.', user_type: 'STUDENT' }) }) },
});
const Page = createHarness.load('modules/student/pages/activity-list.vue').default;
const app = createSSRApp({ render: () => h(Page) });
app.component('up-icon', { props: ['name', 'color', 'size'], setup: () => () => null });
app.component('up-tabbar', { setup: (_, { slots }) => () => h('div', { class: 'tabbar' }, slots.default?.()) });
app.component('up-tabbar-item', { props: ['text'], setup: (props) => () => h('span', { style: 'margin:0 16px;font-size:11px;color:#777' }, props.text) });
app.component('scroll-view', { setup: (_, { slots }) => () => h('scroll-view', { class: 'scroll-view' }, slots.default?.()) });
let body = await renderToString(app);
body = body.replace(/<view/g, '<uni-view').replace(/<\/view>/g, '</uni-view>')
    .replace(/<text/g, '<uni-text').replace(/<\/text>/g, '</uni-text>')
    .replace(/<button/g, '<uni-button').replace(/<\/button>/g, '</uni-button>')
    .replace(/<scroll-view/g, '<uni-scroll-view').replace(/<\/scroll-view>/g, '</uni-scroll-view>')
    .replace(/<image/g, '<uni-image').replace(/<\/image>/g, '</uni-image>');

const cssFiles = [
    'dist/build/h5/assets/uni.35e10f27.css',
    'dist/build/h5/assets/activity-list-CyiNssmo.css',
    'dist/build/h5/assets/post-card-DbkCUtDy.css',
    'dist/build/h5/assets/writing-empty-state-DKzkWODN.css',
    'dist/build/h5/assets/cursor-list-footer-CMUuiHY2.css',
];
let css = cssFiles.map(file => readFileSync(`/home/chandra/Projects/cams-h5/${file}`, 'utf8')).join('\n');
css = css.replace(/\[data-v-[^\]]*\]/g, '');
css = css.replace(/(-?\d*\.?\d+)rpx/g, (_, value) => `${Number(value) * 0.52}px`);
const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
html,body{margin:0;padding:0;background:#e9e9e9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
body{display:flex;justify-content:center}
uni-page-body{width:390px;background:#f5f5f5}
uni-view{display:block}
uni-text{display:inline}
uni-button{position:relative;display:block;margin-left:auto;margin-right:auto;padding-left:14px;padding-right:14px;box-sizing:border-box;font-size:18px;text-align:center;text-decoration:none;line-height:2.55;border-radius:5px;overflow:hidden;color:#000;background-color:#f8f8f8;cursor:pointer;border:0}
uni-button::after{border:none}
uni-image{display:inline-block;overflow:hidden;position:relative;width:300px;height:225px}
uni-image img{width:100%;height:100%;object-fit:cover}
uni-scroll-view{display:block;width:100%}
</style>
<style>${css}</style>
</head><body><uni-page-body>${body}</uni-page-body></body></html>`;
writeFileSync('/tmp/opencode/home.html', html);
console.log('wrote /tmp/opencode/home.html');
