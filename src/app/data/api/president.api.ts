import { PRESIDENT_ENDPOINTS, VOLUNTEER_ENDPOINTS } from '@/app/core/constants/api.constants';
import { appendQueryToPath } from '@/app/core/utils/query-string';
import { ApiError, request } from '@/app/data/api/http.client';
import type {
    OrganizationMemberCreateRequest,
    OrganizationMemberListParams,
    OrganizationMemberResponse,
    OrganizationMembersResponse,
    OrganizationStudentSearchResponse,
} from '@/app/data/models/organization-member.models';
import {
    mapOrganizationMember,
    mapOrganizationMembersResponse,
    mapOrganizationStudentSearchResponse,
} from '@/app/data/models/organization-member.models';

export async function getOrganizationMembers(
    orgId: number,
    params?: OrganizationMemberListParams,
): Promise<OrganizationMembersResponse> {
    const response = await request<unknown>({
        url: appendQueryToPath(PRESIDENT_ENDPOINTS.ORGANIZATION_MEMBERS(orgId), {
            skip: typeof params?.skip === 'number' ? params.skip : undefined,
            limit: typeof params?.limit === 'number' ? params.limit : undefined,
            include_inactive: params?.include_inactive ? 'true' : undefined,
        }),
        method: 'GET',
    });

    return mapOrganizationMembersResponse(response);
}

export async function addOrganizationMember(
    orgId: number,
    payload: OrganizationMemberCreateRequest,
): Promise<OrganizationMemberResponse> {
    const response = await request<unknown>({
        url: PRESIDENT_ENDPOINTS.ORGANIZATION_MEMBERS(orgId),
        method: 'POST',
        data: payload,
    });

    return mapOrganizationMember(response);
}

export async function deactivateOrganizationMember(
    orgId: number,
    studentId: number,
): Promise<OrganizationMemberResponse> {
    const response = await request<unknown>({
        url: PRESIDENT_ENDPOINTS.ORGANIZATION_MEMBER(orgId, studentId),
        method: 'DELETE',
    });

    return mapOrganizationMember(response);
}

export async function searchOrganizationStudents(
    orgId: number,
    query: string,
): Promise<OrganizationStudentSearchResponse> {
    try {
        const response = await request<unknown>({
            url: appendQueryToPath(PRESIDENT_ENDPOINTS.ORGANIZATION_STUDENT_SEARCH(orgId), {
                q: query,
                limit: 20,
            }),
            method: 'GET',
        });

        return mapOrganizationStudentSearchResponse(response);
    } catch (error) {
        if (!(error instanceof ApiError) || ![404, 405].includes(error.statusCode)) {
            throw error;
        }

        const fallback = await request<unknown>({
            url: appendQueryToPath(VOLUNTEER_ENDPOINTS.STUDENT_SEARCH, {
                q: query,
                limit: 20,
            }),
            method: 'GET',
        });

        return mapOrganizationStudentSearchResponse(fallback);
    }
}
