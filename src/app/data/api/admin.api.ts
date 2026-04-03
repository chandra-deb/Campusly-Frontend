import { ADMIN_ENDPOINTS } from '@/app/core/constants/api.constants';
import { appendQueryToPath } from '@/app/core/utils/query-string';
import { request } from '@/app/data/api/http.client';
import type {
    AdminDashboardStats,
    AssignPresidentRequest,
    OrganizationDetail,
    OrganizationCreateRequest,
    OrganizationUpdateRequest,
    OrganizationSummary,
    PresidentInfoResponse,
} from '@/app/data/models/admin.models';
import {
    mapAdminDashboardStats,
    mapOrganizationDetail,
    mapOrganizationSummary,
    mapOrganizations,
    mapPresidentInfo,
} from '@/app/data/models/admin.models';

export async function getOrganizations(): Promise<OrganizationSummary[]> {
    const response = await request<unknown>({
        url: ADMIN_ENDPOINTS.ORGANIZATIONS,
        method: 'GET',
    });

    return mapOrganizations(response);
}

export async function createOrganization(payload: OrganizationCreateRequest): Promise<OrganizationSummary> {
    const response = await request<unknown>({
        url: ADMIN_ENDPOINTS.ORGANIZATIONS,
        method: 'POST',
        data: payload,
    });

    return mapOrganizationSummary(response);
}

export async function getOrganizationPresident(orgId: number): Promise<PresidentInfoResponse> {
    const response = await request<unknown>({
        url: ADMIN_ENDPOINTS.ORGANIZATION_PRESIDENT(orgId),
        method: 'GET',
    });

    return mapPresidentInfo(response);
}

export async function getOrganizationDetail(
    orgId: number,
    options?: {
        memberSkip?: number;
        memberLimit?: number;
        includeInactiveMembers?: boolean;
    },
): Promise<OrganizationDetail> {
    const response = await request<unknown>({
        url: appendQueryToPath(ADMIN_ENDPOINTS.ORGANIZATION_DETAIL(orgId), {
            member_skip: typeof options?.memberSkip === 'number' ? String(options.memberSkip) : undefined,
            member_limit: typeof options?.memberLimit === 'number' ? String(options.memberLimit) : undefined,
            include_inactive_members: options?.includeInactiveMembers ? 'true' : undefined,
        }),
        method: 'GET',
    });

    return mapOrganizationDetail(response);
}

export async function getAdminStatsOverview(): Promise<AdminDashboardStats> {
    const response = await request<unknown>({
        url: ADMIN_ENDPOINTS.STATS_OVERVIEW,
        method: 'GET',
    });

    return mapAdminDashboardStats(response);
}

export async function updateOrganization(
    orgId: number,
    payload: OrganizationUpdateRequest,
): Promise<OrganizationSummary> {
    const response = await request<unknown>({
        url: ADMIN_ENDPOINTS.ORGANIZATION_DETAIL(orgId),
        method: 'PATCH' as UniApp.RequestOptions['method'],
        data: payload,
    });

    return mapOrganizationSummary(response);
}

export async function assignOrganizationPresident(
    orgId: number,
    payload: AssignPresidentRequest,
): Promise<void> {
    await request<unknown>({
        url: ADMIN_ENDPOINTS.ORGANIZATION_PRESIDENT(orgId),
        method: 'POST',
        data: payload,
    });
}
