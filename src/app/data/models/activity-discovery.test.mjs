import test from 'node:test';
import assert from 'node:assert/strict';
import { mapDiscoveryActivitySummary } from './activity.models.ts';
test('strict discovery rejects malformed rows instead of mapping them to excluded drafts', () => {
    for (const row of [null, [], {}, { id: 0, status: 'PUBLISHED' }, { id: 1, status: 'UNKNOWN' }]) assert.throws(() => mapDiscoveryActivitySummary(row), /activity discovery response/);
    const row = { id: 1, org_id: 1, org_name: 'Tech Club', title: 'Workshop', type: 'WORKSHOP', status: 'PUBLISHED', start_date: 'bad', current_participants: 0, has_waitlist: false };
    assert.equal(mapDiscoveryActivitySummary(row).start_date, 'bad');
    assert.throws(() => mapDiscoveryActivitySummary({ ...row, org_name: undefined }), /activity discovery response/);
});
test('strict discovery accepts the backend list payload, which has no current_participants', () => {
    const row = {
        id: 7, org_id: 2, org_name: 'Science Society', created_by: 'user-1', title: 'Research seminar', description: null, category: null,
        type: 'SEMINAR', max_participants: 30, has_waitlist: true, waitlist_max: 10, requires_approval: false,
        questionnaire_schema: {}, reviewer_emails: [], required_platform_for_competition: null,
        registration_open: '2026-11-01T00:00:00Z', registration_close: '2026-11-10T00:00:00Z',
        start_date: '2026-11-20T09:00:00Z', end_date: '2026-11-20T11:00:00Z', status: 'PUBLISHED',
        created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-02T00:00:00Z', published_at: '2026-10-02T00:00:00Z',
        priority_departments: [], priority_academic_levels: [], priority_finalized_at: null,
        priority_mode: 'NONE', allocation_finalized: false, is_priority_activity: false,
    };
    const mapped = mapDiscoveryActivitySummary(row);
    assert.equal(mapped.type, 'SEMINAR');
    assert.equal(mapped.status, 'PUBLISHED');
    assert.equal(mapped.org_name, 'Science Society');
    assert.equal(mapped.current_participants, 0);
});
test('strict discovery accepts every activity type and lifecycle status the backend defines', () => {
    const base = { id: 1, org_id: 1, org_name: 'Test Org', title: 'Event', start_date: '2026-11-20T09:00:00Z', has_waitlist: false };
    for (const type of ['GENERAL', 'WORKSHOP', 'COMPETITION', 'SEMINAR', 'VOLUNTEER']) {
        for (const status of ['DRAFT', 'PUBLISHED', 'ACTIVE', 'COMPLETED', 'ARCHIVED', 'CANCELLED']) {
            const mapped = mapDiscoveryActivitySummary({ ...base, type, status });
            assert.equal(mapped.type, type);
            assert.equal(mapped.status, status);
        }
    }
});
