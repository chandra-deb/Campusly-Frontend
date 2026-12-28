import {
    checkAttendanceEligibility,
    getActivities,
    getActivityParticipants,
    getMyRegistrations,
    getParticipationHistory,
    joinWaitlist,
    leaveWaitlist,
    markAttendance,
    registerForActivity,
    withdrawFromActivity,
} from '@/app/data/api/activities.api';
import { mergeTeamRegistrations } from '@/app/data/models/team-client';
import type {
    ActivityParticipantsResponse,
    AttendanceCheckResponse,
    AttendanceMarkResponse,
    VolunteerAttendanceMarkRequest,
    LeaveWaitlistResponse,
    MyRegistrationsResponse,
    RegistrationResultResponse,
    ActivitySummary,
    ActivityType,
    ParticipationHistoryActivitySummary,
    WithdrawResponse,
} from '@/app/data/models/activity.models';

export interface RegisteredActivityProgressSummary {
    activityId: number;
    title: string;
    type: ActivityType;
    roleLabel?: string | null;
    location?: string | null;
    startDate?: string | null;
    completedSteps: number;
    totalSteps: number;
    percentage: number;
}

function toSafePercentage(value: number): number {
    if (!Number.isFinite(value)) {
        return 0;
    }

    return Math.max(0, Math.min(100, Math.round(value)));
}

function mapHistoryItemToProgressSummary(
    activity: ParticipationHistoryActivitySummary,
): RegisteredActivityProgressSummary {
    return {
        activityId: activity.activity_id,
        title: activity.activity_title,
        type: activity.type ?? 'GENERAL',
        roleLabel: activity.role_label ?? null,
        location: activity.location,
        startDate: activity.start_date,
        completedSteps: Math.max(0, activity.attended_sessions),
        totalSteps: Math.max(0, activity.total_sessions),
        percentage: toSafePercentage(activity.completion_percentage),
    };
}

export async function getPublishedActivities(): Promise<ActivitySummary[]> {
    return getActivities({
        status: 'PUBLISHED',
        limit: 100,
        skip: 0,
    });
}

export async function getRegisteredActivityProgressList(): Promise<RegisteredActivityProgressSummary[]> {
    const participationHistory = await getParticipationHistory();

    if (!participationHistory.activities.length) {
        return [];
    }

    return participationHistory.activities
        .filter((activity) => activity.registration_status === 'REGISTERED')
        .map(mapHistoryItemToProgressSummary)
        .sort((a, b) => {
            const aTime = a.startDate ? Date.parse(a.startDate) : 0;
            const bTime = b.startDate ? Date.parse(b.startDate) : 0;
            return bTime - aTime;
        });
}

export async function registerForStudentActivity(
    activityId: number,
    inviteToken?: string,
): Promise<RegistrationResultResponse> {
    return registerForActivity(activityId, inviteToken);
}

export async function joinStudentActivityWaitlist(
    activityId: number,
    inviteToken?: string,
): Promise<RegistrationResultResponse> {
    return joinWaitlist(activityId, inviteToken);
}

export async function withdrawStudentActivity(activityId: number): Promise<WithdrawResponse> {
    return withdrawFromActivity(activityId);
}

export async function leaveStudentActivityWaitlist(activityId: number): Promise<LeaveWaitlistResponse> {
    return leaveWaitlist(activityId);
}

export async function getStudentActivityParticipants(activityId: number): Promise<ActivityParticipantsResponse> {
    return getActivityParticipants(activityId);
}

export async function checkStudentAttendanceEligibility(
    token: string,
): Promise<AttendanceCheckResponse> {
    return checkAttendanceEligibility(token);
}

export async function confirmStudentAttendanceByToken(
    token: string,
): Promise<AttendanceMarkResponse> {
    return markAttendance({ token });
}

export async function confirmStudentAttendanceByVolunteer(
    payload: VolunteerAttendanceMarkRequest,
): Promise<AttendanceMarkResponse> {
    return markAttendance(payload);
}

/** Team memberships win over their per-person compatibility projections. */
export async function getStudentActivityRegistrations(): Promise<MyRegistrationsResponse> {
    return mergeTeamRegistrations(await getMyRegistrations());
}
