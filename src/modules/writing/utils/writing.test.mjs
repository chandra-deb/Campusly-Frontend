import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeWritingText, validateWritingText } from './text.ts';
import { readThresholdSeconds, publicationWaitMilliseconds, formatWritingDate } from './time.ts';
import { mergeCursorPage, createWritingRequestGate } from './pagination.ts';
import { registerWritingStateReset, resetWritingState, writingStateGeneration, isWritingStateCurrent } from './memory.ts';

const fixtures = JSON.parse(readFileSync(new URL('../../../../../CAMS/docs/specs/fixtures/writing/normalization.json', import.meta.url), 'utf8'));

for (const fixture of fixtures.cases) {
    test(`T02 shared normalization: ${fixture.id}`, () => {
        if (fixture.error) {
            assert.throws(() => normalizeWritingText(fixture.input, fixture.field), error => error.code === fixture.error);
        } else {
            assert.deepEqual(normalizeWritingText(fixture.input, fixture.field), {
                stored_text: fixture.stored_text, counted_text: fixture.counted_text, char_count: fixture.char_count,
            });
        }
    });
}
for (const { field, min, max, raw_cap } of fixtures.boundaries) {
    test(`T02 ${field} min/max and raw cap count code points`, () => {
        assert.throws(() => validateWritingText('字'.repeat(min - 1), field, min, max), error => error.code === 'TEXT_TOO_SHORT');
        assert.equal(validateWritingText('字'.repeat(min), field, min, max).char_count, min);
        assert.equal(validateWritingText('😀'.repeat(max), field, min, max).char_count, max);
        assert.throws(() => validateWritingText('字'.repeat(max + 1), field, min, max), error => error.code === 'TEXT_TOO_LONG');
        assert.equal(normalizeWritingText(' '.repeat(raw_cap), field).char_count, 0);
        assert.throws(() => normalizeWritingText(' '.repeat(raw_cap + 1), field), error => error.code === 'TEXT_TOO_LONG');
        assert.throws(() => validateWritingText(' \n\t '.repeat(min), field, min, max), error => error.code === 'TEXT_TOO_SHORT');
        assert.equal(validateWritingText('', field, 0, max).char_count, 0);
    });
}
test('unpaired surrogate is rejected, valid astral codepoints are accepted', () => {
    assert.throws(() => normalizeWritingText('\ud800'), error => error.code === 'INVALID_TEXT');
    assert.equal(normalizeWritingText('😀').char_count, 1);
});
test('name/description/report/reason have normalized bounds without unspecified raw caps', () => {
    for (const [field, maximum] of [['name', 80], ['description', 500], ['details', 2000], ['reason', 1000]]) {
        assert.equal(validateWritingText(' '.repeat(maximum * 4 + 1) + 'x', field, 0, maximum).char_count, 1);
    }
});
test('read math has a 10–30 second clamp and rounds up', () => {
    assert.equal(readThresholdSeconds(500), 15);
    assert.equal(readThresholdSeconds(501), 16);
    assert.equal(readThresholdSeconds(0), 10);
    assert.equal(readThresholdSeconds(10000), 30);
    assert.throws(() => readThresholdSeconds(500, 0));
});
test('availability uses server UTC reset, not 24 hours from publication', () => {
    assert.equal(publicationWaitMilliseconds('2026-11-16T00:00:00Z', '2026-11-15T23:59:00Z', 1000), 59000);
    assert.equal(publicationWaitMilliseconds('2026-11-16T00:00:00Z', '2026-11-16T00:00:01Z'), 0);
    assert.equal(formatWritingDate('invalid'), '');
});
test('cursor merging deduplicates IDs without reordering and does not mutate inputs', () => {
    const current = [{ id: 3, title: 'old' }, { id: 2, title: 'two' }];
    assert.deepEqual(mergeCursorPage(current, { items: [{ id: 2, title: 'updated' }, { id: 1, title: 'one' }], has_more: false, next_cursor: null }),
        [{ id: 3, title: 'old' }, { id: 2, title: 'updated' }, { id: 1, title: 'one' }]);
    assert.equal(current[1].title, 'two');
});
test('list request gate rejects overlap and stale results after account/filter reset', () => {
    const gate = createWritingRequestGate();
    const first = gate.begin();
    assert.equal(gate.begin(), null);
    gate.reset();
    const second = gate.begin();
    assert.equal(gate.isCurrent(first), false);
    gate.finish(first);
    assert.equal(gate.begin(), null);
    gate.finish(second);
    assert.notEqual(gate.begin(), null);
});
test('logout/account switch clears subscribers and invalidates outstanding responses', () => {
    let privateBody = 'private';
    const unregisterBroken = registerWritingStateReset(() => { throw new Error('private'); });
    const unregister = registerWritingStateReset(() => { privateBody = ''; });
    const generation = writingStateGeneration();
    resetWritingState();
    assert.equal(privateBody, '');
    assert.equal(isWritingStateCurrent(generation), false);
    unregister(); unregisterBroken();
    privateBody = 'unmounted';
    resetWritingState();
    assert.equal(privateBody, 'unmounted');
});
