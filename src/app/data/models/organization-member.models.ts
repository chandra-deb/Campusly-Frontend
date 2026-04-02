import type { OrgRole } from '@/app/data/models/auth.models';
import {
    asArray,
    asRecord,
    readBoolean,
    readEnum,
    readNullableString,
    readNumber,
    readString,
    unwrapApiPayload,
} from '@/app/data/models/model.utils';

const ORG_ROLES = ['PRESIDENT', 'VICE_PRESIDENT', 'MEMBER'] as const;

export interface OrganizationMemberResponse {
    role_id: number;
    org_id: number;
    role: OrgRole;
    assigned_at: string;
    is_active: boolean;
    student_id: string;
    department: string;
    year: number;
    phone: string | null;
    user_id: string;
    name: string;
    email: string;
}

export interface OrganizationMembersResponse {
    members: OrganizationMemberResponse[];
    total: number;
    skip: number;
    limit: number;
}

export interface OrganizationMemberCreateRequest {
    student_user_id: string;
    role: Extract<OrgRole, 'MEMBER' | 'VICE_PRESIDENT'>;
}

export interface OrganizationMemberListParams {
    skip?: number;
    limit?: number;
    include_inactive?: boolean;
}

export interface OrganizationStudentSearchResult {
    user_id: string | null;
    student_id: number;
    university_id: string;
    name: string;
    email: string;
    department: string;
    year: number;
}

export interface OrganizationStudentSearchResponse {
    query: string;
    results: OrganizationStudentSearchResult[];
    total: number;
}

export function mapOrganizationMember(raw: unknown): OrganizationMemberResponse {
    const source = asRecord(raw);

    return {
        role_id: readNumber(source.role_id),
        org_id: readNumber(source.org_id),
        role: readEnum(source.role, ORG_ROLES, 'MEMBER'),
        assigned_at: readString(source.assigned_at),
        is_active: readBoolean(source.is_active, false),
        student_id: readString(source.student_id),
        department: readString(source.department),
        year: readNumber(source.year),
        phone: readNullableString(source.phone),
        user_id: readString(source.user_id),
        name: readString(source.name, 'Unknown Member'),
        email: readString(source.email),
    };
}

export function mapOrganizationMembersResponse(raw: unknown): OrganizationMembersResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));

    return {
        members: asArray(source.members).map(mapOrganizationMember),
        total: readNumber(source.total),
        skip: readNumber(source.skip),
        limit: readNumber(source.limit),
    };
}

function mapOrganizationStudentSearchResult(raw: unknown): OrganizationStudentSearchResult {
    const source = asRecord(raw);

    return {
        user_id: readNullableString(source.user_id),
        student_id: readNumber(source.student_id),
        university_id: readString(source.university_id),
        name: readString(source.name, 'Unknown Student'),
        email: readString(source.email),
        department: readString(source.department),
        year: readNumber(source.year),
    };
}

export function mapOrganizationStudentSearchResponse(raw: unknown): OrganizationStudentSearchResponse {
    const root = asRecord(raw);
    const source = 'data' in root || 'result' in root || 'item' in root
        ? asRecord(unwrapApiPayload<unknown>(raw))
        : root;

    return {
        query: readString(source.query),
        results: asArray(source.results).map(mapOrganizationStudentSearchResult),
        total: readNumber(source.total),
    };
}
