import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../tests/social-harness.mjs';
const { load } = harness({ '@/app/data/repositories/activity-discovery.repository': { getDiscoveryActivities: async () => [] } });
test('independent activity refresh preserves rows on failure and ignores results after dispose', async () => {
    const { useActivityDiscovery } = load('modules/student/composables/use-activity-discovery.ts');
    let reject = false, resolve;
    const state = useActivityDiscovery(async () => { if (reject) throw Error('offline'); return [{ id: 1, status: 'PUBLISHED', start_date: '2099-01-01T00:00:00Z' }]; });
    await state.load(); reject = true; await state.load();
    assert.equal(state.items.value.length, 1); assert.match(state.error.value, /offline/);
    const late = useActivityDiscovery(() => new Promise(r => { resolve = r; }));
    const pending = late.load(); late.dispose(); resolve([{ id: 2 }]); await pending;
    assert.equal(late.items.value.length, 0); state.dispose();
});
test('visible state re-evaluates immediately after an event boundary', async () => {
    const { useActivityDiscovery } = load('modules/student/composables/use-activity-discovery.ts');
    const original = Date.now; let clock = Date.parse('2026-11-15T12:00:00Z'); Date.now = () => clock;
    const state = useActivityDiscovery(async () => [{ id: 1, status: 'PUBLISHED', start_date: '2026-11-15T13:00:00Z' }]);
    try { await state.load(); state.setVisible(true); assert.equal(state.preview.value.length, 1); state.setVisible(false); clock += 3600000; state.setVisible(true); assert.equal(state.preview.value.length, 0); }
    finally { state.dispose(); Date.now = original; }
});
