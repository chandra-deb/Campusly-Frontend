import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDiscoveryActivities } from './activity-discovery-loader.ts';
test('discovery exhausts published and completed even when server caps pages, deduplicating IDs', async () => {
    const calls = [];
    const result = await loadDiscoveryActivities(async p => { calls.push(p); return p.skip === 0 ? [{ id: p.status === 'PUBLISHED' ? 1 : 2 }] : []; });
    assert.deepEqual(result.map(x => x.id), [1, 2]);
    assert.deepEqual(calls.map(x => [x.status, x.skip]), [['PUBLISHED', 0], ['PUBLISHED', 1], ['COMPLETED', 0], ['COMPLETED', 1]]);
});
test('repeated pages, malformed responses and mid-page errors cannot become complete archives', async () => {
    await assert.rejects(loadDiscoveryActivities(async () => [{ id: 1 }]), /pagination/);
    await assert.rejects(loadDiscoveryActivities(async () => null), /response/);
    await assert.rejects(loadDiscoveryActivities(async p => { if (p.skip) throw Error('network'); return [{ id: 1 }]; }), /network/);
});
test('a partially overlapping discovery page fails closed rather than claiming completeness', async () => {
    await assert.rejects(loadDiscoveryActivities(async p => p.skip === 0 ? [{ id: 1 }, { id: 2 }] : p.skip === 2 ? [{ id: 2 }, { id: 3 }] : []), /pagination/);
});
