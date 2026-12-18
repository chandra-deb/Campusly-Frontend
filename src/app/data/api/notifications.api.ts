import { NOTIFICATION_ENDPOINTS } from '@/app/core/constants/api.constants';
import { request } from '@/app/data/api/http.client';
import type { ApiMessageResponse } from '@/app/data/models/auth.models';

export interface RegisterPushDeviceRequest {
    token: string;
    platform: 'android';
    previous_token?: string;
}

export interface UnregisterPushDeviceRequest {
    token: string;
}

export async function registerPushDeviceRequest(
    payload: RegisterPushDeviceRequest,
): Promise<ApiMessageResponse> {
    return request<ApiMessageResponse>({
        url: NOTIFICATION_ENDPOINTS.REGISTER_DEVICE,
        method: 'POST',
        data: payload,
    });
}

export async function unregisterPushDeviceRequest(
    payload: UnregisterPushDeviceRequest,
    accessToken?: string | null,
): Promise<ApiMessageResponse> {
    const explicitAuth = Boolean(accessToken);
    return request<ApiMessageResponse>({
        url: NOTIFICATION_ENDPOINTS.UNREGISTER_DEVICE,
        method: 'POST',
        data: payload,
        skipAuth: explicitAuth,
        retryOnUnauthorized: false,
        header: explicitAuth
            ? { Authorization: `Bearer ${accessToken}` }
            : undefined,
    });
}
