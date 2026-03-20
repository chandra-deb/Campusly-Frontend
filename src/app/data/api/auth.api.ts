import { API_CONFIG } from '@/app/core/constants/api.constants';
import { request } from '@/app/data/api/http.client';
import type {
    AuthMeResponse,
    LoginResponse,
    RefreshTokenRequest,
    RefreshTokenResponse,
} from '@/app/data/models/auth.models';

export async function refreshTokenRequest(payload: RefreshTokenRequest): Promise<RefreshTokenResponse> {
    return request<RefreshTokenResponse>({
        url: API_CONFIG.REFRESH_ENDPOINT,
        method: 'POST',
        data: payload,
        skipAuth: true,
        retryOnUnauthorized: false,
    });
}

export async function loginRequest(payload: {
    email: string;
    password: string;
}): Promise<LoginResponse> {
    return request<LoginResponse>({
        url: '/auth/login',
        method: 'POST',
        data: payload,
        skipAuth: true,
        retryOnUnauthorized: false,
    });
}

export async function meRequest(): Promise<AuthMeResponse> {
    return request<AuthMeResponse>({
        url: '/auth/me',
        method: 'GET',
    });
}
