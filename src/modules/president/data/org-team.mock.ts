import type {
    OrgMemberAddRequest,
    OrgMemberDetail,
    OrgMemberListResponse,
    OrgMemberPowerGrantItem,
    OrgMemberPowersReplaceRequest,
    OrgMemberUpdateRequest,
    OrgPowerAuditEntry,
    OrgPowerAuditResponse,
    PowerCatalogResponse,
    PowerPresetItem,
} from '../models/org-team.models';
import { expandImpliedPowers } from '../models/org-team.models';
import type { ActingPresident, ActingPresidentResponse, StudentSearchResult } from '@/app/data/models/president.models';

export const MOCK_ORG_TEAM_ORG_ID = 12;

export const MOCK_POWER_CATALOG: PowerCatalogResponse = {
    powers: [
        {
            id: 'activity.read_internal',
            category: 'activities',
            label: 'View internal activities',
            description: 'View drafts, internal settings, sessions, and registration counts',
            implies: [],
            risk_level: 'low',
        },
        {
            id: 'activity.create',
            category: 'activities',
            label: 'Create draft activities',
            description: 'Create new draft activities (adding or editing sessions separately requires activity.edit)',
            implies: ['activity.read_internal'],
            risk_level: 'medium',
        },
        {
            id: 'activity.edit',
            category: 'activities',
            label: 'Edit activities & sessions',
            description: 'Edit draft/live activities, manage sessions, registration settings, and reviewers',
            implies: ['activity.read_internal'],
            risk_level: 'medium',
        },
        {
            id: 'activity.publish',
            category: 'activities',
            label: 'Publish activities',
            description: 'Publish draft activities and open them to students',
            implies: ['activity.read_internal'],
            risk_level: 'high',
        },
        {
            id: 'attendance.read_stats',
            category: 'attendance',
            label: 'View attendance stats',
            description: 'View check-in reports, window/session stats, student attendance progress, and org participation lookup',
            implies: ['activity.read_internal'],
            risk_level: 'low',
        },
        {
            id: 'attendance.manage',
            category: 'attendance',
            label: 'Manage attendance windows',
            description: 'Create, activate, deactivate, extend, and delete check-in windows',
            implies: ['attendance.read_stats', 'activity.read_internal'],
            risk_level: 'medium',
        },
        {
            id: 'volunteer.manage',
            category: 'volunteers',
            label: 'Manage session volunteers',
            description: 'Assign and remove session volunteers and view volunteer scan stats',
            implies: ['attendance.read_stats', 'activity.read_internal'],
            risk_level: 'medium',
        },
        {
            id: 'registration.read',
            category: 'registrations',
            label: 'View applications & roster',
            description: 'View pending/approved/waitlisted registrations, roster list, and questionnaire answers',
            implies: ['activity.read_internal'],
            risk_level: 'low',
        },
        {
            id: 'registration.review',
            category: 'registrations',
            label: 'Review applications',
            description: 'Approve or reject student activity applications',
            implies: ['registration.read', 'activity.read_internal'],
            risk_level: 'high',
        },
        {
            id: 'group_assistant.manage',
            category: 'group_assistant',
            label: 'Manage group assistant',
            description: 'Create/enable/link/unlink org group assistants, draft DM replies, and manage Leader Panel settings, knowledge, and escalations',
            implies: ['activity.read_internal'],
            risk_level: 'medium',
        },
    ],
    presets: [
        {
            id: 'event_ops',
            label: 'Event Ops',
            description: 'Run live check-in windows, volunteers, attendance stats, and view registered roster',
            direct_powers: ['attendance.manage', 'registration.read', 'volunteer.manage'],
            effective_powers: ['activity.read_internal', 'attendance.manage', 'attendance.read_stats', 'registration.read', 'volunteer.manage'],
        },
        {
            id: 'applications_reviewer',
            label: 'Applications Reviewer',
            description: 'View and approve/reject student applications',
            direct_powers: ['registration.review'],
            effective_powers: ['activity.read_internal', 'registration.read', 'registration.review'],
        },
        {
            id: 'activity_drafter',
            label: 'Activity Drafter',
            description: 'Draft and edit activities & sessions without publishing',
            direct_powers: ['activity.create', 'activity.edit'],
            effective_powers: ['activity.create', 'activity.edit', 'activity.read_internal'],
        },
        {
            id: 'event_manager',
            label: 'Event Manager',
            description: 'Full operational management across activities, attendance, reviews, and group assistant',
            direct_powers: [
                'activity.create',
                'activity.edit',
                'activity.publish',
                'attendance.manage',
                'volunteer.manage',
                'registration.review',
                'group_assistant.manage',
            ],
            effective_powers: [
                'activity.create',
                'activity.edit',
                'activity.publish',
                'activity.read_internal',
                'attendance.manage',
                'attendance.read_stats',
                'group_assistant.manage',
                'registration.read',
                'registration.review',
                'volunteer.manage',
            ],
        },
    ],
};

const MOCK_STUDENT_DIRECTORY: StudentSearchResult[] = [
    { student_id: 88, university_id: 'STU-2023-0012', name: 'Rahim Ahmed', department: 'CST', year: 3 },
    { student_id: 89, university_id: 'STU-2022-0104', name: 'Rahim Khan', department: 'AI', year: 4 },
    { student_id: 90, university_id: 'STU-2023-0041', name: 'Sara Khan', department: 'CST', year: 3 },
    { student_id: 91, university_id: 'STU-2024-0007', name: 'Karim Hossain', department: 'EIE', year: 2 },
    { student_id: 92, university_id: 'STU-2023-0025', name: 'Mei Zhang', department: 'AI', year: 3 },
    { student_id: 93, university_id: 'STU-2024-0018', name: 'Tom Chen', department: 'CST', year: 2 },
    { student_id: 94, university_id: 'STU-2023-0033', name: 'Arjun Patel', department: 'ME', year: 3 },
    { student_id: 42, university_id: 'STU-2023-0042', name: 'Sarah Lin', department: 'CST', year: 3 },
];

interface MockOrgTeamState {
    canManageMembers: boolean;
    president: OrgMemberListResponse['president'];
    actingPresidents: ActingPresident[];
    members: OrgMemberDetail[];
    audit: OrgPowerAuditEntry[];
    nextAuditId: number;
}

function personalAssistantEffective(direct: string[]): string[] {
    if (direct.length === 0) return [];
    const expanded = expandImpliedPowers(direct, MOCK_POWER_CATALOG.powers);
    return [...new Set([...expanded, 'personal_assistant.use'])].sort();
}

function grantsFromPowers(powers: string[], expiresAt: string | null, grantedAt: string): OrgMemberPowerGrantItem[] {
    return [...new Set(powers)].sort().map((power) => ({
        power,
        granted_at: grantedAt,
        expires_at: expiresAt,
    }));
}

function presetDirect(presetId: string): string[] {
    return MOCK_POWER_CATALOG.presets.find((preset) => preset.id === presetId)?.direct_powers ?? [];
}

function seedState(): MockOrgTeamState {
    const grantedAt = '2026-12-25T10:00:00Z';
    const members: OrgMemberDetail[] = [
        {
            student_id: 88,
            university_id: 'STU-2023-0012',
            name: 'Rahim Ahmed',
            department: 'CST',
            year: 3,
            display_title: 'Event Ops Lead',
            is_also_acting_president: false,
            assigned_at: '2026-12-25T10:00:00Z',
            direct_powers: grantsFromPowers(presetDirect('event_ops'), null, grantedAt),
            effective_powers: personalAssistantEffective(presetDirect('event_ops')),
        },
        {
            student_id: 42,
            university_id: 'STU-2023-0042',
            name: 'Sarah Lin',
            department: 'CST',
            year: 3,
            display_title: 'Vice President',
            is_also_acting_president: true,
            assigned_at: '2026-12-20T08:00:00Z',
            direct_powers: [],
            effective_powers: [],
        },
        {
            student_id: 92,
            university_id: 'STU-2023-0025',
            name: 'Mei Zhang',
            department: 'AI',
            year: 3,
            display_title: 'Applications Lead',
            is_also_acting_president: false,
            assigned_at: '2026-12-22T09:00:00Z',
            direct_powers: grantsFromPowers(presetDirect('applications_reviewer'), '2027-01-15T15:59:59Z', '2026-12-22T09:00:00Z'),
            effective_powers: personalAssistantEffective(presetDirect('applications_reviewer')),
        },
        {
            student_id: 93,
            university_id: 'STU-2024-0018',
            name: 'Tom Chen',
            department: 'CST',
            year: 2,
            display_title: 'Workshop Coordinator',
            is_also_acting_president: false,
            assigned_at: '2026-12-24T11:00:00Z',
            direct_powers: grantsFromPowers(presetDirect('activity_drafter'), null, '2026-12-24T11:00:00Z'),
            effective_powers: personalAssistantEffective(presetDirect('activity_drafter')),
        },
        {
            student_id: 94,
            university_id: 'STU-2023-0033',
            name: 'Arjun Patel',
            department: 'ME',
            year: 3,
            display_title: null,
            is_also_acting_president: false,
            assigned_at: '2026-12-23T13:00:00Z',
            direct_powers: [],
            effective_powers: [],
        },
    ];
    const actingPresidents: ActingPresident[] = [
        {
            student_id: 42,
            university_id: 'STU-2023-0042',
            name: 'Sarah Lin',
            assigned_by_user_id: 'u-lin',
            assigned_at: '2026-12-20T08:00:00Z',
        },
    ];
    const audit: OrgPowerAuditEntry[] = [
        {
            id: 405,
            student_id: 88,
            student_name: 'Rahim Ahmed',
            university_id: 'STU-2023-0012',
            power: 'volunteer.manage',
            granted_by_user_id: 'u-lin',
            granted_by_name: 'Lin Wei',
            granted_at: '2026-12-25T10:00:00Z',
            expires_at: null,
            revoked_by_user_id: null,
            revoked_by_name: null,
            revoked_at: null,
            revoke_reason: null,
        },
        {
            id: 404,
            student_id: 88,
            student_name: 'Rahim Ahmed',
            university_id: 'STU-2023-0012',
            power: 'registration.read',
            granted_by_user_id: 'u-lin',
            granted_by_name: 'Lin Wei',
            granted_at: '2026-12-25T10:00:00Z',
            expires_at: null,
            revoked_by_user_id: null,
            revoked_by_name: null,
            revoked_at: null,
            revoke_reason: null,
        },
        {
            id: 403,
            student_id: 88,
            student_name: 'Rahim Ahmed',
            university_id: 'STU-2023-0012',
            power: 'attendance.manage',
            granted_by_user_id: 'u-lin',
            granted_by_name: 'Lin Wei',
            granted_at: '2026-12-25T10:00:00Z',
            expires_at: null,
            revoked_by_user_id: null,
            revoked_by_name: null,
            revoked_at: null,
            revoke_reason: null,
        },
        {
            id: 402,
            student_id: 92,
            student_name: 'Mei Zhang',
            university_id: 'STU-2023-0025',
            power: 'registration.review',
            granted_by_user_id: 'u-lin',
            granted_by_name: 'Lin Wei',
            granted_at: '2026-12-22T09:00:00Z',
            expires_at: '2027-01-15T15:59:59Z',
            revoked_by_user_id: null,
            revoked_by_name: null,
            revoked_at: null,
            revoke_reason: null,
        },
        {
            id: 401,
            student_id: 93,
            student_name: 'Tom Chen',
            university_id: 'STU-2024-0018',
            power: 'activity.create',
            granted_by_user_id: 'u-lin',
            granted_by_name: 'Lin Wei',
            granted_at: '2026-12-24T11:00:00Z',
            expires_at: null,
            revoked_by_user_id: null,
            revoked_by_name: null,
            revoked_at: null,
            revoke_reason: null,
        },
        {
            id: 400,
            student_id: 93,
            student_name: 'Tom Chen',
            university_id: 'STU-2024-0018',
            power: 'activity.publish',
            granted_by_user_id: 'u-lin',
            granted_by_name: 'Lin Wei',
            granted_at: '2026-12-24T11:00:00Z',
            expires_at: null,
            revoked_by_user_id: 'u-lin',
            revoked_by_name: 'Lin Wei',
            revoked_at: '2026-12-26T01:12:00Z',
            revoke_reason: 'replaced',
        },
    ];
    return {
        canManageMembers: true,
        president: {
            student_id: 10,
            university_id: 'STU-2022-0001',
            name: 'Lin Wei',
            display_title: null,
            assigned_at: '2026-09-01T00:00:00Z',
        },
        actingPresidents,
        members,
        audit,
        nextAuditId: 406,
    };
}

let state = seedState();

export function resetOrgTeamMockState(): void {
    state = seedState();
}

function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

function mockError(statusCode: number, code: string, message: string): Error {
    const error = new Error(message) as Error & { statusCode?: number; code?: string; data?: unknown };
    error.statusCode = statusCode;
    error.code = code;
    error.data = { code, message };
    return error;
}

function nowIso(): string {
    return new Date().toISOString();
}

export async function getPowerCatalog(): Promise<PowerCatalogResponse> {
    return clone(MOCK_POWER_CATALOG);
}

export async function getOrgMembers(orgId: number): Promise<OrgMemberListResponse> {
    if (orgId !== MOCK_ORG_TEAM_ORG_ID) {
        return {
            org_id: orgId,
            can_manage_members: state.canManageMembers,
            president: null,
            acting_presidents: [],
            members: [],
        };
    }
    return clone({
        org_id: orgId,
        can_manage_members: state.canManageMembers,
        president: state.president,
        acting_presidents: state.actingPresidents,
        members: state.members,
    });
}

function recordAudit(
    studentId: number,
    studentName: string,
    universityId: string,
    power: string,
    expiresAt: string | null,
    options: { revoked?: boolean; reason?: string | null; grantedAt?: string } = {},
): void {
    const timestamp = nowIso();
    state.audit.unshift({
        id: state.nextAuditId++,
        student_id: studentId,
        student_name: studentName,
        university_id: universityId,
        power,
        granted_by_user_id: options.revoked ? null : 'u-lin',
        granted_by_name: options.revoked ? null : 'Lin Wei',
        granted_at: options.grantedAt ?? timestamp,
        expires_at: expiresAt,
        revoked_by_user_id: options.revoked ? 'u-lin' : null,
        revoked_by_name: options.revoked ? 'Lin Wei' : null,
        revoked_at: options.revoked ? timestamp : null,
        revoke_reason: options.revoked ? (options.reason ?? 'replaced') : null,
    });
}

export async function addOrgMember(orgId: number, body: OrgMemberAddRequest): Promise<OrgMemberDetail> {
    if (orgId !== MOCK_ORG_TEAM_ORG_ID) {
        throw mockError(404, 'org_not_found', 'Organization not found.');
    }
    const student = MOCK_STUDENT_DIRECTORY.find((item) => item.student_id === body.student_id);
    if (!student) throw mockError(404, 'student_not_found', 'Student not found.');
    if (student.student_id === state.president?.student_id) {
        throw mockError(400, 'cannot_modify_president', 'Cannot modify the organization president.');
    }
    if (state.members.some((member) => member.student_id === student.student_id)) {
        throw mockError(409, 'already_member', 'Student is already an org member.');
    }
    if (body.preset_id) {
        if (!MOCK_POWER_CATALOG.presets.some((preset) => preset.id === body.preset_id)) {
            throw mockError(422, 'validation_error', 'Unknown preset.');
        }
    }
    const direct = body.preset_id ? presetDirect(body.preset_id) : (body.powers ?? []);
    if (body.preset_id && body.powers != null) {
        throw mockError(422, 'validation_error', 'preset_id and powers cannot both be provided.');
    }
    const grantedAt = nowIso();
    const expiresAt = typeof body.expires_at === 'string' && body.expires_at ? body.expires_at : null;
    const member: OrgMemberDetail = {
        student_id: student.student_id,
        university_id: student.university_id,
        name: student.name,
        department: student.department ?? null,
        year: student.year ?? null,
        display_title: typeof body.display_title === 'string' && body.display_title.trim() ? body.display_title.trim() : null,
        is_also_acting_president: state.actingPresidents.some((acting) => acting.student_id === student.student_id),
        assigned_at: grantedAt,
        direct_powers: grantsFromPowers(direct, expiresAt, grantedAt),
        effective_powers: personalAssistantEffective(direct),
    };
    state.members.push(member);
    for (const grant of member.direct_powers) {
        recordAudit(member.student_id, member.name, member.university_id, grant.power, grant.expires_at, { grantedAt });
    }
    return clone(member);
}

export async function updateOrgMember(
    orgId: number,
    studentId: number,
    body: OrgMemberUpdateRequest,
): Promise<OrgMemberDetail> {
    void orgId;
    const member = state.members.find((item) => item.student_id === studentId);
    if (!member) throw mockError(404, 'member_not_found', 'Member not found.');
    const title = typeof body.display_title === 'string' ? body.display_title.trim() : '';
    member.display_title = title || null;
    return clone(member);
}

export async function replaceOrgMemberPowers(
    orgId: number,
    studentId: number,
    body: OrgMemberPowersReplaceRequest,
): Promise<OrgMemberDetail> {
    void orgId;
    const member = state.members.find((item) => item.student_id === studentId);
    if (!member) throw mockError(404, 'member_not_found', 'Member not found.');
    if (body.preset_id && body.powers != null) {
        throw mockError(422, 'validation_error', 'preset_id and powers cannot both be provided.');
    }
    if (!body.preset_id && body.powers == null) {
        throw mockError(422, 'validation_error', 'Provide either preset_id or powers.');
    }
    let nextGrants: OrgMemberPowerGrantItem[];
    const grantedAt = nowIso();
    if (body.preset_id) {
        nextGrants = grantsFromPowers(
            presetDirect(body.preset_id),
            body.preset_expires_at ?? null,
            grantedAt,
        );
    } else {
        nextGrants = (body.powers ?? [])
            .filter((item) => item && typeof item.power === 'string')
            .map((item) => ({
                power: item.power,
                granted_at: grantedAt,
                expires_at: item.expires_at ?? null,
            }))
            .sort((a, b) => a.power.localeCompare(b.power));
    }
    const previous = new Map(member.direct_powers.map((grant) => [grant.power, grant]));
    const next = new Map(nextGrants.map((grant) => [grant.power, grant]));
    for (const [power, grant] of previous) {
        const replacement = next.get(power);
        if (!replacement) {
            recordAudit(member.student_id, member.name, member.university_id, power, grant.expires_at, {
                revoked: true,
                reason: 'replaced',
            });
        } else if ((replacement.expires_at ?? null) !== (grant.expires_at ?? null)) {
            recordAudit(member.student_id, member.name, member.university_id, power, grant.expires_at, {
                revoked: true,
                reason: 'expiry_updated',
            });
        }
    }
    for (const grant of nextGrants) {
        const old = previous.get(grant.power);
        if (!old || (old.expires_at ?? null) !== (grant.expires_at ?? null)) {
            recordAudit(member.student_id, member.name, member.university_id, grant.power, grant.expires_at, {
                grantedAt,
            });
        }
    }
    member.direct_powers = nextGrants;
    member.effective_powers = personalAssistantEffective(nextGrants.map((grant) => grant.power));
    return clone(member);
}

export async function removeOrgMember(orgId: number, studentId: number): Promise<void> {
    void orgId;
    const index = state.members.findIndex((item) => item.student_id === studentId);
    if (index === -1) throw mockError(404, 'member_not_found', 'Member not found.');
    const member = state.members[index];
    if (member.is_also_acting_president) {
        throw mockError(409, 'acting_president_active', 'Revoke acting president status before removing this member.');
    }
    for (const grant of member.direct_powers) {
        recordAudit(member.student_id, member.name, member.university_id, grant.power, grant.expires_at, {
            revoked: true,
            reason: 'member_removed',
        });
    }
    state.members.splice(index, 1);
}

export async function getOrgPowerAudit(orgId: number, limit = 50): Promise<OrgPowerAuditResponse> {
    const bounded = Math.max(1, Math.min(100, Math.trunc(limit)));
    return clone({
        org_id: orgId,
        entries: state.audit.slice(0, bounded),
    });
}

export async function searchStudents(query: string, limit = 20): Promise<StudentSearchResult[]> {
    const term = query.trim().toLowerCase();
    if (term.length < 2) return [];
    return clone(
        MOCK_STUDENT_DIRECTORY
            .filter(
                (student) =>
                    student.name.toLowerCase().includes(term) ||
                    student.university_id.toLowerCase().includes(term) ||
                    (student.department ?? '').toLowerCase().includes(term),
            )
            .slice(0, Math.max(1, Math.min(50, limit))),
    );
}

export async function getActingPresident(orgId: number): Promise<ActingPresidentResponse> {
    return clone({ org_id: orgId, acting_presidents: state.actingPresidents });
}

export async function assignActingPresident(orgId: number, studentId: number): Promise<ActingPresidentResponse> {
    if (!state.actingPresidents.some((item) => item.student_id === studentId)) {
        const member = state.members.find((item) => item.student_id === studentId);
        const student = MOCK_STUDENT_DIRECTORY.find((item) => item.student_id === studentId);
        const name = member?.name ?? student?.name ?? 'Student';
        const universityId = member?.university_id ?? student?.university_id ?? `STU-${studentId}`;
        state.actingPresidents = [
            ...state.actingPresidents,
            {
                student_id: studentId,
                university_id: universityId,
                name,
                assigned_by_user_id: 'u-lin',
                assigned_at: nowIso(),
            },
        ];
        if (member) member.is_also_acting_president = true;
    }
    return clone({ org_id: orgId, acting_presidents: state.actingPresidents });
}

export async function unassignActingPresident(orgId: number, studentId: number): Promise<ActingPresidentResponse> {
    state.actingPresidents = state.actingPresidents.filter((item) => item.student_id !== studentId);
    const member = state.members.find((item) => item.student_id === studentId);
    if (member) member.is_also_acting_president = false;
    return clone({ org_id: orgId, acting_presidents: state.actingPresidents });
}

export async function revokeActingPresident(orgId: number): Promise<ActingPresidentResponse> {
    state.actingPresidents = [];
    for (const member of state.members) member.is_also_acting_president = false;
    return clone({ org_id: orgId, acting_presidents: [] });
}
