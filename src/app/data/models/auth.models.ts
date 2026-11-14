import type { AcademicLevel } from './activity.models';

export interface AuthTokens {
    accessToken: string;
    refreshToken: string;
    tokenType: string;
}

export interface ApiMessageResponse {
    message: string;
}

export interface LoginResponse {
    access_token: string;
    refresh_token: string;
    token_type?: string;
}

export interface RefreshTokenResponse {
    access_token: string;
    refresh_token: string;
}

export interface RefreshTokenRequest {
    refresh_token: string;
}

export interface AuthMeResponse {
    /** Server-backed account type, not an organization role. */
    user_type?: 'STUDENT' | 'ADMIN';
    id?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
    role?: string;
    student_id?: string;
    department?: string;
    academic_level?: AcademicLevel | null;
    student_profile?: {
        student_id?: string;
        department?: string;
        year?: number;
        academic_level?: AcademicLevel | null;
        /** Stored as "+" + 13 digits, or null when no number is on file. */
        phone?: string | null;
    };
    [key: string]: unknown;
}

/**
 * PATCH /auth/me body. Every field is optional: omitted fields are left alone.
 * `phone: null` clears the stored number, so it must be set deliberately.
 */
export interface UpdateProfileRequest {
    name?: string;
    phone?: string | null;
}

export interface RegisterStudentRequest {
    email: string;
    password: string;
    name: string;
    student_id: string;
    department: string;
    year: number;
    /** Optional. Registration does not enforce the 14-character rule. */
    phone?: string | null;
}

export interface VerifyEmailRequest {
    email: string;
    code: string;
}

export interface ResendVerificationRequest {
    email: string;
}

export interface ForgotPasswordRequest {
    email: string;
}

export interface ResetPasswordRequest {
    email: string;
    code: string;
    new_password: string;
}
