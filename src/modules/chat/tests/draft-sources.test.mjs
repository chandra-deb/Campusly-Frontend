import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';

const { load } = harness();
const { normalizeDraftSources } = load('modules/chat/utils/draft-sources.ts');

test('draft sources become de-duplicated chips with clean labels', () => {
    const chips = normalizeDraftSources(
        [
            { kind: 'activity', label: 'From AI & Python Bootcamp', activityId: 2 },
            {
                kind: 'knowledge',
                label: 'Shiva · 25 Dec · AI & Python Bootcamp',
                groupId: 'grp-1',
            },
            {
                kind: 'knowledge',
                label: 'Shiva · 25 Dec · AI & Python Bootcamp',
                groupId: 'grp-1',
            },
        ],
        'ignored fallback',
    );

    assert.deepEqual(
        chips.map((chip) => ({
            kind: chip.kind,
            kindLabel: chip.kindLabel,
            label: chip.label,
            detail: chip.detail,
            activityId: chip.activityId,
        })),
        [
            {
                kind: 'activity',
                kindLabel: 'Activity',
                label: 'AI & Python Bootcamp',
                detail: 'AI & Python Bootcamp',
                activityId: 2,
            },
            {
                kind: 'knowledge',
                kindLabel: 'Knowledge',
                label: 'Shiva · 25 Dec',
                detail: 'Shiva · 25 Dec · AI & Python Bootcamp',
                activityId: null,
            },
        ],
    );
});

test('legacy source label falls back to one cleaned chip and collapses repeats', () => {
    const chips = normalizeDraftSources(
        [],
        'From AI & Python Bootcamp · Shiva · 25 Dec · AI & Python Bootcamp',
    );
    assert.equal(chips.length, 1);
    assert.equal(chips[0].kindLabel, 'Source');
    assert.equal(chips[0].label, 'AI & Python Bootcamp · Shiva · 25 Dec');
    assert.deepEqual(normalizeDraftSources(undefined, ''), []);
});
