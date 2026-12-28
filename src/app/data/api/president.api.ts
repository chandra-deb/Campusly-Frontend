import { ACTIVITY_ENDPOINTS, PRESIDENT_ENDPOINTS, TEAM_ENDPOINTS } from '@/app/core/constants/api.constants';
import { request, type HttpMethod } from '@/app/data/api/http.client';
import { mapAttendanceProgressResponse, mapUnlinkActivityRoleResponse, unwrapApiPayload } from '@/app/data/models/activity.models';
import { mapActingPresidentResponse, mapActivityDetailWithSessions, mapAttendanceRosterSummary, mapAttendanceWindows, mapPresidentActivitySession, mapRosterStudents, mapSessionAttendanceStats, mapStudentOrganizationActivities, mapWindowAttendanceStats } from '@/app/data/models/president.models';
import type { AttendanceProgressResponse, CreateActivityRoleRequest, LinkActivityRoleRequest, SetSessionRolesRequest, UnlinkActivityRoleResponse } from '@/app/data/models/activity.models';
import type { ActingPresidentResponse, ActivityDetailWithSessions, ActivityRegistrationSettingsPayload, AttendanceRosterSummary, AttendanceWindow, CreateActivityPayload, CreateAttendanceWindowPayload, CreateSessionPayload, PresidentActivitySession, RosterStudent, SessionAttendanceStats, SessionMutationResponse, StudentOrganizationActivities, StudentSearchResult, WindowAttendanceStats } from '@/app/data/models/president.models';

const payload = async (url: string, method: HttpMethod = 'GET', data?: unknown) => unwrapApiPayload<unknown>(await request<unknown>({ url, method, data: data as any }));
export async function getActivityDetailForPresident(id: number): Promise<ActivityDetailWithSessions> { return mapActivityDetailWithSessions(await payload(PRESIDENT_ENDPOINTS.DETAIL(id))); }
export async function createActivity(data: CreateActivityPayload): Promise<{ id: number }> { const p = await payload(PRESIDENT_ENDPOINTS.CREATE_ACTIVITY, 'POST', data) as Record<string, unknown>; return { id: Number(p?.id ?? p?.activity_id ?? 0) }; }
export async function updateRegistrationSettings(activityId: number, data: ActivityRegistrationSettingsPayload): Promise<ActivityDetailWithSessions> {
    return mapActivityDetailWithSessions(await payload(TEAM_ENDPOINTS.REGISTRATION_SETTINGS(activityId), 'PATCH', data));
}
export interface PublishActivityOptions { publishChildren?: boolean; notifyStudents?: boolean; }
export async function publishActivity(id: number, options?: PublishActivityOptions): Promise<void> {
    const query = new URLSearchParams();
    if (typeof options?.publishChildren === 'boolean') query.set('publish_children', String(options.publishChildren));
    if (typeof options?.notifyStudents === 'boolean') query.set('notify_students', String(options.notifyStudents));
    const queryString = query.toString();
    await payload(`${PRESIDENT_ENDPOINTS.PUBLISH(id)}${queryString ? `?${queryString}` : ''}`, 'POST');
}
export async function createActivityRole(hostActivityId: number, data: CreateActivityRoleRequest): Promise<ActivityDetailWithSessions> {
    return mapActivityDetailWithSessions(await payload(ACTIVITY_ENDPOINTS.ROLES(hostActivityId), 'POST', data));
}
export async function linkActivityRole(hostActivityId: number, data: LinkActivityRoleRequest): Promise<ActivityDetailWithSessions> {
    return mapActivityDetailWithSessions(await payload(ACTIVITY_ENDPOINTS.ROLE_LINK(hostActivityId), 'POST', data));
}
export async function unlinkActivityRole(hostActivityId: number, childActivityId: number): Promise<UnlinkActivityRoleResponse> {
    return mapUnlinkActivityRoleResponse(await payload(ACTIVITY_ENDPOINTS.ROLE_UNLINK(hostActivityId, childActivityId), 'DELETE'));
}
export async function setSessionRoles(hostActivityId: number, sessionId: number, data: SetSessionRolesRequest): Promise<PresidentActivitySession> {
    const mapped = mapPresidentActivitySession(await payload(ACTIVITY_ENDPOINTS.SESSION_ROLES(hostActivityId, sessionId), 'PUT', data));
    if (!mapped) throw new Error('Invalid session roles response');
    return mapped;
}
export async function createSession(id: number, data: CreateSessionPayload): Promise<PresidentActivitySession> { return (await payload(PRESIDENT_ENDPOINTS.SESSIONS(id), 'POST', data)) as PresidentActivitySession; }
export async function updateSession(id: number, sid: number, data: CreateSessionPayload): Promise<PresidentActivitySession> { return (await payload(PRESIDENT_ENDPOINTS.SESSION(id, sid), 'PATCH', data)) as PresidentActivitySession; }
export async function deleteSession(id: number, sid: number): Promise<SessionMutationResponse> { return (await payload(PRESIDENT_ENDPOINTS.SESSION(id, sid), 'DELETE')) as SessionMutationResponse; }
export async function cancelRegistration(id: number, studentId: number): Promise<void> { await payload(PRESIDENT_ENDPOINTS.CANCEL_REGISTRATION(id, studentId), 'POST'); }
export async function getAttendanceRosterSummary(id: number): Promise<AttendanceRosterSummary> { return mapAttendanceRosterSummary(await payload(PRESIDENT_ENDPOINTS.ROSTER_SUMMARY(id))); }
export async function getAttendanceRoster(id: number, params: Record<string, string | number | undefined> = {}): Promise<RosterStudent[]> { const q = Object.entries(params).filter(([,v]) => v !== undefined && v !== '').map(([k,v]) => `${k}=${encodeURIComponent(String(v))}`).join('&'); return mapRosterStudents(await payload(`${PRESIDENT_ENDPOINTS.ROSTER(id)}${q ? `?${q}` : ''}`)); }
export async function getStudentAttendanceProgressForPresident(activityId: number, studentId: number): Promise<AttendanceProgressResponse> { return mapAttendanceProgressResponse(await payload(PRESIDENT_ENDPOINTS.STUDENT_ATTENDANCE_PROGRESS(activityId, studentId))); }
export async function getSessionAttendanceStats(id: number, sid: number): Promise<SessionAttendanceStats> { return mapSessionAttendanceStats(await payload(PRESIDENT_ENDPOINTS.SESSION_STATS(id, sid))); }
export async function getWindowAttendanceStats(id: number, wid: number): Promise<WindowAttendanceStats> { return mapWindowAttendanceStats(await payload(PRESIDENT_ENDPOINTS.WINDOW_STATS(id, wid))); }
export async function getSessionWindows(sid: number): Promise<AttendanceWindow[]> { return mapAttendanceWindows(await payload(PRESIDENT_ENDPOINTS.SESSION_WINDOWS(sid))); }
export async function createAttendanceWindow(sid: number, data: CreateAttendanceWindowPayload): Promise<AttendanceWindow> { return (await payload(PRESIDENT_ENDPOINTS.SESSION_WINDOWS(sid), 'POST', data)) as AttendanceWindow; }
export async function activateAttendanceWindow(id: number): Promise<void> { await payload(PRESIDENT_ENDPOINTS.WINDOW_ACTIVATE(id), 'POST'); }
export async function deactivateAttendanceWindow(id: number): Promise<void> { await payload(PRESIDENT_ENDPOINTS.WINDOW_DEACTIVATE(id), 'POST'); }
export async function extendAttendanceWindow(id: number, minutes: number): Promise<void> { await payload(PRESIDENT_ENDPOINTS.WINDOW_EXTEND(id), 'POST', { additional_minutes: Math.min(120, Math.max(1, minutes)) }); }
export async function deleteAttendanceWindow(id: number): Promise<void> { await payload(PRESIDENT_ENDPOINTS.WINDOW(id), 'DELETE'); }
export async function searchStudents(query: string, limit = 20): Promise<StudentSearchResult[]> {
    const result = await payload(PRESIDENT_ENDPOINTS.STUDENT_SEARCH(query, limit));
    const items = Array.isArray(result)
        ? result
        : (result as { results?: unknown[] } | null)?.results ?? [];
    return items.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')).map((item) => ({
        student_id: Number(item.student_id ?? 0),
        university_id: String(item.university_id ?? ''),
        name: String(item.name ?? ''),
        department: item.department == null ? undefined : String(item.department),
        year: item.year == null ? undefined : Number(item.year),
    }));
}
export async function getStudentOrganizationActivities(orgId: number, studentId: number): Promise<StudentOrganizationActivities> {
    return mapStudentOrganizationActivities(await payload(PRESIDENT_ENDPOINTS.STUDENT_ACTIVITIES(orgId, studentId)));
}
export async function getActingPresident(orgId: number): Promise<ActingPresidentResponse> {
    return mapActingPresidentResponse(await payload(PRESIDENT_ENDPOINTS.ACTING_PRESIDENT(orgId)));
}
export async function assignActingPresident(orgId: number, studentId: number): Promise<ActingPresidentResponse> {
    return mapActingPresidentResponse(await payload(PRESIDENT_ENDPOINTS.ACTING_PRESIDENT(orgId), 'PUT', { student_id: studentId }));
}
export async function unassignActingPresident(orgId: number, studentId: number): Promise<ActingPresidentResponse> {
    return mapActingPresidentResponse(await payload(PRESIDENT_ENDPOINTS.ACTING_PRESIDENT_MEMBER(orgId, studentId), 'DELETE'));
}
export const removeActingPresident = unassignActingPresident;
export async function revokeActingPresident(orgId: number): Promise<ActingPresidentResponse> {
    return mapActingPresidentResponse(await payload(PRESIDENT_ENDPOINTS.ACTING_PRESIDENT(orgId), 'DELETE'));
}
export const revokeAllActingPresidents = revokeActingPresident;
