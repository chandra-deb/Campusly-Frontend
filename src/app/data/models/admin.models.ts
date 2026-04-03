import {
    asArray,
    asRecord,
    readBoolean,
    readNumber,
    readNullableString,
    readString,
    unwrapApiPayload,
} from '@/app/data/models/model.utils';
import type { OrganizationMemberResponse } from '@/app/data/models/organization-member.models';
import { mapOrganizationMember } from '@/app/data/models/organization-member.models';

export interface OrganizationSummary {
    id: number;
    name: string;
    description: string | null;
    logo_url: string | null;
    is_active: boolean;
    created_by: string;
}

export interface OrganizationCreateRequest {
    name: string;
    description?: string | null;
}

export interface OrganizationUpdateRequest {
    name?: string | null;
    description?: string | null;
    logo_url?: string | null;
    is_active?: boolean | null;
}

export interface PresidentInfoResponse {
    role_id: number;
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

export interface AssignPresidentRequest {
    student_id: string;
}

export function mapOrganizationSummary(raw: unknown): OrganizationSummary {
    const source = asRecord(raw);

    return {
        id: readNumber(source.id),
        name: readString(source.name, 'Unnamed Organization'),
        description: readNullableString(source.description),
        logo_url: readNullableString(source.logo_url),
        is_active: readBoolean(source.is_active, false),
        created_by: readString(source.created_by),
    };
}

export function mapPresidentInfo(raw: unknown): PresidentInfoResponse {
    const source = asRecord(raw);

    return {
        role_id: readNumber(source.role_id),
        assigned_at: readString(source.assigned_at),
        is_active: readBoolean(source.is_active, false),
        student_id: readString(source.student_id),
        department: readString(source.department),
        year: readNumber(source.year),
        phone: readNullableString(source.phone),
        user_id: readString(source.user_id),
        name: readString(source.name, 'Unknown President'),
        email: readString(source.email),
    };
}

export function mapOrganizations(raw: unknown): OrganizationSummary[] {
    return asArray(unwrapApiPayload<unknown[]>(raw)).map(mapOrganizationSummary);
}

export interface AdminDashboardStats {
    totalOrganizations: number;
    activeOrganizations: number;
    needsAttentionCount: number;
    totalActivities: number;
    activeActivities: number;
    totalRegistrations: number;
    totalStudents: number;
}

export interface OrganizationWithPresident extends OrganizationSummary {
    president: PresidentInfoResponse | null;
    presidentLoading: boolean;
}

export interface OrganizationDetail extends OrganizationSummary {
    president: PresidentInfoResponse | null;
    members: OrganizationMemberResponse[];
    total_members: number;
}

export function mapAdminDashboardStats(raw: unknown): AdminDashboardStats {
    const source = asRecord(unwrapApiPayload<unknown>(raw));

    return {
        totalOrganizations: readNumber(source.total_organizations),
        activeOrganizations: readNumber(source.active_organizations),
        needsAttentionCount: readNumber(source.organizations_without_president),
        totalActivities: readNumber(source.total_activities),
        activeActivities: readNumber(source.active_activities),
        totalRegistrations: readNumber(source.total_registrations),
        totalStudents: readNumber(source.total_students),
    };
}

export function mapOrganizationDetail(raw: unknown): OrganizationDetail {
    const source = asRecord(unwrapApiPayload<unknown>(raw));

    return {
        id: readNumber(source.id),
        name: readString(source.name, 'Unnamed Organization'),
        description: readNullableString(source.description),
        logo_url: readNullableString(source.logo_url),
        is_active: readBoolean(source.is_active, false),
        created_by: readNullableString(source.created_by) ?? '',
        president: source.president ? mapPresidentInfo(source.president) : null,
        members: asArray(source.members).map(mapOrganizationMember),
        total_members: readNumber(source.total_members),
    };
}
