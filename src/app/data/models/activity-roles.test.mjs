import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../../modules/student/tests/social-harness.mjs';

const h = harness();
const activity = h.load('app/data/models/activity.models.ts');
const president = h.load('app/data/models/president.models.ts');
const volunteer = h.load('app/data/models/volunteer.models.ts');

const parentSummary = {
    id: 101,
    title: 'Annual Hackathon 2026',
    description: '48-hour campus buildathon',
    category: 'Technology',
    org_id: 7,
    org_name: 'CS Club',
    status: 'PUBLISHED',
};

const participantRole = {
    id: 101,
    role_label: 'Participant',
    status: 'PUBLISHED',
    entry_mode: 'REGISTERED',
    registration_mode: 'TEAM',
    max_participants: null,
    max_teams: 12,
    current_participants: 0,
    confirmed_team_count: 5,
    has_waitlist: false,
    requires_approval: true,
    registration_open: '2026-12-01T00:00:00+00:00',
    registration_close: '2026-12-29T00:00:00+00:00',
    start_date: '2026-12-30T14:00:00+00:00',
    end_date: '2026-12-30T18:00:00+00:00',
    eligible_session_ids: [501, 502],
};

const audienceRole = {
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

const registrationStatus = {
    user_state: 'NOT_REGISTERED',
    activity_state: 'REGISTRATION_OPEN',
    waitlist_position: null,
    actions: {
        can_register: true,
        can_apply: false,
        can_withdraw: false,
        can_join_waitlist: false,
        can_leave_waitlist: false,
    },
    deadlines: { withdrawal_deadline: null },
    other_active_role: {
        activity_id: 101,
        role_label: 'Participant',
        user_state: 'REGISTERED',
    },
};

function hostDetail(overrides = {}) {
    return {
        id: 101,
        org_id: 7,
        org_name: 'CS Club',
        title: 'Annual Hackathon 2026',
        description: '48-hour campus buildathon',
        category: 'Technology',
        type: 'COMPETITION',
        entry_mode: 'REGISTERED',
        registration_mode: 'TEAM',
        team_size_min: 2,
        team_size_max: 4,
        max_teams: 12,
        max_waitlisted_teams: 4,
        confirmed_team_count: 5,
        status: 'PUBLISHED',
        max_participants: null,
        current_participants: 0,
        has_waitlist: false,
        waitlist_max: null,
        requires_approval: true,
        registration_open: '2026-12-01T00:00:00+00:00',
        registration_close: '2026-12-29T00:00:00+00:00',
        start_date: '2026-12-30T14:00:00+00:00',
        end_date: '2026-12-30T18:00:00+00:00',
        parent_activity_id: null,
        role_label: 'Participant',
        parent_summary: null,
        related_roles: [participantRole, audienceRole],
        reviewer_emails: [],
        created_at: '2026-12-01T00:00:00+00:00',
        updated_at: '2026-12-01T00:00:00+00:00',
        sessions: [
            {
                id: 501,
                start_time: '2026-12-30T14:00:00+00:00',
                end_time: '2026-12-30T16:00:00+00:00',
                location: 'Lab 1',
                status: 'SCHEDULED',
                applies_to_all_roles: false,
                eligible_activity_ids: [101],
            },
            {
                id: 502,
                start_time: '2026-12-30T16:00:00+00:00',
                end_time: '2026-12-30T18:00:00+00:00',
                location: 'Hall A',
                status: 'SCHEDULED',
                applies_to_all_roles: true,
                eligible_activity_ids: [101, 102],
            },
        ],
        stamp_rules: [],
        registration_status: registrationStatus,
        ...overrides,
    };
}

test('activity summary and detail map new cluster role fields and defaults', () => {
    const summary = activity.mapActivitySummary({
        id: 102,
        org_id: 7,
        org_name: 'CS Club',
        title: 'Annual Hackathon 2026',
        type: 'COMPETITION',
        status: 'PUBLISHED',
        has_waitlist: false,
        parent_activity_id: 101,
        role_label: 'Audience',
        parent_summary: parentSummary,
        related_roles: [participantRole, audienceRole],
        registration_mode: 'TEAM',
        max_teams: 12,
        confirmed_team_count: 5,
    });
    assert.equal(summary.parent_activity_id, 101);
    assert.equal(summary.role_label, 'Audience');
    assert.deepEqual(summary.parent_summary, parentSummary);
    assert.equal(summary.related_roles.length, 2);
    assert.equal(summary.related_roles[1].role_label, 'Audience');
    assert.equal(summary.related_roles[1].registration_mode, 'INDIVIDUAL');
    assert.equal(summary.registration_mode, 'TEAM');
    assert.equal(summary.max_teams, 12);
    assert.equal(summary.confirmed_team_count, 5);

    const legacy = activity.mapActivitySummary({
        id: 11,
        org_id: 7,
        org_name: 'CS Club',
        title: 'Legacy event',
        type: 'GENERAL',
        status: 'PUBLISHED',
        has_waitlist: false,
    });
    assert.equal(legacy.parent_activity_id, null);
    assert.equal(legacy.role_label, null);
    assert.equal(legacy.parent_summary, null);
    assert.deepEqual(legacy.related_roles, []);
    assert.equal(legacy.registration_mode, 'INDIVIDUAL');
});

test('activity detail maps session role eligibility and other_active_role', () => {
    const detail = activity.mapActivityDetailWithStatus(hostDetail());
    assert.equal(detail.sessions[0].applies_to_all_roles, false);
    assert.deepEqual(detail.sessions[0].eligible_activity_ids, [101]);
    assert.equal(detail.sessions[1].applies_to_all_roles, true);
    assert.deepEqual(detail.sessions[1].eligible_activity_ids, [101, 102]);
    assert.deepEqual(detail.registration_status.other_active_role, {
        activity_id: 101,
        role_label: 'Participant',
        user_state: 'REGISTERED',
    });

    const legacy = activity.mapActivityDetailWithStatus(hostDetail({
        sessions: [{ id: 600, start_time: '2026-12-30T14:00:00+00:00', end_time: '2026-12-30T15:00:00+00:00', status: 'SCHEDULED' }],
        registration_status: { ...registrationStatus, other_active_role: null },
        related_roles: undefined,
        parent_activity_id: undefined,
        parent_summary: undefined,
        role_label: undefined,
    }));
    assert.equal(legacy.sessions[0].applies_to_all_roles, true);
    assert.deepEqual(legacy.sessions[0].eligible_activity_ids, []);
    assert.equal(legacy.registration_status.other_active_role, null);
    assert.equal(legacy.registration_status.cancelled_from_event, false);
    assert.deepEqual(legacy.related_roles, []);
    assert.deepEqual(legacy.cluster_sessions, []);
});

test('activity detail maps cluster_sessions and cancelled_from_event', () => {
    const clusterSession = {
        id: 503,
        start_time: '2026-12-30T19:00:00+00:00',
        end_time: '2026-12-30T20:00:00+00:00',
        location: 'Child Only Studio',
        status: 'SCHEDULED',
        applies_to_all_roles: false,
        eligible_activity_ids: [102],
    };
    const detail = activity.mapActivityDetailWithStatus(hostDetail({
        cluster_sessions: [clusterSession],
        registration_status: { ...registrationStatus, cancelled_from_event: true },
    }));
    assert.equal(detail.cluster_sessions.length, 1);
    assert.equal(detail.cluster_sessions[0].location, 'Child Only Studio');
    assert.deepEqual(detail.cluster_sessions[0].eligible_activity_ids, [102]);
    assert.equal(detail.registration_status.cancelled_from_event, true);
});

test('activity roles response and unlink response map per frozen contract', () => {
    const roles = activity.mapActivityRolesResponse({
        host_activity_id: 101,
        roles: [participantRole, audienceRole],
    });
    assert.equal(roles.host_activity_id, 101);
    assert.deepEqual(roles.roles.map((role) => role.role_label), ['Participant', 'Audience']);
    assert.deepEqual(roles.roles[1].eligible_session_ids, [502]);
    assert.equal(roles.roles[1].entry_mode, 'WALK_IN');
    assert.equal(roles.roles[0].confirmed_team_count, 5);
    assert.equal(roles.roles[0].max_teams, 12);
    assert.equal(roles.roles[0].requires_approval, true);

    const unlinked = activity.mapUnlinkActivityRoleResponse({
        unlinked: true,
        host_activity_id: 101,
        child_activity_id: 205,
    });
    assert.deepEqual(unlinked, { unlinked: true, host_activity_id: 101, child_activity_id: 205 });
});

test('attendance mark and participation history carry matched role fields', () => {
    const mark = activity.mapAttendanceMarkResponse({
        success: true,
        marked_at: '2026-12-30T16:05:00+00:00',
        message: 'Checked in',
        session_number: 2,
        window_number: 1,
        matched_activity_id: 102,
        role_label: 'Audience',
    });
    assert.equal(mark.matched_activity_id, 102);
    assert.equal(mark.role_label, 'Audience');
    assert.equal(mark.session_number, 2);
    assert.equal(mark.window_number, 1);

    const legacyMark = activity.mapAttendanceMarkResponse({ success: true, message: 'Marked' });
    assert.equal(legacyMark.matched_activity_id, null);
    assert.equal(legacyMark.role_label, null);
    assert.equal(legacyMark.session_number, null);
    assert.equal(legacyMark.window_number, null);

    const history = activity.mapParticipationHistoryResponse({
        total_activities: 1,
        activities: [{
            activity_id: 102,
            parent_activity_id: 101,
            role_label: 'Audience',
            activity_title: 'Annual Hackathon 2026',
            activity_status: 'PUBLISHED',
            registration_status: 'REGISTERED',
            start_date: '2026-12-30T14:00:00+00:00',
            end_date: '2026-12-30T18:00:00+00:00',
            total_sessions: 2,
            attended_sessions: 1,
            completion_percentage: 50,
        }],
    });
    assert.equal(history.activities[0].parent_activity_id, 101);
    assert.equal(history.activities[0].role_label, 'Audience');
});

test('activity error helpers extract canonical error codes and overlap details', () => {
    assert.equal(
        activity.extractActivityErrorCode({ detail: 'Conflict', error_code: 'OVERLAPPING_REGISTRATIONS' }),
        'OVERLAPPING_REGISTRATIONS',
    );
    assert.equal(
        activity.extractActivityErrorCode({ details: { error_code: 'DUPLICATE_ROLE_LABEL' } }),
        'DUPLICATE_ROLE_LABEL',
    );
    assert.equal(
        activity.extractActivityErrorCode({ details: { code: 'WALK_IN_ROLE_ALREADY_EXISTS' } }),
        'WALK_IN_ROLE_ALREADY_EXISTS',
    );
    assert.equal(activity.extractActivityErrorCode({ code: 'CANCELLED_FROM_EVENT' }), 'CANCELLED_FROM_EVENT');
    assert.equal(activity.extractActivityErrorCode(null), '');

    const overlap = activity.extractActivityErrorDetails({
        detail: 'Students are actively registered in both activities.',
        error_code: 'OVERLAPPING_REGISTRATIONS',
        overlap_count: 2,
        conflicting_student_ids: [42, 87],
    });
    assert.equal(overlap.overlap_count, 2);
    assert.deepEqual(overlap.conflicting_student_ids, [42, 87]);
    assert.equal(overlap.detail, 'Students are actively registered in both activities.');

    assert.equal(
        activity.extractActivityErrorMessage({
            data: {
                detail: [
                    { loc: ['body', 'role_label'], msg: 'String should have at least 1 character' },
                    { loc: ['body', 'registration_close'], msg: 'Registration close must be after open' },
                ],
            },
        }),
        'role_label: String should have at least 1 character; registration_close: Registration close must be after open',
    );
    assert.equal(
        activity.extractActivityErrorMessage({ data: { detail: { msg: 'Session does not exist' } } }),
        'Session does not exist',
    );
    assert.equal(activity.extractActivityErrorMessage({ data: { detail: 'Plain detail' } }), 'Plain detail');
});

test('president activity detail maps related roles, parent summary and session eligibility', () => {
    const detail = president.mapActivityDetailWithSessions(hostDetail({
        parent_activity_id: 99,
        parent_summary: parentSummary,
        related_roles: [participantRole, audienceRole],
        sessions: [{
            id: 501,
            activity_id: 101,
            session_number: 1,
            session_date: '2026-12-30',
            start_time: '2026-12-30T14:00:00+00:00',
            end_time: '2026-12-30T16:00:00+00:00',
            status: 'SCHEDULED',
            applies_to_all_roles: false,
            eligible_activity_ids: [101],
        }],
    }));
    assert.equal(detail.org_id, 7);
    assert.equal(detail.description, '48-hour campus buildathon');
    assert.equal(detail.parent_activity_id, 99);
    assert.equal(detail.role_label, 'Participant');
    assert.equal(detail.parent_summary.title, 'Annual Hackathon 2026');
    assert.deepEqual(detail.related_roles.map((role) => role.id), [101, 102]);
    assert.equal(detail.registration_mode, 'TEAM');
    assert.equal(detail.sessions[0].applies_to_all_roles, false);
    assert.deepEqual(detail.sessions[0].eligible_activity_ids, [101]);

    const legacy = president.mapActivityDetailWithSessions({
        id: 7,
        title: 'Saturday match',
        status: 'PUBLISHED',
        entry_mode: 'WALK_IN',
        sessions: [{ id: 1, activity_id: 7, session_number: 1, session_date: '2026-12-01', start_time: '2026-12-01T09:00:00Z', end_time: '2026-12-01T10:00:00Z', status: 'SCHEDULED' }],
    });
    assert.equal(legacy.parent_activity_id, null);
    assert.equal(legacy.role_label, null);
    assert.equal(legacy.parent_summary, null);
    assert.deepEqual(legacy.related_roles, []);
    assert.equal(legacy.sessions[0].applies_to_all_roles, true);
    assert.deepEqual(legacy.sessions[0].eligible_activity_ids, []);
});

test('organizer attendance stats map role breakdown and student role fields', () => {
    const sessionStats = president.mapSessionAttendanceStats({
        session_id: 501,
        session_number: 1,
        session_date: '2026-12-30',
        activity_id: 101,
        activity_name: 'Annual Hackathon 2026',
        total_registered: 44,
        total_windows: 1,
        completion_stats: { completed_all: 20, completed_partial: 4, completed_none: 20 },
        windows: [],
        role_breakdown: [
            { activity_id: 101, role_label: 'Participant', total_registered: 30, total_attended: 20 },
            { activity_id: 102, role_label: 'Audience', total_registered: 14, total_attended: 0 },
        ],
    });
    assert.deepEqual(sessionStats.role_breakdown, [
        { activity_id: 101, role_label: 'Participant', total_registered: 30, total_attended: 20 },
        { activity_id: 102, role_label: 'Audience', total_registered: 14, total_attended: 0 },
    ]);

    const windowStats = president.mapWindowAttendanceStats({
        window_id: 700,
        window_number: 1,
        opens_at: '2026-12-30T16:00:00Z',
        activity_id: 101,
        activity_name: 'Annual Hackathon 2026',
        session_number: 2,
        total_registered: 44,
        total_scanned: 26,
        students: [
            { student_id: 1, student_number: 'S1', name: 'Participant One', activity_id: 101, role_label: 'Participant', scanned: true },
            { student_id: 2, student_number: 'S2', name: 'Audience One', activity_id: 102, role_label: 'Audience', scanned: false },
        ],
        role_breakdown: [
            { activity_id: 101, role_label: 'Participant', total_registered: 30, total_attended: 26 },
            { activity_id: 102, role_label: 'Audience', total_registered: 14, total_attended: 0 },
        ],
    });
    assert.equal(windowStats.students[0].activity_id, 101);
    assert.equal(windowStats.students[0].role_label, 'Participant');
    assert.equal(windowStats.students[1].role_label, 'Audience');
    assert.equal(windowStats.role_breakdown.length, 2);
    assert.equal(windowStats.role_breakdown[0].total_attended, 26);

    const legacy = president.mapWindowAttendanceStats({
        window_id: 1,
        window_number: 1,
        opens_at: '2026-12-30T16:00:00Z',
        activity_id: 101,
        activity_name: 'Legacy',
        session_number: 1,
        total_registered: 1,
        total_scanned: 1,
        students: [{ student_id: 1, student_number: 'S1', name: 'One', scanned: true }],
    });
    assert.deepEqual(legacy.role_breakdown, []);
    assert.equal(legacy.students[0].activity_id, 0);
    assert.equal(legacy.students[0].role_label, null);
});

test('organization student participation history maps role labels', () => {
    const mapped = president.mapStudentOrganizationActivities({
        student: { student_id: 1, university_id: 'S1', name: 'Student One' },
        activities: [
            { activity_id: 102, parent_activity_id: 101, role_label: 'Audience', title: 'Annual Hackathon 2026', start_date: '2026-12-30T14:00:00Z', total_sessions: 2, completed_sessions: 1 },
            { activity_id: 105, title: 'Standalone', start_date: '2026-12-30T14:00:00Z', total_sessions: 1, completed_sessions: 1 },
        ],
        total: 2,
    });
    assert.equal(mapped.activities[0].parent_activity_id, 101);
    assert.equal(mapped.activities[0].role_label, 'Audience');
    assert.equal(mapped.activities[1].parent_activity_id, null);
    assert.equal(mapped.activities[1].role_label, null);
});

test('volunteer models map role labels for scan log, manual search and manual mark', () => {
    const scan = volunteer.mapVolunteerScan({
        student_name: 'Audience One',
        university_student_id: '2023-0042',
        scanned_at: '2026-12-30T16:05:00Z',
        window_number: 1,
        matched_activity_id: 102,
        role_label: 'Audience',
    });
    assert.equal(scan.matchedActivityId, 102);
    assert.equal(scan.roleLabel, 'Audience');

    const legacyScan = volunteer.mapVolunteerScan({
        student_name: 'Legacy',
        university_student_id: '2023-0001',
        scanned_at: '2026-12-30T16:05:00Z',
        window_number: 1,
    });
    assert.equal(legacyScan.matchedActivityId, null);
    assert.equal(legacyScan.roleLabel, null);

    const registered = volunteer.mapRegisteredStudent({
        student_id: 9,
        university_id: '2023-0043',
        name: 'Walk-in Fan',
        department: 'CST',
        year: 2,
        activity_id: 102,
        role_label: 'Audience',
        is_walk_in_candidate: true,
    });
    assert.equal(registered.activityId, 102);
    assert.equal(registered.roleLabel, 'Audience');
    assert.equal(registered.isWalkInCandidate, true);

    const legacyRegistered = volunteer.mapRegisteredStudent({ student_id: 1, name: 'A' });
    assert.equal(legacyRegistered.activityId, null);
    assert.equal(legacyRegistered.roleLabel, null);
    assert.equal(legacyRegistered.isWalkInCandidate, false);

    const mark = volunteer.mapManualMarkResponse({
        success: true,
        marked_at: '2026-12-30T16:06:00Z',
        message: 'Checked in',
        matched_activity_id: 102,
        role_label: 'Audience',
    });
    assert.equal(mark.matchedActivityId, 102);
    assert.equal(mark.roleLabel, 'Audience');

    assert.equal(volunteer.extractErrorCode({ details: { code: 'WINDOW_CLOSED' } }), 'WINDOW_CLOSED');
    assert.equal(volunteer.extractErrorCode({ code: 'CANCELLED_FROM_EVENT' }), 'CANCELLED_FROM_EVENT');
});
