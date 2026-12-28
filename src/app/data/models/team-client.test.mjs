import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../../modules/student/tests/social-harness.mjs';
import { pageHarness } from '../../../modules/volunteer/tests/special-check-harness.mjs';

const models = harness().load('app/data/models/activity.models.ts');
const presidentModels = harness().load('app/data/models/president.models.ts');
const teamsApi = harness().load('app/data/models/team.models.ts');
const client = harness().load('app/data/models/team-client.ts');

function loadTeamsApiWithRequest(onRequest) {
    const api = pageHarness('src/modules/student/pages/attendance-entry.vue', {
        './http.client': {
            request: async (options) => onRequest(options),
            ApiError: class ApiError extends Error {
                constructor(message, statusCode, data) {
                    super(message);
                    this.statusCode = statusCode;
                    this.data = data;
                }
            },
        },
    });
    return api.load('src/app/data/api/teams.api.ts');
}

test('older activity payloads retain individual registration mode and defaults', () => {
    const detail = models.mapActivityDetailWithStatus({ id: 1, title: 'Old cached activity' });
    assert.equal(detail.registration_mode, 'INDIVIDUAL');
    assert.equal(detail.capacity_unit, 'PERSON');
    assert.equal(detail.team_size_min, null);
    assert.equal(detail.team_grace_seconds, null);
});

test('team settings map onto student, participant, registration and president models', () => {
    const teamFields = {
        registration_mode: 'TEAM',
        team_size_min: 2,
        team_size_max: 4,
        max_teams: 12,
        max_waitlisted_teams: 3,
        team_grace_seconds: 600,
        team_boundary_effective_at: '2099-12-29T21:00:00Z',
        team_boundary_resolved_at: null,
        capacity_unit: 'TEAM',
        confirmed_team_count: 5,
        waitlisted_team_count: 1,
        registered_member_count: 18,
    };
    const summary = models.mapActivitySummary({ id: 1, title: 'Hack', org_id: 7, has_waitlist: true, ...teamFields });
    assert.equal(summary.registration_mode, 'TEAM');
    assert.equal(summary.team_size_min, 2);
    assert.equal(summary.team_size_max, 4);
    assert.equal(summary.max_teams, 12);
    assert.equal(summary.max_waitlisted_teams, 3);
    assert.equal(summary.team_grace_seconds, 600);
    assert.equal(summary.team_boundary_effective_at, '2099-12-29T21:00:00Z');
    assert.equal(summary.capacity_unit, 'TEAM');
    assert.equal(summary.confirmed_team_count, 5);
    assert.equal(summary.waitlisted_team_count, 1);
    assert.equal(summary.registered_member_count, 18);

    const participants = models.mapActivityParticipantsResponse({ activity_id: 1, activity_title: 'Hack', ...teamFields });
    assert.equal(participants.registration_mode, 'TEAM');
    assert.equal(participants.max_teams, 12);
    assert.equal(participants.confirmed_team_count, 5);
    assert.equal(participants.registered_member_count, 18);

    const registrations = models.mapActivityRegistrationsResponse({ activity_id: 1, activity_title: 'Hack', ...teamFields });
    assert.equal(registrations.registration_mode, 'TEAM');
    assert.equal(registrations.team_size_min, 2);

    const presidentDetail = presidentModels.mapActivityDetailWithSessions({
        id: 1, title: 'Hack', status: 'DRAFT', has_waitlist: true, sessions: [], ...teamFields,
    });
    assert.equal(presidentDetail.registration_mode, 'TEAM');
    assert.equal(presidentDetail.team_grace_seconds, 600);
    assert.equal(presidentDetail.capacity_unit, 'TEAM');
    assert.equal(presidentDetail.confirmed_team_count, 5);
    assert.equal(presidentDetail.waitlisted_team_count, 1);
    assert.equal(presidentDetail.registered_member_count, 18);
    assert.equal(presidentDetail.team_boundary_effective_at, '2099-12-29T21:00:00Z');
});

const rawTeam = {
    team_id: 9,
    activity_id: 1,
    activity_title: 'Hackathon',
    activity_status: 'PUBLISHED',
    activity_start_date: '2099-12-30T14:00:00Z',
    activity_end_date: '2099-12-30T18:00:00Z',
    name: 'Code Crushers',
    status: 'GRACE',
    version: 4,
    leader_student_id: 7,
    members: [
        { student_id: 7, name: 'Aisha', university_id: '2023001', department: 'CST', membership_id: 11, joined_at: '2099-12-01T00:00:00Z' },
    ],
    member_count: 1,
    team_size_min: 2,
    team_size_max: 4,
    complete: false,
    queue_position: null,
    promotion_eligible: false,
    grace_started_at: '2099-12-10T10:00:00Z',
    grace_expires_at: '2099-12-10T10:10:00Z',
    withdrawal_deadline: '2099-12-29T21:00:00Z',
    membership_locked: false,
    server_time: '2099-12-10T10:05:00Z',
    minimum_size_waiver_event_id: null,
    ended_at: null,
    end_reason: null,
    historical_view: false,
    actions: {
        can_add_members: true,
        can_leave: false,
        can_remove_members: true,
        can_withdraw_team: true,
        can_administer: false,
    },
};

test('DTO mappers normalize team, my-team, candidates and audit events', () => {
    const team = teamsApi.mapTeam(rawTeam);
    assert.equal(team.team_id, 9);
    assert.equal(team.status, 'GRACE');
    assert.equal(team.members[0].name, 'Aisha');
    assert.equal(team.actions.can_add_members, true);
    assert.equal(team.grace_expires_at, '2099-12-10T10:10:00Z');

    const myTeam = teamsApi.mapMyTeam({
        student_id: 7,
        team: rawTeam,
        latest_ended: { ...rawTeam, team_id: 8, status: 'WITHDRAWN', end_reason: 'TEAM_WITHDRAWAL' },
        can_create_team: false,
        withdrawal_deadline: '2099-12-29T21:00:00Z',
        membership_locked: false,
        server_time: '2099-12-10T10:05:00Z',
    });
    assert.equal(myTeam.student_id, 7);
    assert.equal(myTeam.team.name, 'Code Crushers');
    assert.equal(myTeam.latest_ended.status, 'WITHDRAWN');

    const candidates = teamsApi.mapTeamCandidatesResponse({
        candidates: [{ student_id: 8, name: 'Bao', university_id: '2023002', department: 'AI', selectable: false, unavailability_code: 'STUDENT_ALREADY_IN_TEAM' }],
    });
    assert.equal(candidates[0].unavailability_code, 'STUDENT_ALREADY_IN_TEAM');
    assert.equal(candidates[0].selectable, false);

    const events = teamsApi.mapTeamEventsPage({
        events: [{
            event_sequence: 3, id: 'evt-3', team_id: 9, activity_id: 1, event_type: 'ADMIN_REMOVE_MEMBER',
            actor_user_id: 'u1', actor_snapshot: { name: 'President' }, affected_student_ids: [8],
            before_state: { status: 'GRACE' }, after_state: { status: 'CONFIRMED' }, reason: 'Fixed roster',
            effective_at: '2099-12-10T10:06:00Z', recorded_at: '2099-12-10T10:06:00Z', request_id: 'req-1',
            is_administrative_override: true,
        }],
        next_cursor: 3,
    });
    assert.equal(events.events[0].event_type, 'ADMIN_REMOVE_MEMBER');
    assert.equal(events.events[0].actor_snapshot.name, 'President');
    assert.equal(events.next_cursor, 3);
    assert.equal(teamsApi.readTeamActorLabel(events.events[0]), 'President');
    assert.equal(teamsApi.formatTeamEventType('ADMIN_REMOVE_MEMBER'), 'admin remove member');
});

test('student registration status maps team_registration instead of dropping it', () => {
    const status = models.mapStudentRegistrationStatus({
        user_state: 'REGISTERED',
        activity_state: 'REGISTRATION_OPEN',
        decisions: {},
        actions: { can_register: false, can_apply: false, can_withdraw: false, can_join_waitlist: false, can_leave_waitlist: false },
        deadlines: { withdrawal_deadline: '2099-12-29T21:00:00Z' },
        team_registration: {
            student_id: 7,
            team: rawTeam,
            latest_ended: null,
            can_create_team: false,
            withdrawal_deadline: '2099-12-29T21:00:00Z',
            membership_locked: false,
            server_time: '2099-12-10T10:05:00Z',
        },
    });
    assert.ok(status.team_registration);
    assert.equal(status.team_registration.team.name, 'Code Crushers');
    assert.equal(status.team_registration.team.status, 'GRACE');
    assert.equal(status.team_registration.team.actions.can_withdraw_team, true);
    assert.equal(status.team_registration.can_create_team, false);

    const individual = models.mapStudentRegistrationStatus({
        user_state: 'NOT_REGISTERED', activity_state: 'REGISTRATION_OPEN',
        actions: {}, deadlines: {},
    });
    assert.equal(individual.team_registration, null);
});

test('my registrations keep team_registrations and merge over individual projections', () => {
    const raw = models.mapMyRegistrationsResponse({
        registrations: [
            { id: 10, activity_id: 1, student_id: 7, status: 'REGISTERED' },
            { id: 11, activity_id: 2, student_id: 7, status: 'REGISTERED' },
            { id: 12, activity_id: 1, student_id: 8, status: 'REGISTERED' },
        ],
        team_registrations: [
            { team_id: 2, activity_id: 1, student_id: 7, status: 'WAITLISTED', name: 'Waiting Team' },
            { team_id: 2, activity_id: 1, student_id: 7, status: 'WAITLISTED', name: 'Waiting Team' },
        ],
    });
    assert.equal(raw.registrations[0].student_id, 7);
    assert.equal(raw.team_registrations.length, 2);
    assert.equal(raw.team_registrations[0].student_id, 7);
    assert.equal(raw.team_registrations[0].status, 'WAITLISTED');
    const result = client.mergeTeamRegistrations(raw);
    assert.deepEqual(result.registrations.map((r) => r.id), [11, 12]);
    assert.equal(result.team_registrations.length, 1);
    assert.equal(result.team_registrations[0].status, 'WAITLISTED');
});

test('idempotency keys are pure-JS unique and survive form edits on retry', () => {
    const keys = new Set();
    for (let i = 0; i < 200; i += 1) keys.add(client.createIdempotencyKey());
    assert.equal(keys.size, 200);
    assert.ok([...keys].every((key) => key.startsWith('team-')));
    assert.equal(client.newTeamRequestKey() !== client.newTeamRequestKey(), true);

    const body = { expected_version: 5, student_ids: [7, 8] };
    const action = client.makeTeamMutation('/activities/1/teams/2/members', body);
    const firstAttempt = JSON.stringify(action);
    body.expected_version = 6;
    body.student_ids.push(9);
    assert.equal(JSON.stringify(action), firstAttempt);
    assert.notEqual(client.makeTeamMutation(action.url, body).key, action.key);
});

test('server-corrected grace countdown crosses midnight and clamps to zero', () => {
    const device = Date.parse('2026-11-10T19:58:00Z');
    const offset = client.teamClockOffset('2026-11-11T23:59:00+08:00', device);
    assert.equal(client.teamRemainingSeconds('2026-11-12T00:01:00+08:00', device + offset), 120);
    assert.equal(client.teamRemainingSeconds('2026-11-11T16:01:00Z', device + offset + 120_000), 0);
    assert.equal(client.teamRemainingSeconds('2026-11-11T16:01:00Z', device + offset + 121_000), 0);
    assert.equal(client.teamRemainingSeconds('not-a-date', 0), 0);
    assert.equal(client.teamClockOffset('not-a-date', 0), 0);
    assert.equal(client.formatTeamCountdown(3725), '1h 2m 5s');
    assert.equal(client.formatTeamCountdown(65), '1m 5s');
});

test('outcome text and team errors are parsed through the shared activity error helpers', () => {
    assert.match(client.teamOutcomeText('TEAM_WITHDRAWAL'), /whole team/i);
    assert.match(client.teamOutcomeText('BOUNDARY_CANCELLATION'), /incomplete/i);
    assert.match(client.teamOutcomeText('UNKNOWN'), /ended/i);

    const otherRole = new Error('Conflict');
    otherRole.statusCode = 409;
    otherRole.data = { details: { error_code: 'ALREADY_IN_OTHER_ROLE', active_activity_id: 3, active_role_label: 'Audience' } };
    assert.equal(client.teamErrorCode(otherRole), 'ALREADY_IN_OTHER_ROLE');
    const parsedRole = client.parseTeamError(otherRole, 'fallback');
    assert.match(parsedRole.message, /already in the Audience role/i);
    assert.deepEqual(client.readTeamConflictRole(parsedRole.details), { activity_id: 3, role_label: 'Audience' });

    const cancelled = new Error('Removed');
    cancelled.statusCode = 403;
    cancelled.data = { detail: 'Removed', error_code: 'CANCELLED_FROM_EVENT' };
    assert.match(client.teamErrorMessage(cancelled, 'fallback'), /removed from this event/i);

    const disabled = new Error('Disabled');
    disabled.statusCode = 400;
    disabled.data = { details: { code: 'TEAM_REGISTRATION_DISABLED' } };
    assert.match(client.parseTeamError(disabled).message, /New team registration is disabled/);

    const validation = new Error('Bad roster');
    validation.statusCode = 400;
    validation.data = { detail: [{ loc: ['body', 'member_student_ids'], msg: 'Select each student exactly once.' }] };
    assert.match(client.parseTeamError(validation).message, /member_student_ids: Select each student exactly once/);

    assert.equal(client.ambiguousTeamFailure({ statusCode: 0, data: null }), true);
    assert.equal(client.ambiguousTeamFailure({ statusCode: 503, data: {} }), true);
    assert.equal(client.ambiguousTeamFailure(otherRole), false);
    const retry = new Error('Busy');
    retry.statusCode = 409;
    retry.data = { details: { code: 'TEAM_RETRY_REQUIRED' } };
    assert.equal(client.ambiguousTeamFailure(retry), true);
});

test('schedule correction builder matches backend Command field rules', () => {
    assert.match(
        client.validateTeamScheduleCorrection({ reason: '', operation: 'create' }),
        /reason/i,
    );
    assert.match(
        client.validateTeamScheduleCorrection({
            reason: 'Adjust', operation: 'create', session_date: '2099-12-30',
            start_time: '2099-12-30T10:00:00Z', end_time: '2099-12-30T09:00:00Z',
        }),
        /after the start/i,
    );
    assert.match(
        client.validateTeamScheduleCorrection({
            reason: 'Adjust', operation: 'update', session_date: '2099-12-30',
            start_time: '2099-12-30T10:00:00Z', end_time: '2099-12-30T11:00:00Z',
        }),
        /Choose the session/i,
    );

    const create = client.buildTeamScheduleCorrection({
        reason: '  Add day 2  ',
        operation: 'create',
        session_id: 99,
        session_date: '2099-12-31',
        start_time: '2099-12-31T10:00:00.000Z',
        end_time: '2099-12-31T12:00:00.000Z',
        location: '  Hall A ',
    });
    assert.deepEqual(create, {
        reason: 'Add day 2',
        operation: 'create',
        session_date: '2099-12-31',
        start_time: '2099-12-31T10:00:00.000Z',
        end_time: '2099-12-31T12:00:00.000Z',
        location: 'Hall A',
    });
    assert.equal('session_id' in create, false);

    const update = client.buildTeamScheduleCorrection({
        reason: 'Move session', operation: 'update', session_id: '42',
        session_date: '2099-12-31', start_time: '2099-12-31T13:00:00.000Z',
        end_time: '2099-12-31T14:00:00.000Z', location: '',
        registration_open: '2099-12-01T08:00:00.000Z', registration_close: '2099-12-02T08:00:00.000Z',
    });
    assert.equal(update.session_id, 42);
    assert.equal(update.location, null);
    assert.equal(update.registration_open, '2099-12-01T08:00:00.000Z');
    assert.equal(update.registration_close, '2099-12-02T08:00:00.000Z');

    const removed = client.buildTeamScheduleCorrection({ reason: 'Remove day 2', operation: 'delete', session_id: 42 });
    assert.deepEqual(removed, { reason: 'Remove day 2', operation: 'delete', session_id: 42 });
    assert.equal('session_date' in removed, false);
    assert.equal('location' in removed, false);
});

test('typed team API client maps responses and sends Idempotency-Key headers', async () => {
    const requests = [];
    const api = loadTeamsApiWithRequest(async (options) => {
        requests.push(options);
        if (options.url.includes('/teams/me')) {
            return { student_id: 7, team: rawTeam, latest_ended: null, can_create_team: false, withdrawal_deadline: '2099-12-29T21:00:00Z', membership_locked: false, server_time: '2099-12-10T10:05:00Z' };
        }
        if (options.url.includes('/team-candidates')) return { candidates: [{ student_id: 8, name: 'Bao', university_id: '2023002', department: 'AI', selectable: true, unavailability_code: null }] };
        if (options.url.includes('/team-events')) return { events: [], next_cursor: null };
        if (options.url.includes('/events')) return { events: [], next_cursor: null };
        if (options.url.includes('/admin-actions')) return rawTeam;
        if (options.url === '/activities/1/teams' && options.method === 'POST') return rawTeam;
        if (options.url.includes('/cancel') || options.url.includes('/correct-team-schedule')) {
            return { id: 1, org_id: 7, title: 'Hackathon', status: 'PUBLISHED', registration_mode: 'TEAM', type: 'COMPETITION', entry_mode: 'REGISTERED', has_waitlist: true, confirmed_team_count: 2 };
        }
        return { teams: [rawTeam], next_cursor: 9 };
    });

    const me = await api.getMyTeam(1);
    assert.equal(me.team.name, 'Code Crushers');

    const page = await api.getTeams(1, { cursor: 2, status: 'WAITLISTED', limit: 10 });
    assert.equal(page.teams[0].team_id, 9);
    assert.equal(page.next_cursor, 9);
    assert.equal(requests.at(-1).url, '/activities/1/teams?cursor=2&limit=10&status=WAITLISTED');

    const candidates = await api.searchTeamCandidates(1, 'Bao');
    assert.equal(candidates[0].selectable, true);
    assert.equal(requests.at(-1).url, '/activities/1/team-candidates?q=Bao&limit=20');

    await api.getTeamEvents(1, 9, 4);
    assert.equal(requests.at(-1).url, '/activities/1/teams/9/events?cursor=4&limit=20');
    await api.getActivityTeamEvents(1);
    assert.equal(requests.at(-1).url, '/activities/1/team-events?limit=20');

    const create = api.prepareCreateTeamMutation(1, '  New Team ', [7, 8]);
    assert.equal(create.url, '/activities/1/teams');
    assert.deepEqual(create.body, { name: 'New Team', member_student_ids: [7, 8] });
    assert.ok(create.key);
    const created = await api.submitTeamMutation(create);
    assert.equal(created.team_id, 9);
    assert.equal(requests.at(-1).method, 'POST');
    assert.equal(requests.at(-1).header['Idempotency-Key'], create.key);

    const add = api.prepareAddTeamMembersMutation(1, 9, 4, [8]);
    assert.equal(add.url, '/activities/1/teams/9/members');
    assert.deepEqual(add.body, { expected_version: 4, student_ids: [8] });
    const remove = api.prepareRemoveTeamMemberMutation(1, 9, 4, 8);
    assert.equal(remove.url, '/activities/1/teams/9/members/8/remove');
    assert.deepEqual(remove.body, { expected_version: 4 });
    const leave = api.prepareLeaveTeamMutation(1, 9, 4);
    assert.equal(leave.url, '/activities/1/teams/9/leave');
    const withdraw = api.prepareWithdrawTeamMutation(1, 9, 4);
    assert.equal(withdraw.url, '/activities/1/teams/9/withdraw');

    const admin = api.prepareTeamAdminMutation(1, teamsApi.mapTeam(rawTeam), '  Fix roster  ', {
        action: 'remove_member', student_id: 8, retain_confirmed_under_minimum: false, cancel_if_under_minimum: false,
    });
    assert.equal(admin.url, '/activities/1/teams/9/admin-actions');
    assert.deepEqual(admin.body, {
        action: 'remove_member', student_id: 8, retain_confirmed_under_minimum: false,
        cancel_if_under_minimum: false, reason: 'Fix roster', expected_version: 4,
    });
    await api.submitTeamMutation(admin);
    assert.equal(requests.at(-1).method, 'POST');
    assert.equal(requests.at(-1).header['Idempotency-Key'], admin.key);

    const cancel = api.prepareCancelActivityMutation(1, ' Event cancelled ');
    assert.equal(cancel.url, '/activities/1/cancel');
    assert.deepEqual(cancel.body, { reason: 'Event cancelled' });
    const cancelledActivity = await api.submitTeamActivityMutation(cancel);
    assert.equal(cancelledActivity.registration_mode, 'TEAM');
    assert.equal(requests.at(-1).header['Idempotency-Key'], cancel.key);

    const correction = api.prepareScheduleCorrectionMutation(1, client.buildTeamScheduleCorrection({
        reason: 'Move', operation: 'delete', session_id: 42,
    }));
    assert.equal(correction.url, '/activities/1/correct-team-schedule');
    assert.deepEqual(correction.body, { reason: 'Move', operation: 'delete', session_id: 42 });
    await api.submitTeamActivityMutation(correction);
    assert.equal(requests.at(-1).method, 'POST');
    assert.equal(requests.at(-1).header['Idempotency-Key'], correction.key);
});
