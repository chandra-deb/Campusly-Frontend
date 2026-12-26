import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../../modules/student/tests/social-harness.mjs';

const roleSummary = {
    id: 102,
    role_label: 'Audience',
    status: 'PUBLISHED',
    entry_mode: 'WALK_IN',
    registration_mode: 'INDIVIDUAL',
    max_participants: null,
    max_teams: null,
    current_participants: 14,
    confirmed_team_count: 0,
    has_waitlist: false,
    requires_approval: false,
    registration_open: null,
    registration_close: null,
    start_date: '2026-12-30T14:00:00+00:00',
    end_date: '2026-12-30T18:00:00+00:00',
    eligible_session_ids: [502],
};

const linkedDetail = {
    id: 102,
    org_id: 7,
    org_name: 'CS Club',
    title: 'Annual Hackathon 2026',
    type: 'COMPETITION',
    entry_mode: 'WALK_IN',
    registration_mode: 'INDIVIDUAL',
    status: 'DRAFT',
    has_waitlist: false,
    parent_activity_id: 101,
    role_label: 'Audience',
    parent_summary: { id: 101, title: 'Annual Hackathon 2026', org_id: 7, status: 'PUBLISHED' },
    related_roles: [roleSummary],
    sessions: [{
        id: 502,
        activity_id: 101,
        session_number: 1,
        session_date: '2026-12-30',
        start_time: '2026-12-30T14:00:00+00:00',
        end_time: '2026-12-30T18:00:00+00:00',
        status: 'SCHEDULED',
        applies_to_all_roles: true,
        eligible_activity_ids: [101, 102],
    }],
};

function loadApis() {
    const requests = [];
    const responses = [];
    const h = harness({
        '@/app/data/api/http.client': {
            request: async (options) => {
                requests.push(options);
                return responses.shift();
            },
        },
    });
    return {
        activities: h.load('app/data/api/activities.api.ts'),
        president: h.load('app/data/api/president.api.ts'),
        requests,
        responses,
    };
}

test('activity list forwards include_children without dropping other filters', async () => {
    const { activities, requests, responses } = loadApis();
    responses.push([{ id: 101, org_id: 7, org_name: 'CS Club', title: 'Hackathon', type: 'COMPETITION', status: 'PUBLISHED', has_waitlist: false, related_roles: [] }]);
    await activities.getActivities({ status: 'PUBLISHED', skip: 20, limit: 10, org_id: 7, include_children: false });
    assert.deepEqual(requests.at(-1), {
        url: '/activities?skip=20&limit=10&status=PUBLISHED&org_id=7&include_children=false',
        method: 'GET',
    });
});

test('getActivityRoles calls GET /activities/{id}/roles and maps roles', async () => {
    const { activities, requests, responses } = loadApis();
    responses.push({ host_activity_id: 101, roles: [roleSummary] });
    const result = await activities.getActivityRoles(101);
    assert.deepEqual(requests.at(-1), { url: '/activities/101/roles', method: 'GET' });
    assert.equal(result.host_activity_id, 101);
    assert.equal(result.roles[0].role_label, 'Audience');
    assert.deepEqual(result.roles[0].eligible_session_ids, [502]);
});

test('create linked child role posts the exact frozen request body to /activities/{hostId}/roles', async () => {
    const { president, requests, responses } = loadApis();
    const payload = {
        role_label: 'Audience',
        host_role_label: 'Participant',
        title: 'Annual Hackathon 2026',
        description: 'Watch live demos and vote for finalists',
        entry_mode: 'WALK_IN',
        registration_mode: 'INDIVIDUAL',
        team_size_min: null,
        team_size_max: null,
        max_teams: null,
        max_waitlisted_teams: null,
        max_participants: null,
        has_waitlist: false,
        waitlist_max: null,
        requires_approval: false,
        questionnaire_schema: {},
        reviewer_emails: [],
        registration_open: null,
        registration_close: null,
        priority_departments: [],
        priority_academic_levels: [],
        required_platform_for_competition: null,
        eligible_session_ids: [502],
    };
    responses.push(linkedDetail);
    const result = await president.createActivityRole(101, payload);
    assert.deepEqual(requests.at(-1), {
        url: '/activities/101/roles',
        method: 'POST',
        data: payload,
    });
    assert.equal(result.id, 102);
    assert.equal(result.parent_activity_id, 101);
    assert.equal(result.role_label, 'Audience');
    assert.equal(result.parent_summary.id, 101);
    assert.equal(result.sessions[0].id, 502);
});

test('link existing role posts the frozen request body to /activities/{hostId}/roles/link', async () => {
    const { president, requests, responses } = loadApis();
    const payload = {
        child_activity_id: 205,
        role_label: 'Audience',
        host_role_label: 'Participant',
        eligible_session_ids: [502],
    };
    responses.push({ ...linkedDetail, id: 205, parent_activity_id: 101 });
    const result = await president.linkActivityRole(101, payload);
    assert.deepEqual(requests.at(-1), {
        url: '/activities/101/roles/link',
        method: 'POST',
        data: payload,
    });
    assert.equal(result.id, 205);
    assert.equal(result.parent_activity_id, 101);
});

test('unlink role calls DELETE /activities/{hostId}/roles/{childId}/link', async () => {
    const { president, requests, responses } = loadApis();
    responses.push({ unlinked: true, host_activity_id: 101, child_activity_id: 205 });
    const result = await president.unlinkActivityRole(101, 205);
    assert.deepEqual(requests.at(-1), {
        url: '/activities/101/roles/205/link',
        method: 'DELETE',
        data: undefined,
    });
    assert.deepEqual(result, { unlinked: true, host_activity_id: 101, child_activity_id: 205 });
});

test('setSessionRoles calls PUT /activities/{hostId}/sessions/{sessionId}/roles', async () => {
    const { president, requests, responses } = loadApis();
    responses.push({
        id: 502,
        activity_id: 101,
        session_number: 2,
        session_date: '2026-12-30',
        start_time: '2026-12-30T16:00:00+00:00',
        end_time: '2026-12-30T18:00:00+00:00',
        status: 'SCHEDULED',
        applies_to_all_roles: false,
        eligible_activity_ids: [101],
    });
    const result = await president.setSessionRoles(101, 502, {
        applies_to_all_roles: false,
        activity_ids: [101],
    });
    assert.deepEqual(requests.at(-1), {
        url: '/activities/101/sessions/502/roles',
        method: 'PUT',
        data: { applies_to_all_roles: false, activity_ids: [101] },
    });
    assert.equal(result.id, 502);
    assert.equal(result.applies_to_all_roles, false);
    assert.deepEqual(result.eligible_activity_ids, [101]);
});

test('publishActivity forwards publish_children and notify_students query params', async () => {
    const { president, requests, responses } = loadApis();
    responses.push({ id: 101, title: 'Hackathon', status: 'PUBLISHED', sessions: [] });
    await president.publishActivity(101, { publishChildren: true, notifyStudents: false });
    assert.deepEqual(requests.at(-1), {
        url: '/activities/101/publish?publish_children=true&notify_students=false',
        method: 'PATCH',
        data: undefined,
    });

    responses.push({ id: 101, title: 'Hackathon', status: 'PUBLISHED', sessions: [] });
    await president.publishActivity(101);
    assert.deepEqual(requests.at(-1), {
        url: '/activities/101/publish',
        method: 'PATCH',
        data: undefined,
    });
});
