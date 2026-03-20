import { ACTIVITY_ENDPOINTS } from '@/app/core/constants/api.constants';
import { request } from '@/app/data/api/http.client';
import type {
    ActivityDetailWithStatus,
    ActivityListParams,
    ActivitySummary,
} from '@/app/data/models/activity.models';
import {
    mapActivityDetailWithStatus,
    mapActivitySummary,
    unwrapApiPayload,
} from '@/app/data/models/activity.models';

function toQuery(params?: ActivityListParams): string {
    if (!params) {
        return '';
    }

    const query = new URLSearchParams();

    if (typeof params.skip === 'number') {
        query.set('skip', String(params.skip));
    }

    if (typeof params.limit === 'number') {
        query.set('limit', String(params.limit));
    }

    if (params.status) {
        query.set('status', params.status);
    }

    if (typeof params.org_id === 'number') {
        query.set('org_id', String(params.org_id));
    }

    const queryString = query.toString();
    return queryString ? `?${queryString}` : '';
}

export async function getActivities(params?: ActivityListParams): Promise<ActivitySummary[]> {
    const response = await request<unknown>({
        url: `${ACTIVITY_ENDPOINTS.LIST}${toQuery(params)}`,
        method: 'GET',
    });

    const rawItems = unwrapApiPayload<unknown[]>(response);
    return (Array.isArray(rawItems) ? rawItems : []).map(mapActivitySummary);
}

export async function getActivityDetailForStudent(
    activityId: number,
): Promise<ActivityDetailWithStatus> {
    const response = await request<unknown>({
        url: ACTIVITY_ENDPOINTS.DETAIL_FOR_STUDENT(activityId),
        method: 'GET',
    });

    const payload = unwrapApiPayload<unknown>(response);
    return mapActivityDetailWithStatus(payload);
}

export async function getActivityAttendanceProgress(activityId: number): Promise<unknown> {
    return request<unknown>({
        url: ACTIVITY_ENDPOINTS.ATTENDANCE_PROGRESS(activityId),
        method: 'GET',
    });
}
