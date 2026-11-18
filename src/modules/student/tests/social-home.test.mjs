import test from 'node:test';
import assert from 'node:assert/strict';
import { ref, effectScope } from 'vue';
import { harness } from './social-harness.mjs';
function home(api, discovery = async () => []) {
    return harness({ '@/app/data/repositories/student-activities.repository': { getPublishedActivities: async () => [] }, '@/app/data/api/writing': api, '@/app/data/repositories/activity-discovery.repository': { getDiscoveryActivities: discovery }, '@/app/store/auth.store': { useAuthStore: () => ({ user: ref({ user_type: 'STUDENT', name: 'Student' }) }) }, '@/app/core/services/president-shortcut.service': { hasPresidentShortcut: () => true }, '../composables/use-president-shortcut-tab': { usePresidentShortcutTab: () => ({ isVisible: ref(true), refresh: async () => {} }) } });
}
test('Home loads posts despite activity failure and disables entries on config failure without claiming empty feed', async () => {
    const h = home({ getWritingConfig: async () => ({ enabled: true }), getPosts: async () => ({ items: [{ id: 1 }], has_more: false, next_cursor: null }) }, async () => { throw Error('Activities offline'); });
    const scope = effectScope(); globalThis.uni = { pageScrollTo() {}, stopPullDownRefresh() {} };
    try {
        const s = scope.run(() => h.setup('modules/student/pages/activity-list.vue'));
        await h.hooks.onShow[0]();
        assert.equal(s.feed.items.value.length, 1); assert.match(s.discovery.error.value, /offline/); assert.equal(s.access.canCompose.value, true);
    } finally { scope.stop(); delete globalThis.uni; }
});
test('disabled writing preserves independent activity discovery and makes no post request', async () => {
    let posts = 0;
    const h = home({ getWritingConfig: async () => ({ enabled: false }), getPosts: async () => { posts++; } }, async () => [{ id: 3, status: 'PUBLISHED', start_date: '2099-01-01T00:00:00Z' }]);
    const scope = effectScope(); globalThis.uni = { pageScrollTo() {}, stopPullDownRefresh() {} };
    try { const s = scope.run(() => h.setup('modules/student/pages/activity-list.vue')); await h.hooks.onShow[0](); assert.equal(posts, 0); assert.equal(s.discovery.preview.value.length, 1); assert.equal(s.access.canCompose.value, false); }
    finally { scope.stop(); delete globalThis.uni; }
});
