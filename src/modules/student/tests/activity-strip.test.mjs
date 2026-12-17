import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './social-harness.mjs';

const activity = {
    id: 7,
    org_id: 1,
    org_name: 'Robotics Club',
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
const now = Date.parse('2026-11-16T09:00:00');
const render = (activities, extra = {}) => harness().render('modules/student/components/activity-strip.vue', {
    activities, loading: false, error: '', now, ...extra,
});

test('activity strip presents compact date, type, capacity and an honest registration badge', async () => {
    const html = await render([activity]);
    assert.match(html, /Upcoming &amp; ongoing/);
    assert.match(html, /All activities/);
    assert.match(html, /NOV 18 · WED/);
    assert.match(html, /Design after hours/);
    assert.match(html, /Robotics Club/);
    assert.match(html, /Workshop · 30 places/);
    assert.match(html, /View registration details/);
});

test('activity strip reports unlimited capacity and closed registration without inventing places', async () => {
    const html = await render([{ ...activity, max_participants: null, registration_close: '2026-11-10T00:00:00' }]);
    assert.match(html, /Workshop · Unlimited places/);
    assert.match(html, /Registration closed/);
});

test('activity strip keeps its heading and explains when nothing is coming up', async () => {
    const html = await render([]);
    assert.match(html, /Upcoming &amp; ongoing/);
    assert.match(html, /No upcoming activities/);
});
