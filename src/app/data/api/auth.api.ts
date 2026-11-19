import { API_CONFIG, AUTH_ENDPOINTS } from '@/app/core/constants/api.constants';
import { rememberWebpushrUser } from '@/app/core/services/webpushr.service';
import { bindTpnsUser } from '@/app/core/services/tpns.service';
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
    UpdateProfileRequest,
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
        url: AUTH_ENDPOINTS.LOGIN,
        method: 'POST',
        data: payload,
        skipAuth: true,
        retryOnUnauthorized: false,
    });
}

export async function meRequest(): Promise<AuthMeResponse> {
    const profile = await request<AuthMeResponse>({
        url: AUTH_ENDPOINTS.ME,
        method: 'GET',
    });
    rememberWebpushrUser(profile);
    bindTpnsUser(profile);
    return profile;
}

export async function updateProfileRequest(
    payload: UpdateProfileRequest,
): Promise<AuthMeResponse> {
    const profile = await request<AuthMeResponse>({
        url: AUTH_ENDPOINTS.UPDATE_ME,
        method: 'PATCH',
        data: payload,
    });
    rememberWebpushrUser(profile);
    bindTpnsUser(profile);
    return profile;
}

/** Back-compat alias for the name-only call site. */
export async function updateProfileNameRequest(
    payload: { name: string },
): Promise<AuthMeResponse> {
    return updateProfileRequest(payload);
}

export async function registerStudentRequest(payload: RegisterStudentRequest): Promise<ApiMessageResponse> {
    return request<ApiMessageResponse>({
        url: AUTH_ENDPOINTS.REGISTER_STUDENT,
        method: 'POST',
        data: payload,
        skipAuth: true,
        retryOnUnauthorized: false,
    });
}

export async function verifyEmailRequest(payload: VerifyEmailRequest): Promise<ApiMessageResponse> {
    return request<ApiMessageResponse>({
        url: AUTH_ENDPOINTS.VERIFY_EMAIL,
        method: 'POST',
        data: payload,
        skipAuth: true,
        retryOnUnauthorized: false,
    });
}

export async function resendVerificationRequest(payload: ResendVerificationRequest): Promise<ApiMessageResponse> {
    return request<ApiMessageResponse>({
        url: AUTH_ENDPOINTS.RESEND_VERIFICATION,
        method: 'POST',
        data: payload,
        skipAuth: true,
        retryOnUnauthorized: false,
    });
}

export async function forgotPasswordRequest(payload: ForgotPasswordRequest): Promise<ApiMessageResponse> {
    return request<ApiMessageResponse>({
        url: AUTH_ENDPOINTS.FORGOT_PASSWORD,
        method: 'POST',
        data: payload,
        skipAuth: true,
        retryOnUnauthorized: false,
    });
}

export async function resetPasswordRequest(payload: ResetPasswordRequest): Promise<ApiMessageResponse> {
    return request<ApiMessageResponse>({
        url: AUTH_ENDPOINTS.RESET_PASSWORD,
        method: 'POST',
        data: payload,
        skipAuth: true,
        retryOnUnauthorized: false,
    });
}

