import { CHAT_DATA_SOURCE } from '@/modules/chat/data/chat.config';
import * as api from '@/app/data/api/org-team.api';
import {
    assignActingPresident,
    getActingPresident,
    revokeActingPresident,
    searchStudents,
    unassignActingPresident,
} from '@/app/data/api/president.api';
import type { ActingPresidentResponse, StudentSearchResult } from '@/app/data/models/president.models';
import type {
    OrgMemberAddRequest,
    OrgMemberDetail,
    OrgMemberListResponse,
    OrgMemberPowersReplaceRequest,
    OrgMemberUpdateRequest,
    OrgPowerAuditResponse,
    PowerCatalogResponse,
} from '../models/org-team.models';
import * as mock from './org-team.mock';

function useMock(): boolean {
    return CHAT_DATA_SOURCE === 'mock';
}

export function getPowerCatalog(): Promise<PowerCatalogResponse> {
    return useMock() ? mock.getPowerCatalog() : api.getPowerCatalog();
}

export function getOrgMembers(orgId: number): Promise<OrgMemberListResponse> {
    return useMock() ? mock.getOrgMembers(orgId) : api.getOrgMembers(orgId);
}

export function addOrgMember(orgId: number, body: OrgMemberAddRequest): Promise<OrgMemberDetail> {
    return useMock() ? mock.addOrgMember(orgId, body) : api.addOrgMember(orgId, body);
}

export function updateOrgMember(
    orgId: number,
    studentId: number,
    body: OrgMemberUpdateRequest,
): Promise<OrgMemberDetail> {
    return useMock()
        ? mock.updateOrgMember(orgId, studentId, body)
        : api.updateOrgMember(orgId, studentId, body);
}

export function replaceOrgMemberPowers(
    orgId: number,
    studentId: number,
    body: OrgMemberPowersReplaceRequest,
): Promise<OrgMemberDetail> {
    return useMock()
        ? mock.replaceOrgMemberPowers(orgId, studentId, body)
        : api.replaceOrgMemberPowers(orgId, studentId, body);
}

export function removeOrgMember(orgId: number, studentId: number): Promise<void> {
    return useMock() ? mock.removeOrgMember(orgId, studentId) : api.removeOrgMember(orgId, studentId);
}

export function getOrgPowerAudit(orgId: number, limit = 50): Promise<OrgPowerAuditResponse> {
    return useMock() ? mock.getOrgPowerAudit(orgId, limit) : api.getOrgPowerAudit(orgId, limit);
}

export interface ActingPresidentRepositoryApi {
    getActingPresident(orgId: number): Promise<ActingPresidentResponse>;
    assignActingPresident(orgId: number, studentId: number): Promise<ActingPresidentResponse>;
    unassignActingPresident(orgId: number, studentId: number): Promise<ActingPresidentResponse>;
    revokeActingPresident(orgId: number): Promise<ActingPresidentResponse>;
    searchStudents(query: string, limit?: number): Promise<StudentSearchResult[]>;
}

export const orgTeamActingPresidentApi: ActingPresidentRepositoryApi = {
    getActingPresident: (orgId) =>
        useMock() ? mock.getActingPresident(orgId) : getActingPresident(orgId),
    assignActingPresident: (orgId, studentId) =>
        useMock()
            ? mock.assignActingPresident(orgId, studentId)
            : assignActingPresident(orgId, studentId),
    unassignActingPresident: (orgId, studentId) =>
        useMock()
            ? mock.unassignActingPresident(orgId, studentId)
            : unassignActingPresident(orgId, studentId),
    revokeActingPresident: (orgId) =>
        useMock() ? mock.revokeActingPresident(orgId) : revokeActingPresident(orgId),
    searchStudents: (query, limit) =>
        useMock() ? mock.searchStudents(query, limit) : searchStudents(query, limit),
};
