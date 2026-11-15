import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as M from './mappers.ts';
import { mapWritingError } from './errors.ts';

const F = JSON.parse(readFileSync(new URL('../../../../../../CAMS/docs/specs/fixtures/writing/privacy.json', import.meta.url), 'utf8'));
const identity = { student_id: 9999, name: 'MUST NOT LEAK', user_id: 'SECRET', email: 'SECRET' };
const dirty = { ...F.anonymous_post, author: identity, student_id: 9999, user_id: 'SECRET', owner: identity,
    activities: [{ activity_id: 99, title: 'SECRET', unavailable: false }], viewer: { ...F.anonymous_post.viewer, author: identity } };

test('T08 public anonymous mapper drops injected author, nested links, and unknown identity keys', () => {
    const mapped = M.mapPublicPostSummary(dirty);
    assert.deepEqual(mapped, F.anonymous_post);
    assert.ok(!JSON.stringify(mapped).includes('SECRET'));
    assert.notEqual(mapped.viewer, dirty.viewer);
});
test('named author projection allows only internal student ID and name', () => {
    const mapped = M.mapPublicPostSummary({ ...F.anonymous_post, is_anonymous: false, author: identity });
    assert.deepEqual(mapped.author, { student_id: 9999, name: 'MUST NOT LEAK' });
});
test('T08 author replies and tombstones never retain injected identity/body', () => {
    assert.deepEqual(M.mapCommentResponse({ ...F.author_reply, author: identity, student_id: 9999 }), F.author_reply);
    assert.deepEqual(M.mapCommentResponse({ ...F.tombstone, author: identity, body: 'SECRET', is_post_author: true, author_label: 'STUDENT' }), F.tombstone);
});
test('T08 admin inspections and report details retain masked projections only', () => {
    const inspection = { content: { ...dirty, body: 'Literal <script> text', read_threshold_seconds: 15 }, moderation: F.post_moderation, author: identity };
    const mapped = M.mapPostInspection(inspection);
    assert.equal(mapped.content.author, null);
    assert.equal(mapped.content.body, 'Literal <script> text');
    assert.ok(!JSON.stringify(mapped).includes('SECRET'));
    const report = M.mapReportDetail({
        id: 1, category: 'SPAM', details: '', status: 'OPEN', target: { type: 'POST', id: 101, post_id: 101, author: identity },
        created_at: F.anonymous_post.published_at, resolved_at: null, resolution: null, resolution_reason: null,
        inspection, resolved_by_admin_id: null, reporter_id: 'SECRET', author: identity,
    });
    assert.ok(!JSON.stringify(report).includes('SECRET'));
});
test('private draft maps separately, cannot masquerade as a public post', () => {
    assert.deepEqual(M.mapOwnerPostDetail({ ...F.owner_draft, author: identity }), F.owner_draft);
    assert.throws(() => M.mapPublicPostSummary(F.owner_draft), M.WritingContractError);
});
test('unavailable activities discard stale metadata', () => {
    assert.deepEqual(M.mapActivitySummary({ activity_id: 9999, title: 'SECRET', unavailable: true }), F.unavailable_activity);
});
test('strict response typing rejects identity-bearing malformed values without echoing them', () => {
    for (const patch of [{ id: '101' }, { like_count: -1 }, { published_at: '2026-11-15T00:30:00+00:00' }, { viewer: null }, { is_anonymous: 'false' }]) {
        assert.throws(() => M.mapPublicPostSummary({ ...dirty, ...patch }), error => error.message === 'Invalid writing response');
    }
});
test('cursor pages preserve opaque cursor and reject inconsistent terminal states', () => {
    assert.deepEqual(M.mapPage(M.mapPublicPostSummary)(F.terminal_page), F.terminal_page);
    const page = M.mapPage(M.mapPublicPostSummary)({ items: [dirty], has_more: true, next_cursor: 'opaque-cursor', total: 42 });
    assert.equal(page.next_cursor, 'opaque-cursor');
    assert.deepEqual(page.items, [F.anonymous_post]);
    assert.throws(() => M.mapPage(M.mapPublicPostSummary)({ items: [], has_more: true, next_cursor: null }));
});
test('T23 config false stays false; no fixture/default implicitly enables feature', () => {
    assert.deepEqual(M.mapWritingConfig(F.disabled_config), F.disabled_config);
});
test('error mapper allowlists exact codes; never retains unknown identity-bearing strings', () => {
    assert.deepEqual(mapWritingError({ details: { code: 'SECRET_STUDENT_ID', field: 'SECRET', sql: 'SECRET', activity_ids: [999] } }).details, {});
    assert.deepEqual(mapWritingError({ details: { code: 'ACTIVITY_NOT_ELIGIBLE', activity_ids: [1, 2] } }).details, { code: 'ACTIVITY_NOT_ELIGIBLE', activity_ids: [1, 2] });
});
test('legacy title is ignored while title-free bodies and other names survive', () => {
    const post = M.mapPublicPostSummary({ ...dirty, title: 'LEGACY TITLE' });
    assert.equal('title' in post, false);
    assert.equal(post.excerpt, F.anonymous_post.excerpt);
    assert.deepEqual(M.mapActivitySummary({ activity_id: 3, title: 'Workshop', unavailable: false }), { activity_id: 3, title: 'Workshop', unavailable: false });
    assert.throws(() => M.mapPublicPostDetail({ ...dirty, read_threshold_seconds: 15 }), M.WritingContractError);
});
