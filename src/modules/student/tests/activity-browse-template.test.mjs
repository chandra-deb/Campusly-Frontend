import test from 'node:test';
import assert from 'node:assert/strict';
import { ref } from 'vue';
import { harness } from './social-harness.mjs';

function renderBrowse() {
    const discovery = {
        items: ref([]),
        loading: ref(false),
        error: ref(''),
        now: ref(Date.parse('2026-11-16T09:00:00')),
        load: async () => {},
        setVisible: () => {},
    };
    const createHarness = harness({
        '../composables/use-activity-discovery': { useActivityDiscovery: () => discovery },
        // The page asks for the president shortcut during setup; storage is an
        // environment concern for this template test, so stub the service the
        // same way social-home.test.mjs does.
        '@/app/core/services/president-shortcut.service': { hasPresidentShortcut: () => false },
        '../composables/use-president-shortcut-tab': { usePresidentShortcutTab: () => ({ isVisible: ref(false), refresh: async () => {} }) },
    });
    return createHarness.render('modules/student/pages/activity-browse.vue');
}

test('activity browse offers upcoming, ongoing and past buckets with the standard type chips', async () => {
    const html = await renderBrowse();
    assert.match(html, />Upcoming</);
    assert.match(html, />Ongoing</);
    assert.match(html, />Past</);
    assert.match(html, />All</);
    assert.match(html, />General</);
    assert.match(html, />Workshop</);
    assert.match(html, />Competition</);
    assert.doesNotMatch(html, /Dates TBA/);
    assert.doesNotMatch(html, />Seminar</);
    assert.doesNotMatch(html, />Volunteer</);
});
