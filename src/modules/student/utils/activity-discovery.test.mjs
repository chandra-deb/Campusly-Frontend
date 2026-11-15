import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyActivity, sortActivities, activeActivityPreview, nextActivityBoundary } from './activity-discovery.ts';
const now = Date.parse('2026-11-15T12:00:00Z');
const activity = (patch = {}) => ({ id: 1, status: 'PUBLISHED', start_date: '2026-11-15T13:00:00Z', end_date: null, ...patch });
test('classification honors status precedence, invalid dates and exact elapsed boundaries', () => {
    for (const [patch, expected] of [
        [{}, 'upcoming'], [{ status: 'DRAFT' }, null], [{ status: 'CANCELLED' }, null],
        [{ status: 'COMPLETED', start_date: null }, 'past'], [{ start_date: null }, 'tba'],
        [{ start_date: 'bad' }, 'tba'], [{ end_date: 'bad' }, 'tba'],
        [{ end_date: '2026-11-15T11:00:00Z' }, 'tba'],
        [{ start_date: '2026-11-15T12:00:00Z' }, 'past'],
        [{ start_date: '2026-11-15T11:00:00Z', end_date: '2026-11-15T12:00:00Z' }, 'past'],
        [{ start_date: '2026-11-15T12:00:00Z', end_date: '2026-11-15T13:00:00Z' }, 'ongoing'],
        [{ start_date: '2026-11-15T20:00:00+08:00' }, 'past'],
    ]) assert.equal(classifyActivity(activity(patch), now), expected, JSON.stringify(patch));
});
test('preview sorts the complete set before capping six without mutating it', () => {
    const rows = Array.from({ length: 120 }, (_, i) => activity({ id: 120 - i, start_date: new Date(now + (120 - i) * 1000).toISOString() }));
    assert.deepEqual(activeActivityPreview(rows, now).map(x => x.id), [1, 2, 3, 4, 5, 6]);
    assert.equal(rows[0].id, 120);
    assert.equal(nextActivityBoundary(rows, now), now + 1000);
    assert.equal(nextActivityBoundary([activity({ status: 'CANCELLED' })], now), null);
});
test('preview includes upcoming and ongoing activities but excludes past and TBA activities', () => {
    const rows = [
        activity({ id: 4, start_date: '2026-11-15T11:00:00Z', end_date: '2026-11-15T13:00:00Z' }),
        activity({ id: 3, start_date: '2026-11-15T10:00:00Z', end_date: '2026-11-15T11:00:00Z' }),
        activity({ id: 2, start_date: '2026-11-15T14:00:00Z' }),
        activity({ id: 1, start_date: null }),
    ];
    assert.deepEqual(activeActivityPreview(rows, now).map(x => x.id), [4, 2]);
});
test('past descends by end/start and TBA is stable by ID', () => {
    assert.deepEqual(sortActivities([activity({ id: 2, start_date: null }), activity({ id: 1, start_date: null })], 'tba').map(x => x.id), [1, 2]);
    assert.deepEqual(sortActivities([activity({ id: 1, start_date: '2026-11-14T10:00:00Z' }), activity({ id: 2, start_date: '2026-11-14T11:00:00Z' })], 'past').map(x => x.id), [2, 1]);
});
