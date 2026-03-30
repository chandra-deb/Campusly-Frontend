import { API_CONFIG, AUTH_ENDPOINTS } from '@/app/core/constants/api.constants';
import { request } from '@/app/data/api/http.client';
import type {
    ApiMessageResponse,
    AuthMeResponse,
    LoginResponse,
    RegisterStudentRequest,
    RefreshTokenRequest,
    RefreshTokenResponse,
    ResendVerificationRequest,
    VerifyEmailRequest,
    ForgotPasswordRequest,
    ResetPasswordRequest,
    RegisterAdminRequest,
} from '@/app/data/models/auth.models';
import { mapApiMessageResponse, mapAuthMeResponse } from '@/app/data/models/auth.models';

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
        url: AUTH_ENDPOINTS.LOGIN,
        method: 'POST',
        data: payload,
        skipAuth: true,
        retryOnUnauthorized: false,
    });
}

export async function meRequest(): Promise<AuthMeResponse> {
    const response = await request<unknown>({
        url: AUTH_ENDPOINTS.ME,
        method: 'GET',
    });

    return mapAuthMeResponse(response);
}

export async function registerStudentRequest(payload: RegisterStudentRequest): Promise<ApiMessageResponse> {
    const response = await request<unknown>({
        url: AUTH_ENDPOINTS.REGISTER_STUDENT,
        method: 'POST',
        data: payload,
        skipAuth: true,
        retryOnUnauthorized: false,
    });

    return mapApiMessageResponse(response);
}

export async function registerAdminRequest(payload: RegisterAdminRequest): Promise<ApiMessageResponse> {
    const response = await request<unknown>({
        url: AUTH_ENDPOINTS.REGISTER_ADMIN,
        method: 'POST',
        data: payload,
        skipAuth: true,
        retryOnUnauthorized: false,
    });

    return mapApiMessageResponse(response);
}

export async function verifyEmailRequest(payload: VerifyEmailRequest): Promise<ApiMessageResponse> {
    const response = await request<unknown>({
        url: AUTH_ENDPOINTS.VERIFY_EMAIL,
        method: 'POST',
        data: payload,
        skipAuth: true,
        retryOnUnauthorized: false,
    });

    return mapApiMessageResponse(response);
}

export async function resendVerificationRequest(payload: ResendVerificationRequest): Promise<ApiMessageResponse> {
    const response = await request<unknown>({
        url: AUTH_ENDPOINTS.RESEND_VERIFICATION,
        method: 'POST',
        data: payload,
        skipAuth: true,
        retryOnUnauthorized: false,
    });

    return mapApiMessageResponse(response);
}

export async function forgotPasswordRequest(payload: ForgotPasswordRequest): Promise<ApiMessageResponse> {
    const response = await request<unknown>({
        url: AUTH_ENDPOINTS.FORGOT_PASSWORD,
        method: 'POST',
        data: payload,
        skipAuth: true,
        retryOnUnauthorized: false,
    });

    return mapApiMessageResponse(response);
}

export async function resetPasswordRequest(payload: ResetPasswordRequest): Promise<ApiMessageResponse> {
    const response = await request<unknown>({
        url: AUTH_ENDPOINTS.RESET_PASSWORD,
        method: 'POST',
        data: payload,
        skipAuth: true,
        retryOnUnauthorized: false,
    });

    return mapApiMessageResponse(response);
}
