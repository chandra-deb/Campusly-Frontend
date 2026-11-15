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
    });
    return createHarness.render('modules/student/pages/activity-browse.vue');
}

test('activity browse filters upcoming and ongoing activities without archive or TBA views', async () => {
    const html = await renderBrowse();
    assert.match(html, />Upcoming</);
    assert.match(html, />Ongoing</);
    assert.match(html, />All</);
    assert.match(html, />General</);
    assert.match(html, />Workshop</);
    assert.match(html, />Competition</);
    assert.doesNotMatch(html, />Past</);
    assert.doesNotMatch(html, /Dates TBA/);
    assert.doesNotMatch(html, />Seminar</);
    assert.doesNotMatch(html, />Volunteer</);
});
