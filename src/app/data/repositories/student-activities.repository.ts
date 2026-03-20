import {
    getActivities,
    getActivityAttendanceProgress,
    getActivityDetailForStudent,
    joinWaitlist,
    leaveWaitlist,
    registerForActivity,
    withdrawFromActivity,
} from '@/app/data/api/activities.api';
import type {
    ActivityDetailWithStatus,
    LeaveWaitlistResponse,
    RegistrationResultResponse,
    ActivitySummary,
    ActivityType,
    WithdrawResponse,
} from '@/app/data/models/activity.models';

export interface RegisteredActivityProgressSummary {
    activityId: number;
    title: string;
    type: ActivityType;
    location?: string | null;
    startDate?: string | null;
    completedSteps: number;
    totalSteps: number;
    percentage: number;
}

interface NormalizedProgress {
    completedSteps: number;
    totalSteps: number;
    percentage: number;
}

function readNumber(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
    }

    if (typeof value === 'string') {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : null;
    }

    return null;
}

function normalizeProgressFromResponse(progressResponse: unknown): NormalizedProgress | null {
    if (!progressResponse || typeof progressResponse !== 'object') {
        return null;
    }

    const source = progressResponse as Record<string, unknown>;

    const completedCandidates = [
        source.completed_steps,
        source.completedSteps,
        source.completed,
        source.attended_sessions,
        source.present_count,
    ];

    const totalCandidates = [
        source.total_steps,
        source.totalSteps,
        source.total,
        source.total_sessions,
        source.session_count,
    ];

    const percentageCandidates = [
        source.percentage,
        source.progress_percentage,
        source.progressPercent,
        source.rate,
    ];

    const completed = completedCandidates.map(readNumber).find((value) => value !== null) ?? null;
    const total = totalCandidates.map(readNumber).find((value) => value !== null) ?? null;
    const percentage = percentageCandidates.map(readNumber).find((value) => value !== null) ?? null;

    if (completed === null || total === null) {
        return null;
    }

    const boundedTotal = Math.max(0, total);
    const boundedCompleted = Math.min(Math.max(0, completed), boundedTotal || completed);

    const computedPercentage =
        typeof percentage === 'number'
            ? Math.max(0, Math.min(100, percentage))
            : boundedTotal > 0
                ? Math.round((boundedCompleted / boundedTotal) * 100)
                : 0;

    return {
        completedSteps: boundedCompleted,
        totalSteps: boundedTotal,
        percentage: computedPercentage,
    };
}

function fallbackProgressFromDetail(detail: ActivityDetailWithStatus): NormalizedProgress {
    const totalSteps = detail.sessions.length;
    const completedSteps = detail.sessions.filter((session) => session.status === 'COMPLETED').length;

    return {
        completedSteps,
        totalSteps,
        percentage: totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0,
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
    const publishedActivities = await getPublishedActivities();

    if (!publishedActivities.length) {
        return [];
    }

    const detailResults = await Promise.allSettled(
        publishedActivities.map((activity) => getActivityDetailForStudent(activity.id)),
    );

    const registeredDetails = detailResults
        .filter((result): result is PromiseFulfilledResult<ActivityDetailWithStatus> => result.status === 'fulfilled')
        .map((result) => result.value)
        .filter((detail) => detail.registration_status.user_state === 'REGISTERED');

    const progressResults = await Promise.allSettled(
        registeredDetails.map((detail) => getActivityAttendanceProgress(detail.id)),
    );

    return registeredDetails
        .map((detail, index) => {
            const progressResult = progressResults[index];

            const normalizedFromApi =
                progressResult && progressResult.status === 'fulfilled'
                    ? normalizeProgressFromResponse(progressResult.value)
                    : null;

            const normalized = normalizedFromApi ?? fallbackProgressFromDetail(detail);

            return {
                activityId: detail.id,
                title: detail.title,
                type: detail.type,
                location: detail.location,
                startDate: detail.start_date,
                completedSteps: normalized.completedSteps,
                totalSteps: normalized.totalSteps,
                percentage: normalized.percentage,
            };
        })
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
