import { ORG_TEAM_ENDPOINTS } from '@/app/core/constants/api.constants';
import { request, type HttpMethod } from '@/app/data/api/http.client';
import { unwrapApiPayload } from '@/app/data/models/activity.models';
import {
    mapOrgMemberDetailResponse,
    mapOrgMemberListResponse,
    mapOrgPowerAuditResponse,
    mapPowerCatalogResponse,
    type OrgMemberAddRequest,
    type OrgMemberDetail,
    type OrgMemberListResponse,
    type OrgMemberPowersReplaceRequest,
    type OrgMemberUpdateRequest,
    type OrgPowerAuditResponse,
    type PowerCatalogResponse,
} from '@/modules/president/models/org-team.models';

async function payload(url: string, method: HttpMethod = 'GET', data?: unknown): Promise<unknown> {
    return unwrapApiPayload<unknown>(await request<unknown>({ url, method, data: data as never }));
}

export async function getPowerCatalog(): Promise<PowerCatalogResponse> {
    return mapPowerCatalogResponse(await payload(ORG_TEAM_ENDPOINTS.POWER_CATALOG));
}

export async function getOrgMembers(orgId: number): Promise<OrgMemberListResponse> {
    return mapOrgMemberListResponse(await payload(ORG_TEAM_ENDPOINTS.MEMBERS(orgId)));
}

export async function addOrgMember(
    orgId: number,
    body: OrgMemberAddRequest,
): Promise<OrgMemberDetail> {
    return mapOrgMemberDetailResponse(await payload(ORG_TEAM_ENDPOINTS.MEMBERS(orgId), 'POST', body));
}

export async function updateOrgMember(
    orgId: number,
    studentId: number,
    body: OrgMemberUpdateRequest,
): Promise<OrgMemberDetail> {
    return mapOrgMemberDetailResponse(
        await payload(ORG_TEAM_ENDPOINTS.MEMBER(orgId, studentId), 'PATCH', body),
    );
}

export async function replaceOrgMemberPowers(
    orgId: number,
    studentId: number,
    body: OrgMemberPowersReplaceRequest,
): Promise<OrgMemberDetail> {
    return mapOrgMemberDetailResponse(
        await payload(ORG_TEAM_ENDPOINTS.MEMBER_POWERS(orgId, studentId), 'PUT', body),
    );
}

export async function removeOrgMember(orgId: number, studentId: number): Promise<void> {
    await payload(ORG_TEAM_ENDPOINTS.MEMBER(orgId, studentId), 'DELETE');
}

export async function getOrgPowerAudit(orgId: number, limit = 50): Promise<OrgPowerAuditResponse> {
    const bounded = Math.max(1, Math.min(100, Math.trunc(limit)));
    return mapOrgPowerAuditResponse(await payload(ORG_TEAM_ENDPOINTS.POWER_AUDIT(orgId, bounded)));
}
