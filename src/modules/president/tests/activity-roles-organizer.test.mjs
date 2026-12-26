import test from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../../student/tests/social-harness.mjs';
import { pageHarness, flush } from '../../volunteer/tests/special-check-harness.mjs';

const roleHelpers = harness().load('app/data/models/activity-roles.ts');
const orgUtils = harness().load('modules/president/utils/activity-roles.ts');

const participantRole = {
    id: 1,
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
    registration_open: '2099-12-01T00:00:00Z',
    registration_close: '2099-12-29T00:00:00Z',
    start_date: '2099-12-30T14:00:00Z',
    end_date: '2099-12-30T18:00:00Z',
    eligible_session_ids: [501, 502],
};
const draftAudienceRole = {
    id: 2,
    role_label: 'Audience',
    status: 'DRAFT',
    entry_mode: 'WALK_IN',
    registration_mode: 'INDIVIDUAL',
    max_participants: null,
    max_teams: null,
    current_participants: 0,
    confirmed_team_count: 0,
    has_waitlist: false,
    requires_approval: false,
    registration_open: null,
    registration_close: null,
    start_date: '2099-12-30T14:00:00Z',
    end_date: '2099-12-30T18:00:00Z',
    eligible_session_ids: [502],
};

function hostSessions() {
    return [
        {
            id: 501,
            activity_id: 1,
            session_number: 1,
            session_date: '2099-12-30',
            start_time: '2099-12-30T14:00:00Z',
            end_time: '2099-12-30T16:00:00Z',
            location: 'Lab 1',
            status: 'SCHEDULED',
            applies_to_all_roles: true,
            eligible_activity_ids: [1, 2],
        },
        {
            id: 502,
            activity_id: 1,
            session_number: 2,
            session_date: '2099-12-30',
            start_time: '2099-12-30T16:00:00Z',
            end_time: '2099-12-30T18:00:00Z',
            location: 'Hall A',
            status: 'SCHEDULED',
            applies_to_all_roles: false,
            eligible_activity_ids: [1],
        },
    ];
}

function hostDetail(overrides = {}) {
    return {
        id: 1,
        org_id: 7,
        org_name: 'CS Club',
        title: 'Annual Hackathon 2099',
        description: 'Shared event description',
        category: 'Technology',
        status: 'PUBLISHED',
        entry_mode: 'REGISTERED',
        registration_mode: 'TEAM',
        parent_activity_id: null,
        role_label: 'Participant',
        parent_summary: null,
        related_roles: [participantRole, draftAudienceRole],
        max_participants: null,
        max_teams: 12,
        team_size_min: 2,
        team_size_max: 4,
        max_waitlisted_teams: 2,
        has_waitlist: false,
        waitlist_max: null,
        requires_approval: true,
        registration_open: '2099-12-01T00:00:00Z',
        registration_close: '2099-12-29T00:00:00Z',
        sessions: hostSessions(),
        ...overrides,
    };
}

function childDetail(overrides = {}) {
    return hostDetail({
        id: 2,
        title: 'Watch Live',
        role_label: 'Audience',
        parent_activity_id: 1,
        parent_summary: { id: 1, title: 'Annual Hackathon 2099', description: 'Shared event description', category: 'Technology', org_id: 7, org_name: 'CS Club', status: 'PUBLISHED' },
        entry_mode: 'WALK_IN',
        registration_mode: 'INDIVIDUAL',
        related_roles: [participantRole, draftAudienceRole],
        sessions: [hostSessions()[1]],
        ...overrides,
    });
}

const sessionStats = {
    session_id: 501,
    session_number: 1,
    session_date: '2099-12-30',
    activity_id: 1,
    activity_name: 'Annual Hackathon 2099',
    total_registered: 44,
    total_windows: 1,
    completion_stats: { completed_all: 20, completed_partial: 4, completed_none: 20 },
    windows: [],
    role_breakdown: [],
};

test('create role payload builder matches the frozen walk-in contract body exactly', () => {
    const payload = orgUtils.buildCreateActivityRolePayload({
        roleLabel: 'Audience',
        hostRoleLabel: 'Participant',
        hostHasRoleLabel: false,
        title: 'Annual Hackathon 2026',
        description: 'Watch live demos and vote for finalists',
        entryMode: 'WALK_IN',
        registrationMode: 'TEAM',
        teamSizeMin: '2',
        teamSizeMax: '4',
        maxTeams: '10',
        maxWaitlistedTeams: '3',
        maxParticipants: '99',
        hasWaitlist: true,
        waitlistMax: '5',
        requiresApproval: true,
        eligibleSessionIds: [502],
        hostRegistrationOpen: '2026-12-01T00:00:00Z',
        hostRegistrationClose: '2026-12-29T00:00:00Z',
    });
    assert.deepEqual(payload, {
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
    });
});

test('create role payload builder handles team, individual and host defaults', () => {
    const team = orgUtils.buildCreateActivityRolePayload({
        roleLabel: ' Participant ',
        hostRoleLabel: 'Ignored',
        hostHasRoleLabel: true,
        title: 'Annual Hackathon 2099',
        description: '',
        entryMode: 'REGISTERED',
        registrationMode: 'TEAM',
        teamSizeMin: '2',
        teamSizeMax: '4',
        maxTeams: '12',
        maxWaitlistedTeams: '3',
        maxParticipants: '50',
        hasWaitlist: true,
        waitlistMax: '10',
        requiresApproval: true,
        eligibleSessionIds: [501, 502],
        hostRegistrationOpen: '2099-12-01T00:00:00Z',
        hostRegistrationClose: '2099-12-29T00:00:00Z',
    });
    assert.equal(team.role_label, 'Participant');
    assert.equal('host_role_label' in team, false);
    assert.equal(team.registration_mode, 'TEAM');
    assert.equal(team.team_size_min, 2);
    assert.equal(team.team_size_max, 4);
    assert.equal(team.max_teams, 12);
    assert.equal(team.max_waitlisted_teams, 3);
    assert.equal(team.max_participants, null);
    assert.equal(team.has_waitlist, true);
    assert.equal(team.waitlist_max, null);
    assert.equal(team.requires_approval, false);
    assert.equal(team.registration_open, '2099-12-01T00:00:00Z');
    assert.equal(team.registration_close, '2099-12-29T00:00:00Z');
    assert.deepEqual(team.eligible_session_ids, [501, 502]);
    assert.equal(team.description, null);

    const teamWithoutWaitlist = orgUtils.buildCreateActivityRolePayload({
        ...({
            roleLabel: 'Participant',
            hostRoleLabel: 'Participant',
            hostHasRoleLabel: false,
            title: '',
            description: '',
            entryMode: 'REGISTERED',
            registrationMode: 'TEAM',
            teamSizeMin: '2',
            teamSizeMax: '4',
            maxTeams: '12',
            maxWaitlistedTeams: '3',
            maxParticipants: '',
            hasWaitlist: false,
            waitlistMax: '',
            requiresApproval: true,
            eligibleSessionIds: [],
            hostRegistrationOpen: null,
            hostRegistrationClose: null,
        }),
    });
    assert.equal(teamWithoutWaitlist.has_waitlist, false);
    assert.equal(teamWithoutWaitlist.max_waitlisted_teams, null);
    assert.equal(teamWithoutWaitlist.requires_approval, false);

    const individual = orgUtils.buildCreateActivityRolePayload({
        roleLabel: 'Volunteer',
        hostRoleLabel: '',
        hostHasRoleLabel: false,
        title: '',
        description: 'Help run the event',
        entryMode: 'REGISTERED',
        registrationMode: 'INDIVIDUAL',
        teamSizeMin: '2',
        teamSizeMax: '4',
        maxTeams: '12',
        maxWaitlistedTeams: '3',
        maxParticipants: '25',
        hasWaitlist: true,
        waitlistMax: '8',
        requiresApproval: false,
        eligibleSessionIds: [],
        hostRegistrationOpen: null,
        hostRegistrationClose: null,
    });
    assert.equal(individual.host_role_label, 'Participant');
    assert.equal('title' in individual, false);
    assert.equal(individual.registration_mode, 'INDIVIDUAL');
    assert.equal(individual.max_participants, 25);
    assert.equal(individual.has_waitlist, true);
    assert.equal(individual.waitlist_max, 8);
    assert.equal(individual.team_size_min, null);
    assert.equal(individual.team_size_max, null);
    assert.equal(individual.max_teams, null);
    assert.equal(individual.max_waitlisted_teams, null);
    assert.equal(individual.eligible_session_ids, null);
    assert.equal(individual.requires_approval, false);
});

test('create role validator rejects invalid labels, titles and capacity settings', () => {
    const base = {
        roleLabel: 'Audience',
        hostRoleLabel: 'Participant',
        hostHasRoleLabel: false,
        title: '',
        description: '',
        entryMode: 'REGISTERED',
        registrationMode: 'TEAM',
        teamSizeMin: '2',
        teamSizeMax: '4',
        maxTeams: '12',
        maxWaitlistedTeams: '3',
        maxParticipants: '',
        hasWaitlist: true,
        waitlistMax: '',
        requiresApproval: false,
        eligibleSessionIds: [501],
        hostRegistrationOpen: null,
        hostRegistrationClose: null,
    };
    assert.match(orgUtils.validateCreateRoleForm({ ...base, roleLabel: '' }), /Role label is required/i);
    assert.match(orgUtils.validateCreateRoleForm({ ...base, roleLabel: 'x'.repeat(61) }), /60/);
    assert.match(orgUtils.validateCreateRoleForm({ ...base, title: 'ab' }), /at least 3/i);
    assert.match(orgUtils.validateCreateRoleForm({ ...base, teamSizeMin: '5', teamSizeMax: '2' }), /minimum/i);
    assert.match(orgUtils.validateCreateRoleForm({ ...base, teamSizeMin: '' }), /Minimum team size is required/i);
    assert.match(orgUtils.validateCreateRoleForm({ ...base, teamSizeMax: '' }), /Maximum team size is required/i);
    assert.match(orgUtils.validateCreateRoleForm({ ...base, hasWaitlist: false }), /waitlist/i);
    assert.match(orgUtils.validateCreateRoleForm({ ...base, maxTeams: '0' }), /positive/i);
    assert.match(orgUtils.validateCreateRoleForm({ ...base, maxParticipants: '-1' }), /positive/i);
    assert.equal(orgUtils.validateCreateRoleForm(base), '');
    assert.equal(orgUtils.validateCreateRoleForm({ ...base, entryMode: 'WALK_IN' }), '');
});

test('session role payloads and link payloads match the frozen wire contract', () => {
    assert.deepEqual(orgUtils.buildSetSessionRolesPayload(true, [1, 2]), {
        applies_to_all_roles: true,
        activity_ids: [],
    });
    assert.deepEqual(orgUtils.buildSetSessionRolesPayload(false, [1]), {
        applies_to_all_roles: false,
        activity_ids: [1],
    });
    assert.deepEqual(orgUtils.buildLinkActivityRolePayload({
        childActivityId: 205,
        roleLabel: ' Audience ',
        hostRoleLabel: 'Participant',
        hostHasRoleLabel: false,
        eligibleSessionIds: [502],
    }), {
        child_activity_id: 205,
        role_label: 'Audience',
        host_role_label: 'Participant',
        eligible_session_ids: [502],
    });
    assert.deepEqual(orgUtils.buildLinkActivityRolePayload({
        childActivityId: 205,
        roleLabel: 'Audience',
        hostRoleLabel: 'Ignored',
        hostHasRoleLabel: true,
        eligibleSessionIds: [],
    }), {
        child_activity_id: 205,
        role_label: 'Audience',
        eligible_session_ids: null,
    });

    assert.match(orgUtils.validateHostSessionSelection([], [501, 502]), /at least one Host session/i);
    assert.equal(orgUtils.validateHostSessionSelection([], []), '');
    assert.equal(orgUtils.validateHostSessionSelection([501], [501, 502]), '');
    assert.match(orgUtils.validateHostSessionSelection([999], [501, 502]), /at least one Host session/i);
});

test('link candidate filtering keeps only same-org standalone DRAFT or PUBLISHED activities', () => {
    const candidates = orgUtils.filterLinkableActivities([
        { id: 1, org_id: 7, parent_activity_id: null, status: 'PUBLISHED', title: 'Host' },
        { id: 205, org_id: 7, parent_activity_id: null, status: 'DRAFT', title: 'Draft standalone' },
        { id: 206, org_id: 7, parent_activity_id: null, status: 'PUBLISHED', title: 'Published standalone' },
        { id: 207, org_id: 7, parent_activity_id: null, status: 'COMPLETED', title: 'Done' },
        { id: 208, org_id: 7, parent_activity_id: null, status: 'CANCELLED', title: 'Cancelled' },
        { id: 2, org_id: 7, parent_activity_id: 1, status: 'PUBLISHED', title: 'Linked child' },
        { id: 210, org_id: 7, parent_activity_id: null, status: 'PUBLISHED', title: 'Cluster host', related_roles: [participantRole, draftAudienceRole] },
        { id: 209, org_id: 8, parent_activity_id: null, status: 'PUBLISHED', title: 'Other org' },
    ], 1, 7);
    assert.deepEqual(candidates.map((item) => item.id), [205, 206]);
});

test('role action error parsing surfaces canonical 409 codes and overlap details', () => {
    const overlap = orgUtils.parseRoleActionError({
        statusCode: 409,
        data: {
            detail: 'Students are actively registered in both activities.',
            error_code: 'OVERLAPPING_REGISTRATIONS',
            overlap_count: 2,
            conflicting_student_ids: [42, 87],
        },
    });
    assert.equal(overlap.code, 'OVERLAPPING_REGISTRATIONS');
    assert.equal(overlap.overlapCount, 2);
    assert.deepEqual(overlap.conflictingStudentIds, [42, 87]);
    assert.match(overlap.message, /2 students/i);
    assert.match(overlap.message, /42, 87/);

    const walkIn = orgUtils.parseRoleActionError({
        statusCode: 409,
        data: { details: { code: 'WALK_IN_ROLE_ALREADY_EXISTS' }, detail: 'Walk-in exists' },
    });
    assert.equal(walkIn.code, 'WALK_IN_ROLE_ALREADY_EXISTS');
    assert.match(walkIn.message, /one walk-in role/i);

    const duplicate = orgUtils.parseRoleActionError({
        statusCode: 409,
        data: { details: { error_code: 'DUPLICATE_ROLE_LABEL' }, detail: 'Duplicate' },
    });
    assert.equal(duplicate.code, 'DUPLICATE_ROLE_LABEL');
    assert.match(duplicate.message, /role label/i);

    const child = orgUtils.parseRoleActionError({
        statusCode: 400,
        data: { error_code: 'CHILD_SESSIONS_MANAGED_ON_HOST' },
    });
    assert.equal(child.code, 'CHILD_SESSIONS_MANAGED_ON_HOST');
    assert.match(child.message, /managed on the Host/i);

    const generic = orgUtils.parseRoleActionError({ statusCode: 500, data: { detail: 'Boom' } });
    assert.equal(generic.code, '');
    assert.equal(generic.message, 'Boom');
});

const orgRole = {
    org_id: 7,
    org_name: 'CS Club',
    role: 'PRESIDENT',
    is_active: true,
    is_acting: false,
    can_manage_members: true,
    powers: ['activity.create', 'activity.edit', 'activity.publish', 'activity.read_internal', 'attendance.manage', 'attendance.read_stats', 'registration.read', 'registration.review', 'volunteer.manage'],
};

function makePresidentHarness({ detail = hostDetail(), presidentApi = {}, activitiesApi = {}, uni: uniOverrides = {} } = {}) {
    const calls = { createRole: [], linkRole: [], unlinkRole: [], setSessionRoles: [], getActivities: [], getActivityRoles: [], navigate: [], toasts: [], modals: [] };
    const h = pageHarness('src/modules/president/pages/president-activity-detail.vue', {
        '@/app/data/api/auth.api': {
            meRequest: async () => ({ id: 'user-1', organization_roles: [orgRole] }),
        },
        '@/app/data/api/activities.api': {
            getActivities: async (params) => { calls.getActivities.push(params); return []; },
            getActivityRoles: async (activityId) => { calls.getActivityRoles.push(activityId); return { host_activity_id: 1, roles: [participantRole, draftAudienceRole] }; },
            ...activitiesApi,
        },
        '@/app/data/api/president.api': {
            getActivityDetailForPresident: async () => detail,
            getSessionWindows: async () => [],
            getSessionAttendanceStats: async () => sessionStats,
            createActivityRole: async (hostId, payload) => { calls.createRole.push([hostId, payload]); return childDetail({ id: 3, role_label: 'Volunteer' }); },
            linkActivityRole: async (hostId, payload) => { calls.linkRole.push([hostId, payload]); return childDetail({ id: 205 }); },
            unlinkActivityRole: async (hostId, childId) => { calls.unlinkRole.push([hostId, childId]); return { unlinked: true, host_activity_id: hostId, child_activity_id: childId }; },
            setSessionRoles: async (hostId, sessionId, payload) => {
                calls.setSessionRoles.push([hostId, sessionId, payload]);
                const base = hostSessions().find((session) => session.id === sessionId);
                return {
                    ...base,
                    applies_to_all_roles: payload.applies_to_all_roles,
                    eligible_activity_ids: payload.applies_to_all_roles ? [1, 2] : payload.activity_ids,
                };
            },
            ...presidentApi,
        },
        '@/app/core/services/president-shortcut.service': { rememberPresidentShortcut() {}, removePresidentShortcut() {}, hasPresidentShortcut: () => true },
        '../components/president-volunteer-manager.vue': { default: { props: ['sessionId', 'orgId', 'trigger'], setup: () => () => null } },
        uni: {
            showToast: (opts) => calls.toasts.push(opts.title),
            showModal: (opts) => { calls.modals.push(opts.title); opts.success?.({ confirm: true }); },
            navigateTo: (opts) => calls.navigate.push(opts.url),
            navigateBack() {},
            redirectTo() {},
            reLaunch() {},
            stopPullDownRefresh() {},
            setClipboardData() {},
            ...uniOverrides,
        },
    });
    return { ...h, calls };
}

test('host organizer detail renders Roles, child unlink, and session role eligibility controls', async () => {
    const h = makePresidentHarness();
    await h.fire('onLoad', { activityId: 1 });
    await flush();
    const html = await h.html({
        'up-switch': { props: ['modelValue'], setup: () => () => null },
        'up-tag': { props: ['text'], setup: () => () => null },
    });
    assert.match(html, /class="roles-section"/);
    assert.match(html, />\+ Add Role</);
    assert.match(html, /Link Existing Activity/);
    assert.match(html, /Host/);
    assert.match(html, /Audience/);
    assert.match(html, />Unlink</);
    assert.match(html, /All roles/);
    assert.match(html, /Session roles/);
    assert.match(html, /class="role-check-row[^"]*"[^>]*role="checkbox"|role="checkbox"[^>]*class="role-check-row/);

    const firstSession = h.state.activity.value.sessions[0];
    await h.state.toggleSessionAllRoles(firstSession);
    await flush();
    assert.deepEqual(h.calls.setSessionRoles.at(-1), [1, 501, { applies_to_all_roles: false, activity_ids: [1, 2] }]);
    assert.equal(h.state.sessionRoleStates[501].appliesToAll, false);

    await h.state.toggleSessionRole(h.state.activity.value.sessions[0], 2);
    await flush();
    assert.deepEqual(h.calls.setSessionRoles.at(-1), [1, 501, { applies_to_all_roles: false, activity_ids: [1] }]);
    assert.deepEqual(h.state.sessionRoleStates[501].selectedActivityIds, [1]);

    await h.state.toggleSessionRole(h.state.activity.value.sessions[0], 1);
    await flush();
    assert.equal(h.calls.setSessionRoles.length, 2);
    assert.match(h.state.sessionRoleStates[501].error, /at least one role/i);

    await h.state.toggleSessionAllRoles(h.state.activity.value.sessions[0]);
    await flush();
    assert.deepEqual(h.calls.setSessionRoles.at(-1), [1, 501, { applies_to_all_roles: true, activity_ids: [] }]);
});

test('add role defaults all Host sessions checked and submits the frozen payload', async () => {
    const roles = [participantRole, draftAudienceRole];
    const h = makePresidentHarness({
        activitiesApi: { getActivityRoles: async (activityId) => ({ host_activity_id: activityId, roles }) },
        presidentApi: {
            createActivityRole: async (hostId, payload) => {
                h.calls.createRole.push([hostId, payload]);
                roles.push({ ...draftAudienceRole, id: 3, role_label: 'Volunteer', status: 'DRAFT', entry_mode: 'REGISTERED', registration_mode: 'INDIVIDUAL', eligible_session_ids: [501, 502] });
                return childDetail({ id: 3, role_label: 'Volunteer' });
            },
        },
    });
    await h.fire('onLoad', { activityId: 1 });
    await flush();
    h.state.openAddRole();
    await flush();
    assert.deepEqual(h.state.addRoleForm.eligibleSessionIds, [501, 502]);
    let html = await h.html({ 'up-switch': { props: ['modelValue'], setup: () => () => null } });
    assert.match(html, /Add Role/);
    assert.match(html, /Role label/);
    assert.match(html, /Eligible Host sessions/);
    assert.match(html, /aria-checked="true"/);

    h.state.addRoleForm.roleLabel = 'Volunteer';
    h.state.addRoleForm.description = 'Help run the event';
    h.state.addRoleForm.entryMode = 'REGISTERED';
    h.state.addRoleForm.registrationMode = 'INDIVIDUAL';
    h.state.addRoleForm.maxParticipants = '25';
    h.state.addRoleForm.requiresApproval = false;
    await h.state.submitCreateRole();
    await flush();
    assert.equal(h.calls.createRole.length, 1);
    assert.deepEqual(h.calls.createRole[0], [1, {
        role_label: 'Volunteer',
        host_role_label: 'Participant',
        description: 'Help run the event',
        entry_mode: 'REGISTERED',
        registration_mode: 'INDIVIDUAL',
        team_size_min: null,
        team_size_max: null,
        max_teams: null,
        max_waitlisted_teams: null,
        max_participants: 25,
        has_waitlist: false,
        waitlist_max: null,
        requires_approval: false,
        questionnaire_schema: {},
        reviewer_emails: [],
        registration_open: '2099-12-01T00:00:00Z',
        registration_close: '2099-12-29T00:00:00Z',
        priority_departments: [],
        priority_academic_levels: [],
        required_platform_for_competition: null,
        eligible_session_ids: [501, 502],
    }]);
    html = await h.html({ 'up-switch': { props: ['modelValue'], setup: () => () => null } });
    assert.match(html, /Volunteer/);
    assert.equal(h.state.showAddRole.value, false);
});

test('add role surfaces duplicate role label and walk-in errors clearly', async () => {
    const h = makePresidentHarness({
        presidentApi: {
            createActivityRole: async () => {
                throw { statusCode: 409, data: { detail: 'Duplicate', error_code: 'DUPLICATE_ROLE_LABEL' } };
            },
        },
    });
    await h.fire('onLoad', { activityId: 1 });
    await flush();
    h.state.openAddRole();
    await flush();
    h.state.addRoleForm.roleLabel = 'Participant';
    await h.state.submitCreateRole();
    await flush();
    assert.equal(h.state.roleFormErrorCode.value, 'DUPLICATE_ROLE_LABEL');
    const html = await h.html({ 'up-switch': { props: ['modelValue'], setup: () => () => null } });
    assert.match(html, /DUPLICATE_ROLE_LABEL/);
    assert.match(html, /role label is already used/i);
});

test('link existing activity loads same-org standalone candidates and shows overlap errors', async () => {
    const linkError = {
        statusCode: 409,
        data: {
            detail: 'Students are actively registered in both activities.',
            error_code: 'OVERLAPPING_REGISTRATIONS',
            overlap_count: 2,
            conflicting_student_ids: [42, 87],
        },
    };
    let shouldFail = false;
    const hostRow = { ...hostDetail(), parent_activity_id: null };
    const draftRow = { id: 205, org_id: 7, parent_activity_id: null, status: 'DRAFT', title: 'Existing Workshop', entry_mode: 'REGISTERED', registration_mode: 'INDIVIDUAL', current_participants: 0 };
    const publishedRow = { id: 206, org_id: 7, parent_activity_id: null, status: 'PUBLISHED', title: 'Published Standalone', entry_mode: 'REGISTERED', registration_mode: 'INDIVIDUAL', current_participants: 0 };
    const h = makePresidentHarness({
        activitiesApi: {
            getActivities: async (params) => {
                h.calls.getActivities.push(params);
                if (params.status === 'DRAFT') return [draftRow, hostRow];
                if (params.status === 'PUBLISHED') {
                    return [
                        hostRow,
                        publishedRow,
                        { id: 207, org_id: 8, parent_activity_id: null, status: 'PUBLISHED', title: 'Other Org Event', entry_mode: 'REGISTERED', registration_mode: 'INDIVIDUAL', current_participants: 0 },
                        { id: 2, org_id: 7, parent_activity_id: 1, status: 'PUBLISHED', title: 'Child', entry_mode: 'WALK_IN', registration_mode: 'INDIVIDUAL', current_participants: 0 },
                    ];
                }
                return [];
            },
        },
        presidentApi: {
            linkActivityRole: async (hostId, payload) => {
                h.calls.linkRole.push([hostId, payload]);
                if (shouldFail) throw linkError;
                return childDetail({ id: 205 });
            },
        },
    });
    await h.fire('onLoad', { activityId: 1 });
    await flush();
    h.state.openLinkRole();
    await flush();
    assert.deepEqual(h.calls.getActivities, [
        { org_id: 7, status: 'PUBLISHED', limit: 100, include_children: false },
        { org_id: 7, status: 'DRAFT', limit: 100, include_children: false },
    ]);
    assert.deepEqual(h.state.linkCandidates.value.map((item) => item.id), [206, 205]);
    h.state.selectLinkCandidate(h.state.linkCandidates.value.find((item) => item.id === 205));
    assert.deepEqual(h.state.linkRoleForm.eligibleSessionIds, [501, 502]);
    h.state.linkRoleForm.roleLabel = 'Audience';
    shouldFail = true;
    await h.state.submitLinkRole();
    await flush();
    assert.equal(h.state.linkFormErrorCode.value, 'OVERLAPPING_REGISTRATIONS');
    let html = await h.html({ 'up-switch': { props: ['modelValue'], setup: () => () => null } });
    assert.match(html, /OVERLAPPING_REGISTRATIONS/);
    assert.match(html, /2 students/i);
    assert.match(html, /Existing Workshop/);
    assert.match(html, /Published Standalone/);

    shouldFail = false;
    await h.state.submitLinkRole();
    await flush();
    assert.deepEqual(h.calls.linkRole.at(-1), [1, {
        child_activity_id: 205,
        role_label: 'Audience',
        host_role_label: 'Participant',
        eligible_session_ids: [501, 502],
    }]);
    assert.equal(h.state.showLinkRole.value, false);
});

test('add role and link role require at least one Host session when the Host has sessions', async () => {
    const h = makePresidentHarness();
    await h.fire('onLoad', { activityId: 1 });
    await flush();

    h.state.openAddRole();
    await flush();
    h.state.addRoleForm.roleLabel = 'Volunteer';
    h.state.addRoleForm.eligibleSessionIds = [];
    await h.state.submitCreateRole();
    await flush();
    assert.equal(h.calls.createRole.length, 0);
    assert.match(h.state.roleFormError.value, /Select at least one Host session/i);

    h.state.showAddRole.value = false;
    h.state.openLinkRole();
    await flush();
    h.state.selectLinkCandidate({ id: 205, title: 'Existing Workshop', status: 'DRAFT' });
    h.state.linkRoleForm.roleLabel = 'Audience';
    h.state.linkRoleForm.eligibleSessionIds = [];
    await h.state.submitLinkRole();
    await flush();
    assert.equal(h.calls.linkRole.length, 0);
    assert.match(h.state.linkFormError.value, /Select at least one Host session/i);
});

test('unlink is only available for DRAFT child roles and calls the unlink endpoint', async () => {
    const h = makePresidentHarness();
    await h.fire('onLoad', { activityId: 1 });
    await flush();
    h.state.confirmUnlinkRole({ ...draftAudienceRole, status: 'PUBLISHED' });
    await flush();
    assert.equal(h.calls.unlinkRole.length, 0);

    h.state.confirmUnlinkRole(draftAudienceRole);
    await flush();
    assert.deepEqual(h.calls.unlinkRole.at(-1), [1, 2]);
});

test('terminal host activities keep the Roles summary read-only', async () => {
    const h = makePresidentHarness({ detail: hostDetail({ status: 'COMPLETED' }) });
    await h.fire('onLoad', { activityId: 1 });
    await flush();
    const html = await h.html({ 'up-switch': { props: ['modelValue'], setup: () => () => null } });
    assert.match(html, /class="roles-section"/);
    assert.doesNotMatch(html, />\+ Add Role</);
    assert.doesNotMatch(html, /Link Existing Activity/);
});

test('child organizer detail explains sessions are managed on Host and links back to Host', async () => {
    const h = makePresidentHarness({ detail: childDetail() });
    await h.fire('onLoad', { activityId: 2 });
    await flush();
    const html = await h.html({ 'up-switch': { props: ['modelValue'], setup: () => () => null } });
    assert.match(html, /Sessions are managed on the Host activity/i);
    assert.match(html, /Open Host/);
    assert.match(html, /Annual Hackathon 2099/);
    assert.doesNotMatch(html, />\+ Add</);
    assert.doesNotMatch(html, /class="roles-section"/);
    assert.doesNotMatch(html, /All roles/);
    h.state.openHostActivity();
    assert.match(h.calls.navigate.at(-1), /president-activity-detail\?activityId=1/);
});

function statsHarness() {
    const sessionStatsWithRoles = {
        ...sessionStats,
        session_date: '2099-12-30',
        start_time: '2099-12-30T14:00:00Z',
        end_time: '2099-12-30T16:00:00Z',
        windows: [
            { window_id: 700, window_number: 1, opens_at: '2099-12-30T14:00:00Z', closes_at: '2099-12-30T14:30:00Z', is_active: false, is_expired: true, total_scanned: 26, scan_percentage: 59 },
        ],
        role_breakdown: [
            { activity_id: 1, role_label: 'Participant', total_registered: 30, total_attended: 20 },
            { activity_id: 2, role_label: 'Audience', total_registered: 14, total_attended: 0 },
        ],
    };
    const windowStats = {
        window_id: 700,
        window_number: 1,
        opens_at: '2099-12-30T14:00:00Z',
        closes_at: '2099-12-30T14:30:00Z',
        is_active: false,
        is_expired: true,
        activity_id: 1,
        activity_name: 'Annual Hackathon 2099',
        session_number: 1,
        total_registered: 44,
        total_scanned: 26,
        role_breakdown: [
            { activity_id: 1, role_label: 'Participant', total_registered: 30, total_attended: 26 },
            { activity_id: 2, role_label: 'Audience', total_registered: 14, total_attended: 0 },
        ],
        students: [
            { student_id: 1, student_number: 'S1', name: 'Alice Zhang', activity_id: 1, role_label: 'Participant', scanned: true, scanned_at: '2099-12-30T14:05:00Z' },
            { student_id: 2, student_number: 'S2', name: 'Bob Li', activity_id: 2, role_label: 'Audience', scanned: false },
        ],
    };
    return pageHarness('src/modules/president/pages/president-session-stats.vue', {
        '@/app/data/api/auth.api': { meRequest: async () => ({ id: 'user-1', organization_roles: [orgRole] }) },
        '@/app/data/api/president.api': {
            getSessionAttendanceStats: async () => sessionStatsWithRoles,
            getWindowAttendanceStats: async () => windowStats,
        },
        '@/app/core/services/president-shortcut.service': { rememberPresidentShortcut() {}, removePresidentShortcut() {}, hasPresidentShortcut: () => true },
        uni: { showToast() {}, navigateTo() {}, redirectTo() {}, reLaunch() {} },
    });
}

test('session stats show role breakdown, role filter pills, window role rows and student role badges', async () => {
    const h = statsHarness();
    await h.fire('onLoad', { activityId: 1, sessionId: 501 });
    await flush();
    let html = await h.html();
    assert.match(html, /Attendance by role/);
    assert.match(html, /20 \/ 30/);
    assert.match(html, /0 \/ 14/);
    assert.match(html, /class="role-filter-row"/);
    assert.match(html, />All</);
    assert.match(html, />Participant</);
    assert.match(html, />Audience</);
    assert.match(html, /class="window-role-row"/);

    h.state.toggleCompletionFilter('FULL');
    await flush();
    html = await h.html();
    assert.match(html, /Alice Zhang/);
    assert.doesNotMatch(html, /Bob Li/);
    assert.match(html, /student-role-badge/);
    assert.match(html, /Participant/);

    h.state.toggleRoleFilter('Audience');
    await flush();
    html = await h.html();
    assert.doesNotMatch(html, /Alice Zhang/);
    assert.doesNotMatch(html, /Bob Li/);

    h.state.toggleCompletionFilter('NONE');
    await flush();
    html = await h.html();
    assert.match(html, /Bob Li/);
    assert.doesNotMatch(html, /Alice Zhang/);
    assert.match(html, /Audience/);

    h.state.toggleRoleFilter('Audience');
    await flush();
    html = await h.html();
    assert.match(html, /Bob Li/);
    assert.doesNotMatch(html, /Alice Zhang/);
});

test('president student lookup shows role label pill beside participation history titles', async () => {
    const h = pageHarness('src/modules/president/pages/president-student-lookup.vue', {
        '@/app/data/api/auth.api': { meRequest: async () => ({ id: 'user-1', organization_roles: [orgRole] }) },
        '@/app/data/api/president.api': {
            searchStudents: async () => [{ student_id: 1, university_id: 'S1', name: 'Alice Zhang' }],
            getStudentOrganizationActivities: async () => ({
                student: { student_id: 1, university_id: 'S1', name: 'Alice Zhang' },
                activities: [{ activity_id: 2, parent_activity_id: 1, role_label: 'Audience', title: 'Annual Hackathon 2099', start_date: '2099-12-30T14:00:00Z', total_sessions: 2, completed_sessions: 1 }],
                total: 1,
            }),
        },
        '@/app/core/services/president-shortcut.service': { rememberPresidentShortcut() {}, removePresidentShortcut() {}, hasPresidentShortcut: () => true },
        uni: { showToast() {}, navigateTo() {}, redirectTo() {}, reLaunch() {} },
    });
    await h.fire('onLoad');
    await flush();
    await h.state.chooseStudent({ student_id: 1, university_id: 'S1', name: 'Alice Zhang' });
    await flush();
    const html = await h.html();
    assert.match(html, /class="role-pill"/);
    assert.match(html, />Audience</);
});
