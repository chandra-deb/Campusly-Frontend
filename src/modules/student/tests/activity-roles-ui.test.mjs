import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { h, ref } from 'vue';
import { harness } from './social-harness.mjs';
import { pageHarness, flush, deferred } from '../../volunteer/tests/special-check-harness.mjs';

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
    requires_approval: false,
    registration_open: '2026-12-01T00:00:00Z',
    registration_close: '2026-12-29T00:00:00Z',
    start_date: '2099-12-30T14:00:00Z',
    end_date: '2099-12-30T18:00:00Z',
    eligible_session_ids: [501, 502],
};

function teamFixture(overrides = {}) {
    return {
        team_id: 41,
        activity_id: 1,
        activity_title: 'Annual Hackathon 2099',
        activity_status: 'PUBLISHED',
        activity_start_date: '2099-12-30T14:00:00',
        activity_end_date: '2099-12-30T18:00:00',
        name: 'Code Crushers',
        status: 'CONFIRMED',
        version: 3,
        leader_student_id: 7,
        members: [
            { student_id: 7, name: 'Aisha', university_id: '2023001', department: 'CST', membership_id: 101, joined_at: '2099-12-01T00:00:00' },
            { student_id: 8, name: 'Bao', university_id: '2023002', department: 'AI', membership_id: 102, joined_at: '2099-12-01T00:00:00' },
        ],
        member_count: 2,
        team_size_min: 2,
        team_size_max: 4,
        complete: true,
        queue_position: null,
        promotion_eligible: false,
        grace_started_at: null,
        grace_expires_at: null,
        withdrawal_deadline: '2099-12-29T21:00:00',
        membership_locked: false,
        server_time: '2099-12-10T10:00:00Z',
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
        ...overrides,
    };
}

function myTeamFixture(overrides = {}) {
    return {
        student_id: 7,
        team: teamFixture(),
        latest_ended: null,
        can_create_team: false,
        withdrawal_deadline: '2099-12-29T21:00:00',
        membership_locked: false,
        server_time: '2099-12-10T10:00:00Z',
        ...overrides,
    };
}

const teamActionsDisabled = {
    can_register: false,
    can_apply: false,
    can_withdraw: false,
    can_join_waitlist: false,
    can_leave_waitlist: false,
};
const audienceRole = {
    id: 2,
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
    start_date: '2099-12-30T14:00:00Z',
    end_date: '2099-12-30T18:00:00Z',
    eligible_session_ids: [502],
};
const parentSummary = {
    id: 1,
    title: 'Annual Hackathon 2099',
    description: 'Shared event description',
    category: 'Technology',
    org_id: 7,
    org_name: 'CS Club',
    status: 'PUBLISHED',
};

function registrationStatus(overrides = {}) {
    return {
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
        is_pending: false,
        is_priority_activity: false,
        is_student_priority: false,
        final_position_at: null,
        allocation_finalized: false,
        priority_finalized_at: null,
        is_student_level_priority: false,
        used_member_invite: false,
        block_reason: null,
        other_active_role: null,
        ...overrides,
    };
}

function hostDetail(overrides = {}) {
    return {
        id: 1,
        org_id: 7,
        org_name: 'CS Club',
        title: 'Annual Hackathon 2099',
        description: 'Shared event description',
        location: 'Hall A',
        category: 'Technology',
        type: 'COMPETITION',
        entry_mode: 'REGISTERED',
        registration_mode: 'TEAM',
        status: 'PUBLISHED',
        parent_activity_id: null,
        role_label: 'Participant',
        parent_summary: null,
        related_roles: [participantRole, audienceRole],
        max_participants: null,
        max_teams: 12,
        team_size_min: 2,
        team_size_max: 4,
        max_waitlisted_teams: 3,
        team_grace_seconds: 300,
        team_boundary_effective_at: '2099-12-29T21:00:00',
        team_boundary_resolved_at: null,
        capacity_unit: 'TEAM',
        confirmed_team_count: 5,
        waitlisted_team_count: 0,
        registered_member_count: 18,
        current_participants: 0,
        has_waitlist: false,
        waitlist_max: null,
        requires_approval: false,
        registration_open: '2025-12-01T09:00:00',
        registration_close: '2099-12-29T21:00:00',
        priority_departments: [],
        priority_academic_levels: [],
        priority_mode: 'NONE',
        allocation_finalized: false,
        priority_finalized_at: null,
        is_priority_activity: false,
        start_date: '2099-12-30T14:00:00',
        end_date: '2099-12-30T18:00:00',
        required_platform_for_competition: null,
        reviewer_emails: [],
        created_at: '2099-11-20T09:00:00',
        updated_at: '2099-11-20T09:00:00',
        sessions: [
            { id: 501, start_time: '2099-12-30T14:00:00', end_time: '2099-12-30T16:00:00', location: 'Lab 1', status: 'SCHEDULED', applies_to_all_roles: false, eligible_activity_ids: [1] },
            { id: 502, start_time: '2099-12-30T16:00:00', end_time: '2099-12-30T18:00:00', location: 'Hall A', status: 'SCHEDULED', applies_to_all_roles: true, eligible_activity_ids: [1, 2] },
        ],
        stamp_rules: [],
        registration_status: registrationStatus({
            user_state: 'REGISTERED',
            actions: teamActionsDisabled,
            deadlines: { withdrawal_deadline: '2099-12-29T21:00:00' },
            team_registration: myTeamFixture(),
        }),
        ...overrides,
    };
}

function audienceDetail(overrides = {}) {
    return {
        ...hostDetail(),
        id: 2,
        title: 'Watch Live',
        entry_mode: 'WALK_IN',
        registration_mode: 'INDIVIDUAL',
        parent_activity_id: 1,
        role_label: 'Audience',
        parent_summary: parentSummary,
        related_roles: [participantRole, audienceRole],
        max_teams: null,
        team_size_min: null,
        team_size_max: null,
        max_waitlisted_teams: null,
        team_grace_seconds: null,
        team_boundary_effective_at: null,
        capacity_unit: 'PERSON',
        confirmed_team_count: 0,
        waitlisted_team_count: 0,
        registered_member_count: 0,
        requires_approval: false,
        registration_open: null,
        registration_close: null,
        sessions: [
            { id: 502, start_time: '2099-12-30T16:00:00', end_time: '2099-12-30T18:00:00', location: 'Hall A', status: 'SCHEDULED', applies_to_all_roles: true, eligible_activity_ids: [1, 2] },
        ],
        registration_status: registrationStatus({
            other_active_role: {
                activity_id: 1,
                role_label: 'Participant',
                user_state: 'REGISTERED',
            },
        }),
        ...overrides,
    };
}

test('role helpers format compact pills, seats and modes', () => {
    const h = harness();
    const roles = h.load('app/data/models/activity-roles.ts');
    assert.equal(roles.rolePillLabel(participantRole), 'Participant (Team)');
    assert.equal(roles.rolePillLabel(audienceRole), 'Audience (Walk-in)');
    assert.equal(roles.rolePillLabel({ ...audienceRole, role_label: 'Volunteer', entry_mode: 'REGISTERED', registration_mode: 'INDIVIDUAL' }), 'Volunteer');
    assert.equal(roles.roleSeatsLabel(participantRole), '5/12 teams');
    assert.equal(roles.roleSeatsLabel(audienceRole), '14 joined');
    assert.equal(roles.roleModeLabel(participantRole), 'Team');
    assert.equal(roles.roleModeLabel(audienceRole), 'Walk-in');
    assert.equal(roles.roleEligibleSessionsLabel(participantRole), '2 sessions');
    assert.equal(roles.roleEligibleSessionsLabel(audienceRole), '1 session');
});

test('cluster role pills include host and child roles for clustered events, and stay empty for standalone cards', async () => {
    const h = harness();
    const roles = h.load('app/data/models/activity-roles.ts');
    assert.deepEqual(roles.rolePillsForActivity({ ...hostDetail() }), ['Participant (Team)', 'Audience (Walk-in)']);
    assert.deepEqual(roles.rolePillsForActivity({ ...hostDetail(), related_roles: [] }), []);
    assert.deepEqual(roles.rolePillsForActivity({ ...hostDetail(), related_roles: [audienceRole] }), ['Participant (Team)', 'Audience (Walk-in)']);

    const browseHtml = await (() => {
        const discovery = {
            items: ref([hostDetail(), { ...hostDetail(), id: 9, title: 'Standalone Night', related_roles: [], role_label: null }]),
            loading: ref(false),
            error: ref(''),
            now: ref(Date.parse('2099-11-16T09:00:00')),
            load: async () => {},
            setVisible: () => {},
        };
        return harness({
            '../composables/use-activity-discovery': { useActivityDiscovery: () => discovery },
            '@/app/core/services/president-shortcut.service': { hasPresidentShortcut: () => false },
            '../composables/use-president-shortcut-tab': { usePresidentShortcutTab: () => ({ isVisible: ref(false), refresh: async () => {} }) },
        }).render('modules/student/pages/activity-browse.vue');
    })();
    assert.match(browseHtml, /class="role-pill-row"/);
    assert.match(browseHtml, />Participant \(Team\)</);
    assert.match(browseHtml, />Audience \(Walk-in\)</);
    const standaloneSegment = browseHtml.slice(browseHtml.indexOf('Standalone Night'));
    assert.doesNotMatch(standaloneSegment.slice(0, standaloneSegment.indexOf('</uni-button>') >= 0 ? standaloneSegment.indexOf('</uni-button>') : 600), /role-pill/);

    const cardHtml = await harness().render('modules/student/components/activity-discovery-card.vue', { activity: hostDetail(), now: Date.parse('2099-11-16T09:00:00') });
    assert.match(cardHtml, /Participant \(Team\)/);
    assert.match(cardHtml, /Audience \(Walk-in\)/);
    const standaloneCard = await harness().render('modules/student/components/activity-discovery-card.vue', { activity: { ...hostDetail(), title: 'Standalone Night', related_roles: [] }, now: Date.parse('2099-11-16T09:00:00') });
    assert.doesNotMatch(standaloneCard, /role-pill/);
});

const TeamPanelStub = {
    props: ['activity', 'initialState', 'otherActiveRole', 'cancelledFromEvent', 'blockReason'],
    setup: (props) => () => h('div', {
        class: 'team-panel-stub',
        'data-activity-id': props.activity?.id,
        'data-team-name': props.initialState?.team?.name ?? '',
        'data-other-role': props.otherActiveRole?.role_label ?? '',
        'data-cancelled': String(Boolean(props.cancelledFromEvent)),
        'data-block-reason': props.blockReason ?? '',
    }, 'Team Registration Panel'),
};

function testTeamPanelOverride() {
    return { default: TeamPanelStub };
}

function mountDetail({ first = hostDetail(), byId = { 1: hostDetail(), 2: audienceDetail() }, register } = {}) {
    const calls = { details: [], toasts: [], navigate: [] };
    const api = {
        getActivityDetailForStudent: async (id) => {
            calls.details.push(id);
            if (id === first.id) return first;
            return byId[id] ?? first;
        },
        leaveWaitlist: async () => {},
        registerForActivity: register ?? (async () => ({
            status: 'REGISTERED', ticket_number: 1, registered_at: '2099-12-01T00:00:00Z', activity_id: 2,
            student_id: 1, message: 'Registered', is_priority_activity: false, is_student_priority: false, used_member_invite: false,
        })),
        withdrawFromActivity: async () => {},
        getRegistrationQuestionnaire: async () => ({}),
    };
    const h = pageHarness('src/modules/student/pages/activity-detail.vue', {
        '@/app/data/api/activities.api': api,
        '@/app/data/api/http.client': { ApiError: class ApiError extends Error { constructor(message, statusCode, data) { super(message); this.statusCode = statusCode; this.data = data; } } },
        '@/app/store/auth.store': { useAuthStore: () => ({}) },
        '@/app/core/services/token.service': { getStoredUserEmail: () => null },
        '../components/application-form-modal.vue': { default: { setup: () => () => null } },
        '../components/team-registration-panel.vue': testTeamPanelOverride(),
        uni: {
            showToast: (o) => calls.toasts.push(o.title),
            navigateTo: (o) => calls.navigate.push(o.url),
            showModal: (o) => o.success?.({ confirm: true }),
        },
    });
    return { h, calls };
}

async function renderDetailHarness(h) {
    return h.html({
        ApplicationFormModal: { setup: () => () => null },
        TeamRegistrationPanel: TeamPanelStub,
        'up-loading-page': { setup: () => () => null },
        'up-empty': { setup: () => () => null },
        'up-tag': { props: ['text'], setup: (props) => () => null },
    });
}

function inactiveHostDetail(overrides = {}) {
    return hostDetail({
        registration_status: registrationStatus({
            user_state: 'NOT_REGISTERED',
            activity_state: 'REGISTRATION_OPEN',
            actions: teamActionsDisabled,
            deadlines: { withdrawal_deadline: '2099-12-29T21:00:00' },
            team_registration: myTeamFixture({ team: null, can_create_team: true }),
        }),
        ...overrides,
    });
}

test('unselected host detail shows event schedule and single-tap role picker from CTA', async () => {
    const { h, calls } = mountDetail({
        first: inactiveHostDetail(),
        byId: { 1: inactiveHostDetail(), 2: audienceDetail() },
    });
    await h.fire('onLoad', { id: '1' });
    await flush();
    let html = await renderDetailHarness(h);
    assert.doesNotMatch(html, /class="role-switcher"/);
    assert.doesNotMatch(html, /Multiple roles available/i);
    assert.doesNotMatch(html, /Tap Choose Role below/i);
    assert.equal(h.state.hasActiveRole.value, false);
    assert.equal(h.state.activeRoleId.value, null);
    assert.equal(h.state.selectedRoleId.value, null);
    assert.match(html, /Annual Hackathon 2099/);
    assert.match(html, /Event Schedule/);
    assert.match(html, /timeline-list/);
    assert.match(html, /Choose a role to see its eligible sessions/);
    assert.match(html, /Choose Role/);
    assert.match(html, /2 roles available · Walk-in available/);
    assert.doesNotMatch(html, /Quick Facts/);
    assert.doesNotMatch(html, /Registration Status/);
    assert.doesNotMatch(html, /Withdraw/);
    assert.equal(h.state.ctaConfig.value.action, 'choose_role');
    assert.deepEqual(calls.details, [1]);

    await h.state.handleCtaPress();
    await flush();
    assert.equal(h.state.showRolePicker.value, true);
    assert.equal(h.state.rolePickerSelectedId.value, null);
    html = await renderDetailHarness(h);
    assert.match(html, /Choose Your Role/);
    assert.match(html, /Choose a role to view details/i);
    assert.match(html, /does not register you yet/i);
    assert.match(html, />Participant</);
    assert.match(html, />Audience</);
    assert.match(html, /role-picker-mode">Team</);
    assert.match(html, /role-picker-mode">Walk-in</);
    assert.match(html, /2 sessions/);
    assert.match(html, /1 session/);
    assert.doesNotMatch(html, /5\/12 teams/);
    assert.doesNotMatch(html, /14 joined/);
    assert.doesNotMatch(html, /joined/i);
    assert.doesNotMatch(html, /role-picker-seats/);
    assert.match(html, /Walk-in · No registration needed · Check in with volunteer QR/i);
    assert.match(html, /class="role-picker-card/);
    assert.doesNotMatch(html, /Select a Role/);
    assert.doesNotMatch(html, /role-picker-confirm-box/);
    assert.doesNotMatch(html, /Continue with/);

    h.state.chooseRole(h.state.clusterRoles.value.find((role) => role.id === 2));
    await flush();
    assert.equal(h.state.showRolePicker.value, false);
    assert.deepEqual(calls.details, [1, 2]);
    assert.equal(h.state.activeRoleId.value, 2);
    html = await renderDetailHarness(h);
    assert.match(html, /Annual Hackathon 2099/);
    assert.doesNotMatch(html, /Watch Live/);
    assert.match(html, /Shared event description/);
    assert.doesNotMatch(html, /hero-badge-role/);
    assert.match(html, /role-chip-row/);
    assert.match(html, /Role:/);
    assert.match(html, /Audience · Walk-in/);
    assert.match(html, /Change/);
    assert.match(html, /active role/i);
    assert.match(html, /Go to Participant/);
    assert.match(html, /Walk-in Check-In/);
    assert.match(html, /No advance registration needed/i);
    assert.match(html, /volunteer(?:'|&#39;)s QR code/i);
    assert.doesNotMatch(html, /Register Now/);
    assert.doesNotMatch(html, /cta-sticky-wrap/);
    assert.match(html, />1 Session</);
    assert.doesNotMatch(html, /Lab 1/);

    await h.state.openRolePicker();
    await flush();
    assert.equal(h.state.showRolePicker.value, true);
    assert.equal(h.state.rolePickerSelectedId.value, null);
    h.state.chooseRole(h.state.clusterRoles.value.find((role) => role.id === 1));
    await flush();
    assert.equal(h.state.activeRoleId.value, 1);
    html = await renderDetailHarness(h);
    assert.match(html, /Team Registration Panel/);
    assert.match(html, /data-activity-id="1"/);
    assert.doesNotMatch(html, /Register Now/);
    assert.doesNotMatch(html, /cta-sticky-wrap/);
    assert.doesNotMatch(html, />Unavailable</);
    assert.match(html, /Participant · Team/);
});

test('switching between TEAM and WALK_IN/INDIVIDUAL roles unmounts and resets team panel state', async () => {
    const teamHost = hostDetail();
    const audience = audienceDetail({
        registration_status: registrationStatus({
            actions: teamActionsDisabled,
            other_active_role: { activity_id: 1, role_label: 'Participant', user_state: 'REGISTERED' },
        }),
    });
    const { h } = mountDetail({ first: teamHost, byId: { 1: teamHost, 2: audience } });
    await h.fire('onLoad', { id: '1' });
    await flush();
    let html = await renderDetailHarness(h);
    assert.match(html, /data-team-name="Code Crushers"/);
    assert.equal(h.state.teamState.value.team.name, 'Code Crushers');

    assert.equal(await h.state.selectRole(2), true);
    await flush();
    html = await renderDetailHarness(h);
    assert.doesNotMatch(html, /team-panel-stub/);
    assert.equal(h.state.teamState.value, null);

    assert.equal(await h.state.selectRole(1), true);
    await flush();
    html = await renderDetailHarness(h);
    assert.match(html, /data-team-name="Code Crushers"/);
    assert.match(html, /data-activity-id="1"/);

    const source = readFileSync('src/modules/student/pages/activity-detail.vue', 'utf8');
    assert.match(source, /<TeamRegistrationPanel[\s\S]*?:key="detail\.id"/);
});

test('other_active_role and cancelled_from_event block team creation cleanly', async () => {
    const teamChildDetail = (overrides = {}) => hostDetail({
        id: 3,
        title: 'Team Participant Role',
        parent_activity_id: 1,
        role_label: 'Team Participant',
        parent_summary: parentSummary,
        related_roles: [],
        ...overrides,
    });
    const otherRoleHost = teamChildDetail({
        registration_status: registrationStatus({
            user_state: 'NOT_REGISTERED',
            activity_state: 'REGISTRATION_OPEN',
            actions: teamActionsDisabled,
            deadlines: { withdrawal_deadline: '2099-12-29T21:00:00' },
            other_active_role: { activity_id: 2, role_label: 'Audience', user_state: 'REGISTERED' },
            team_registration: myTeamFixture({ team: null, can_create_team: false }),
        }),
    });
    const first = mountDetail({ first: otherRoleHost, byId: { 3: otherRoleHost, 2: audienceDetail() } });
    await first.h.fire('onLoad', { id: '3' });
    await flush();
    let html = await renderDetailHarness(first.h);
    assert.match(html, /data-other-role="Audience"/);
    assert.match(html, /You have an active role: Audience/);
    assert.match(html, /Withdraw from Audience before joining Team Participant/);
    assert.doesNotMatch(html, /cta-sticky-wrap/);
    assert.doesNotMatch(html, />Unavailable</);

    const cancelledHost = teamChildDetail({
        registration_status: registrationStatus({
            user_state: 'NOT_REGISTERED',
            activity_state: 'REGISTRATION_OPEN',
            actions: teamActionsDisabled,
            deadlines: { withdrawal_deadline: '2099-12-29T21:00:00' },
            cancelled_from_event: true,
            team_registration: myTeamFixture({ team: null, can_create_team: false }),
        }),
    });
    const second = mountDetail({ first: cancelledHost, byId: { 3: cancelledHost, 2: audienceDetail() } });
    await second.h.fire('onLoad', { id: '3' });
    await flush();
    html = await renderDetailHarness(second.h);
    assert.match(html, /data-cancelled="true"/);
    assert.match(html, /removed from this event by an organizer/i);
    assert.equal(second.h.state.cancelledFromEvent.value, true);
    assert.doesNotMatch(html, /cta-sticky-wrap/);
    assert.doesNotMatch(html, />Unavailable</);
});

test('A1 auto-opens the active Host role directly with a compact role chip', async () => {
    const { h, calls } = mountDetail();
    await h.fire('onLoad', { id: '1' });
    await flush();
    assert.equal(h.state.hasActiveRole.value, true);
    assert.equal(h.state.selectedRoleId.value, 1);
    assert.equal(h.state.activeRoleId.value, 1);
    assert.deepEqual(calls.details, [1]);
    const html = await renderDetailHarness(h);
    assert.match(html, /role-chip-row/);
    assert.match(html, /Participant · Team/);
    assert.match(html, /Change/);
    assert.doesNotMatch(html, /Choose Role/);
    assert.doesNotMatch(html, /hero-badge-role/);
    assert.match(html, /Team Registration Panel/);
    assert.match(html, /data-team-name="Code Crushers"/);
    assert.doesNotMatch(html, /cta-sticky-wrap/);
    assert.doesNotMatch(html, />Unavailable</);
    assert.equal(h.state.ctaConfig.value.text, 'Team Registration');
    assert.equal(h.state.ctaConfig.value.disabled, false);
    assert.match(html, /5 \/ 12 teams/);
    assert.match(html, /Quick Facts/);
    assert.match(html, /Registration Status/);
    assert.match(html, /Team confirmed/);
    assert.doesNotMatch(html, /Go to Participant/);
});

test('A1 auto-opens an active sibling role directly instead of showing Choose Role', async () => {
    const activeAudience = audienceDetail({
        registration_status: registrationStatus({
            user_state: 'REGISTERED',
            other_active_role: null,
            actions: {
                can_register: false,
                can_apply: false,
                can_withdraw: false,
                can_join_waitlist: false,
                can_leave_waitlist: false,
            },
        }),
    });
    const hostWithActiveSibling = inactiveHostDetail({
        registration_status: registrationStatus({
            other_active_role: {
                activity_id: 2,
                role_label: 'Audience',
                user_state: 'REGISTERED',
            },
        }),
    });
    const { h, calls } = mountDetail({
        first: hostWithActiveSibling,
        byId: { 1: hostWithActiveSibling, 2: activeAudience },
    });
    await h.fire('onLoad', { id: '1' });
    await flush();
    assert.deepEqual(calls.details, [1, 2]);
    assert.equal(h.state.hasActiveRole.value, true);
    assert.equal(h.state.selectedRoleId.value, 2);
    assert.equal(h.state.activeRoleId.value, 2);
    const html = await renderDetailHarness(h);
    assert.match(html, /role-chip-row/);
    assert.match(html, /Audience · Walk-in/);
    assert.match(html, /Change/);
    assert.doesNotMatch(html, /Choose Role/);
    assert.doesNotMatch(html, /Go to Participant/);
});

test('child deep link opens its linked role directly and single-tap role picker changes role', async () => {
    const child = audienceDetail({ title: 'Audience Ticket' });
    const { h, calls } = mountDetail({ first: child, byId: { 1: hostDetail(), 2: child } });
    await h.fire('onLoad', { id: '2' });
    await flush();
    let html = await renderDetailHarness(h);
    assert.match(html, /Annual Hackathon 2099/);
    assert.match(html, /Shared event description/);
    assert.doesNotMatch(html, /Audience Ticket/);
    assert.match(html, /Audience · Walk-in/);
    assert.equal(h.state.activeRoleId.value, 2);
    assert.doesNotMatch(html, /class="role-switcher"/);
    assert.doesNotMatch(html, /hero-badge-role/);
    assert.match(html, /role-chip-row/);
    assert.match(html, /Change/);
    assert.match(html, /Go to Participant/);

    await h.state.openRolePicker();
    await flush();
    assert.equal(h.state.rolePickerSelectedId.value, null);
    html = await renderDetailHarness(h);
    assert.match(html, /Choose Your Role/);
    assert.doesNotMatch(html, /role-picker-confirm-box/);
    h.state.chooseRole(h.state.clusterRoles.value.find((role) => role.id === 1));
    await flush();
    assert.equal(h.state.activeRoleId.value, 1);
    assert.equal(h.state.showRolePicker.value, false);
    assert.deepEqual(calls.details, [2, 1]);
    html = await renderDetailHarness(h);
    assert.match(html, /Team Registration Panel/);
    assert.match(html, /data-team-name="Code Crushers"/);
    assert.match(html, /role-chip-row/);
});

test('detail shows inline CANCELLED_FROM_EVENT and ALREADY_IN_OTHER_ROLE notices from registration errors', async () => {
    const cancelled = mountDetail({
        first: audienceDetail({ id: 2, registration_status: registrationStatus() }),
        register: async () => {
            throw new (class ApiError extends Error { constructor() { super('Removed'); this.statusCode = 403; this.data = { detail: 'Removed', error_code: 'CANCELLED_FROM_EVENT' }; } })();
        },
    });
    await cancelled.h.fire('onLoad', { id: '2' });
    await flush();
    await cancelled.h.state.registerAction(2);
    await flush();
    let html = await renderDetailHarness(cancelled.h);
    assert.match(html, /removed from this event by an organizer/i);
    assert.equal(cancelled.h.state.ctaConfig.value.disabled, true);

    const conflict = mountDetail({
        first: audienceDetail({ id: 2, registration_status: registrationStatus() }),
        register: async () => {
            throw new (class ApiError extends Error { constructor() { super('Conflict'); this.statusCode = 409; this.data = { details: { error_code: 'ALREADY_IN_OTHER_ROLE', active_activity_id: 1, active_role_label: 'Participant' } }; } })();
        },
    });
    await conflict.h.fire('onLoad', { id: '2' });
    await flush();
    await conflict.h.state.registerAction(2);
    await flush();
    html = await renderDetailHarness(conflict.h);
    assert.match(html, /Participant/);
    assert.match(html, /Go to Participant/);
});

test('member invite token stays bound to the activity it was loaded for across role switches', async () => {
    const registeredSibling = audienceDetail({
        id: 2,
        entry_mode: 'REGISTERED',
        registration_mode: 'INDIVIDUAL',
        registration_status: registrationStatus({
            actions: {
                can_register: true,
                can_apply: false,
                can_withdraw: false,
                can_join_waitlist: false,
                can_leave_waitlist: false,
            },
            other_active_role: null,
        }),
    });
    const registerCalls = [];
    const { h } = mountDetail({
        first: inactiveHostDetail(),
        byId: { 1: inactiveHostDetail(), 2: registeredSibling },
        register: async (id, invite) => {
            registerCalls.push([id, invite]);
            return {
                status: 'REGISTERED', ticket_number: 1, registered_at: '2099-12-01T00:00:00Z', activity_id: id,
                student_id: 1, message: 'Registered', is_priority_activity: false, is_student_priority: false, used_member_invite: false,
            };
        },
    });
    await h.fire('onLoad', { id: '1', invite: 'host-invite' });
    await flush();
    assert.equal(h.state.hasActiveRole.value, false);
    assert.equal(h.state.hasInviteToken.value, false);
    assert.doesNotMatch(await renderDetailHarness(h), /Member Invite/);

    await h.state.openRolePicker();
    h.state.chooseRole(h.state.clusterRoles.value.find((role) => role.id === 1));
    await flush();
    assert.equal(h.state.hasInviteToken.value, true);
    assert.match(await renderDetailHarness(h), /Member Invite/);

    await h.state.selectRole(2);
    await flush();
    assert.equal(h.state.hasInviteToken.value, false);
    const switchedHtml = await renderDetailHarness(h);
    assert.doesNotMatch(switchedHtml, /Member Invite/);
    assert.doesNotMatch(h.state.buildShareLink(2), /invite=/);

    await h.state.registerAction(2);
    await flush();
    assert.deepEqual(registerCalls.at(-1), [2, undefined]);

    await h.state.selectRole(1);
    await flush();
    assert.equal(h.state.hasInviteToken.value, true);
    await h.state.registerAction(1);
    await flush();
    assert.deepEqual(registerCalls.at(-1), [1, 'host-invite']);
});

test('walk-in roles show check-in guidance instead of a misleading registration-closed action', async () => {
    const walkIn = audienceDetail({
        id: 2,
        registration_status: registrationStatus({
            user_state: 'NOT_REGISTERED',
            activity_state: 'REGISTRATION_CLOSED',
            actions: {
                can_register: false,
                can_apply: false,
                can_withdraw: false,
                can_join_waitlist: false,
                can_leave_waitlist: false,
            },
            other_active_role: null,
        }),
    });
    const { h } = mountDetail({ first: walkIn, byId: { 1: hostDetail(), 2: walkIn } });
    await h.fire('onLoad', { id: '2' });
    await flush();
    const html = await renderDetailHarness(h);
    assert.match(html, /Walk-in Check-In/);
    assert.match(html, /No advance registration needed/i);
    assert.match(html, /volunteer(?:'|&#39;)s QR code/i);
    assert.match(html, /Next eligible session/i);
    assert.doesNotMatch(html, />Registration Closed</);
    assert.doesNotMatch(html, /cta-sticky-wrap/);
    assert.match(html, /content-wrap content-wrap--no-cta|content-wrap--no-cta/);
});

test('walk-in card falls back to schedule guidance when there is no upcoming session', async () => {
    const pastWalkIn = audienceDetail({
        id: 2,
        sessions: [],
        end_date: '2099-12-30T18:00:00',
        registration_status: registrationStatus({
            user_state: 'NOT_REGISTERED',
            activity_state: 'REGISTRATION_CLOSED',
            actions: {
                can_register: false,
                can_apply: false,
                can_withdraw: false,
                can_join_waitlist: false,
                can_leave_waitlist: false,
            },
            other_active_role: null,
        }),
    });
    const { h } = mountDetail({ first: pastWalkIn, byId: { 1: hostDetail(), 2: pastWalkIn } });
    await h.fire('onLoad', { id: '2' });
    await flush();
    const html = await renderDetailHarness(h);
    assert.match(html, /Check the session schedule for check-in times/i);
});

test('cancelled_from_event persists across reload and role switches', async () => {
  const cancelledStatus = registrationStatus({
    cancelled_from_event: true,
    actions: {
      can_register: false,
      can_apply: false,
      can_withdraw: false,
      can_join_waitlist: false,
      can_leave_waitlist: false,
    },
  });
  const cancelledAudience = audienceDetail({
    id: 2,
    registration_status: cancelledStatus,
  });
  const cancelledHost = inactiveHostDetail({
    id: 1,
    registration_status: { ...cancelledStatus },
  });
  const { h } = mountDetail({
    first: cancelledAudience,
    byId: { 1: cancelledHost, 2: cancelledAudience },
  });
  await h.fire('onLoad', { id: '2' });
  await flush();
  let html = await renderDetailHarness(h);
  assert.match(html, /removed from this event by an organizer/i);
  assert.equal(h.state.cancelledFromEvent.value, true);
  assert.equal(h.state.ctaConfig.value.text, 'Registration Unavailable');
  assert.equal(h.state.ctaConfig.value.disabled, true);

  await h.state.loadActivityDetail(2, { silent: true });
  await flush();
  html = await renderDetailHarness(h);
  assert.match(html, /removed from this event by an organizer/i);
  assert.equal(h.state.cancelledFromEvent.value, true);

  assert.equal(await h.state.selectRole(1), true);
  await flush();
  html = await renderDetailHarness(h);
  assert.match(html, /removed from this event by an organizer/i);
  assert.equal(h.state.cancelledFromEvent.value, true);
});

test('unselected Host overview shows cluster_sessions while the selected role shows only its eligible sessions', async () => {
  const hostSessions = hostDetail().sessions;
  const childOnlySession = {
    id: 503,
    start_time: '2099-12-30T19:00:00',
    end_time: '2099-12-30T20:00:00',
    location: 'Child Only Studio',
    status: 'SCHEDULED',
    applies_to_all_roles: false,
    eligible_activity_ids: [2],
  };
  const hostOverview = inactiveHostDetail({
    sessions: hostSessions,
    cluster_sessions: [...hostSessions, childOnlySession],
  });
  const audience = audienceDetail({
    sessions: [hostSessions[1]],
  });
  const { h } = mountDetail({ first: hostOverview, byId: { 1: hostOverview, 2: audience } });
  await h.fire('onLoad', { id: '1' });
  await flush();
  let html = await renderDetailHarness(h);
  assert.match(html, /Child Only Studio/);
  assert.match(html, />3 Sessions</);
  assert.equal(h.state.hasActiveRole.value, false);

  h.state.chooseRole(h.state.clusterRoles.value.find((role) => role.id === 2));
  await flush();
  html = await renderDetailHarness(h);
  assert.doesNotMatch(html, /Child Only Studio/);
  assert.match(html, />1 Session</);
  assert.equal(h.state.hasActiveRole.value, true);
});

test('child role detail surfaces a role-specific description that differs from the Host', async () => {
  const child = audienceDetail({
    description: 'Watch the live final demos and vote for your favorite team.',
  });
  const { h } = mountDetail({ first: child, byId: { 1: hostDetail(), 2: child } });
  await h.fire('onLoad', { id: '2' });
  await flush();
  const html = await renderDetailHarness(h);
  assert.match(html, /class="section-card role-description-card"/);
  assert.match(html, /Watch the live final demos and vote for your favorite team\./);
  assert.match(html, /Shared event description/);
  assert.match(html, /Annual Hackathon 2099/);
  assert.doesNotMatch(html, /Watch Live/);

  const sameDescriptionChild = audienceDetail({ description: 'Shared event description' });
  const same = mountDetail({ first: sameDescriptionChild, byId: { 1: hostDetail(), 2: sameDescriptionChild } });
  await same.h.fire('onLoad', { id: '2' });
  await flush();
  const sameHtml = await renderDetailHarness(same.h);
  assert.doesNotMatch(sameHtml, /role-description-card/);
});

test('role switching is blocked while an action is in flight and stale completions do not mutate state', async () => {
  const pendingRegister = deferred();
  const first = hostDetail();
  const second = audienceDetail({ id: 2 });
  const { h, calls } = mountDetail({
    first,
    byId: { 1: first, 2: second },
    register: async () => pendingRegister.promise,
  });
  await h.fire('onLoad', { id: '1' });
  await flush();
  assert.equal(h.state.activeRoleId.value, 1);

  const action = h.state.registerAction(1);
  await flush();
  assert.equal(h.state.isActionLoading.value, true);
  assert.equal(await h.state.selectRole(2), false);
  assert.deepEqual(calls.details, [1]);
  const pendingHtml = await renderDetailHarness(h);
  assert.match(pendingHtml, /class="role-chip-change"[^>]*disabled/);
  h.state.openRolePicker();
  assert.equal(h.state.showRolePicker.value, false);

  pendingRegister.resolve({
    status: 'REGISTERED',
    ticket_number: 1,
    registered_at: '2099-12-01T00:00:00Z',
    activity_id: 1,
    student_id: 1,
    message: 'Registered',
    is_priority_activity: false,
    is_student_priority: false,
    used_member_invite: false,
  });
  await action;
  await flush();
  assert.equal(h.state.isActionLoading.value, false);
  assert.equal(h.state.detail.value.registration_status.actions.can_withdraw, false);

  const staleRegister = deferred();
  const staleMount = mountDetail({
    first,
    byId: { 1: first, 2: second },
    register: async () => staleRegister.promise,
  });
  await staleMount.h.fire('onLoad', { id: '1' });
  await flush();
  const staleAction = staleMount.h.state.registerAction(1);
  await flush();
  staleMount.h.state.detail.value = audienceDetail({
    id: 2,
    registration_status: registrationStatus(),
  });
  staleRegister.resolve({
    status: 'REGISTERED',
    ticket_number: 2,
    registered_at: '2099-12-01T00:00:00Z',
    activity_id: 1,
    student_id: 1,
    message: 'Registered',
    is_priority_activity: false,
    is_student_priority: false,
    used_member_invite: false,
  });
  await staleAction;
  await flush();
  assert.equal(staleMount.h.state.detail.value.id, 2);
  assert.equal(staleMount.h.state.detail.value.registration_status.user_state, 'NOT_REGISTERED');
});

test('stale withdraw and leave-waitlist completions do not mutate local state', async () => {
  const host = hostDetail();
  const sentinelStatus = registrationStatus({
    user_state: 'WAITLISTED',
    waitlist_position: 2,
    actions: {
      can_register: false,
      can_apply: false,
      can_withdraw: false,
      can_join_waitlist: false,
      can_leave_waitlist: true,
    },
    other_active_role: null,
  });

  const deferredWithdraw = deferred();
  const pendingWithdraw = pageHarness('src/modules/student/pages/activity-detail.vue', {
    '@/app/data/api/activities.api': {
      getActivityDetailForStudent: async (id) => (id === 1 ? host : audienceDetail({ id: 2 })),
      withdrawFromActivity: async () => deferredWithdraw.promise,
      leaveWaitlist: async () => {},
      registerForActivity: async () => ({}),
      getRegistrationQuestionnaire: async () => ({}),
    },
    '@/app/data/api/http.client': { ApiError: class ApiError extends Error { constructor(message, statusCode, data) { super(message); this.statusCode = statusCode; this.data = data; } } },
    '@/app/store/auth.store': { useAuthStore: () => ({}) },
    '@/app/core/services/token.service': { getStoredUserEmail: () => null },
    '../components/application-form-modal.vue': { default: { setup: () => () => null } },
    '../components/team-registration-panel.vue': testTeamPanelOverride(),
    uni: {
      showToast() {},
      navigateTo() {},
      showModal: (o) => o.success?.({ confirm: true }),
    },
  });
  await pendingWithdraw.fire('onLoad', { id: '1' });
  await flush();
  const withdrawAction = pendingWithdraw.state.withdrawAction(1);
  await flush();
  const withdrawSentinel = audienceDetail({ id: 2, registration_status: { ...sentinelStatus } });
  pendingWithdraw.state.detail.value = withdrawSentinel;
  deferredWithdraw.resolve();
  await withdrawAction;
  await flush();
  assert.equal(pendingWithdraw.state.detail.value.id, 2);
  assert.equal(pendingWithdraw.state.detail.value.registration_status.user_state, 'WAITLISTED');
  assert.equal(pendingWithdraw.state.detail.value.registration_status.actions.can_leave_waitlist, true);

  const waitlistHost = audienceDetail({
    id: 2,
    registration_status: {
      ...sentinelStatus,
      user_state: 'WAITLISTED',
    },
  });
  const deferredLeave = deferred();
  const pendingLeave = pageHarness('src/modules/student/pages/activity-detail.vue', {
    '@/app/data/api/activities.api': {
      getActivityDetailForStudent: async () => waitlistHost,
      withdrawFromActivity: async () => {},
      leaveWaitlist: async () => deferredLeave.promise,
      registerForActivity: async () => ({}),
      getRegistrationQuestionnaire: async () => ({}),
    },
    '@/app/data/api/http.client': { ApiError: class ApiError extends Error { constructor(message, statusCode, data) { super(message); this.statusCode = statusCode; this.data = data; } } },
    '@/app/store/auth.store': { useAuthStore: () => ({}) },
    '@/app/core/services/token.service': { getStoredUserEmail: () => null },
    '../components/application-form-modal.vue': { default: { setup: () => () => null } },
    '../components/team-registration-panel.vue': testTeamPanelOverride(),
    uni: { showToast() {}, navigateTo() {}, showModal: (o) => o.success?.({ confirm: true }) },
  });
  await pendingLeave.fire('onLoad', { id: '2' });
  await flush();
  const leaveAction = pendingLeave.state.leaveWaitlistAction(2);
  await flush();
  const leaveSentinel = audienceDetail({ id: 2, registration_status: { ...sentinelStatus } });
  pendingLeave.state.detail.value = leaveSentinel;
  deferredLeave.resolve();
  await leaveAction;
  await flush();
  assert.equal(pendingLeave.state.detail.value.registration_status.user_state, 'WAITLISTED');
  assert.equal(pendingLeave.state.detail.value.registration_status.actions.can_leave_waitlist, true);
});

test('role picker sheet is mobile-safe and role cards use full-width wrapping layout', () => {
    const source = readFileSync('src/modules/student/pages/activity-detail.vue', 'utf8');
    const block = (selector) => {
        const match = source.match(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{`));
        if (!match) return '';
        let depth = 1;
        let i = match.index + match[0].length;
        const start = i;
        while (i < source.length && depth > 0) {
            if (source[i] === '{') depth += 1;
            else if (source[i] === '}') depth -= 1;
            i += 1;
        }
        return source.slice(start, i - 1);
    };
    const sheet = block('.role-picker-sheet');
    assert.match(sheet, /max-height:\s*88vh/);
    assert.match(sheet, /--app-safe-bottom|safe-area-inset-bottom/);
    const card = block('.role-picker-card');
    assert.match(card, /width:\s*100%/);
    assert.match(card, /box-sizing:\s*border-box/);
    assert.match(card, /flex-direction:\s*column/);
});

test('student progress history maps and displays the role_label pill alongside the activity title', async () => {
    const h = harness({
        '@/app/data/api/activities.api': {
            getParticipationHistory: async () => ({
                total_activities: 1,
                activities: [{
                    activity_id: 2,
                    parent_activity_id: 1,
                    role_label: 'Audience',
                    activity_title: 'Annual Hackathon 2099',
                    activity_status: 'PUBLISHED',
                    registration_status: 'REGISTERED',
                    start_date: '2099-12-30T14:00:00Z',
                    end_date: '2099-12-30T18:00:00Z',
                    total_sessions: 2,
                    attended_sessions: 1,
                    completion_percentage: 50,
                    type: 'COMPETITION',
                }],
            }),
        },
    });
    const repo = h.load('app/data/repositories/student-activities.repository.ts');
    const list = await repo.getRegisteredActivityProgressList();
    assert.equal(list[0].roleLabel, 'Audience');

    const page = pageHarness('src/modules/student/pages/progress-list.vue', {
        '@/app/data/repositories/student-activities.repository': {
            getRegisteredActivityProgressList: async () => list,
        },
        '@/app/core/services/president-shortcut.service': { hasPresidentShortcut: () => false },
        uni: { stopPullDownRefresh() {} },
    });
    await page.fire('onShow');
    await flush();
    const html = await page.html();
    assert.match(html, /class="role-pill"/);
    assert.match(html, />Audience</);
});
