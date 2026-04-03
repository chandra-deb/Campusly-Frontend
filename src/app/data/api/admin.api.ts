import { ADMIN_ENDPOINTS } from '@/app/core/constants/api.constants';
import { request } from '@/app/data/api/http.client';
import type {
    AdminDashboardStats,
    AssignPresidentRequest,
    OrganizationCreateRequest,
    OrganizationUpdateRequest,
    OrganizationSummary,
    PresidentInfoResponse,
} from '@/app/data/models/admin.models';
import {
    mapAdminDashboardStats,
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
