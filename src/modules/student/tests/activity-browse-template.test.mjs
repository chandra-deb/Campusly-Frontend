import test from 'node:test';
import assert from 'node:assert/strict';
import { ref } from 'vue';
import { harness } from './social-harness.mjs';

function renderBrowse(items = []) {
    const discovery = {
        items: ref(items),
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
    assert.match(html, /All organizations/);
});

test('activity browse shows organization chips and an organization indicator on cards', async () => {
    const html = await renderBrowse([
        {
            id: 1, org_id: 2, org_name: 'Robotics Club', title: 'Robot Demo', type: 'GENERAL', status: 'PUBLISHED',
            start_date: '2026-11-20T09:00:00Z', end_date: '2026-11-20T11:00:00Z', has_waitlist: false,
        },
        {
            id: 2, org_id: 5, org_name: 'Student Union', title: 'Town Hall', type: 'GENERAL', status: 'PUBLISHED',
            start_date: '2026-11-21T09:00:00Z', end_date: '2026-11-21T11:00:00Z', has_waitlist: false,
        },
    ]);
    assert.match(html, /All organizations/);
    assert.match(html, /Robotics Club/);
    assert.match(html, /Student Union/);
    const roboticsChips = html.match(/>Robotics Club</g) ?? [];
    assert.ok(roboticsChips.length >= 2, 'organization appears as a filter chip and on its activity card');
});
