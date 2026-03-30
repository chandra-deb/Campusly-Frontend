import {
    asArray,
    asRecord,
    readBoolean,
    readEnum,
    readNumber,
    readNullableString,
    readString,
    unwrapApiPayload,
} from '@/app/data/models/model.utils';

export type UserType = 'ADMIN' | 'STUDENT';
export type OrgRole = 'PRESIDENT' | 'VICE_PRESIDENT' | 'MEMBER';
export type AppRoleMode = 'ADMIN' | 'PRESIDENT' | 'STUDENT';

const USER_TYPES = ['ADMIN', 'STUDENT'] as const;
const ORG_ROLES = ['PRESIDENT', 'VICE_PRESIDENT', 'MEMBER'] as const;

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
    refresh_token?: string;
    token_type?: string;
}

export interface RefreshTokenRequest {
    refresh_token: string;
}

export interface MeStudentProfile {
    student_id: string;
    department: string;
    year: number;
    phone?: string | null;
}

export interface MeOrganizationRole {
    org_id: number;
    org_name: string;
    role: OrgRole;
    is_active: boolean;
}

export interface AuthMeResponse {
    id: string;
    email: string;
    name: string;
    user_type: UserType;
    is_active: boolean;
    created_at: string;
    last_login: string | null;
    student_profile: MeStudentProfile | null;
    organization_roles: MeOrganizationRole[];
}

export interface RegisterStudentRequest {
    email: string;
    password: string;
    name: string;
    student_id: string;
    department: string;
    year: number;
    phone?: string | null;
}

export interface RegisterAdminRequest {
    email: string;
    password: string;
    name: string;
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

export function hasPresidentRole(user: AuthMeResponse | null | undefined): boolean {
    if (!user || user.user_type !== 'STUDENT') {
        return false;
    }

    return user.organization_roles.some((role) => role.role === 'PRESIDENT' && role.is_active);
}

export function resolvePreferredRoleMode(user: AuthMeResponse | null | undefined): AppRoleMode | null {
    if (!user) {
        return null;
    }

    if (user.user_type === 'ADMIN') {
        return 'ADMIN';
    }

    return hasPresidentRole(user) ? 'PRESIDENT' : 'STUDENT';
}

export function mapApiMessageResponse(raw: unknown): ApiMessageResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    return {
        message: readString(source.message, 'Success'),
    };
}

function mapStudentProfile(raw: unknown): MeStudentProfile | null {
    if (!raw || typeof raw !== 'object') {
        return null;
    }

    const source = asRecord(raw);
    return {
        student_id: readString(source.student_id),
        department: readString(source.department),
        year: readNumber(source.year),
        phone: readNullableString(source.phone),
    };
}

function mapOrganizationRole(raw: unknown): MeOrganizationRole {
    const source = asRecord(raw);
    return {
        org_id: readNumber(source.org_id),
        org_name: readString(source.org_name, 'Organization'),
        role: readEnum(source.role, ORG_ROLES, 'MEMBER'),
        is_active: readBoolean(source.is_active, true),
    };
}

export function mapAuthMeResponse(raw: unknown): AuthMeResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));

    return {
        id: readString(source.id),
        email: readString(source.email),
        name: readString(source.name, 'Unknown User'),
        user_type: readEnum(source.user_type, USER_TYPES, 'STUDENT'),
        is_active: readBoolean(source.is_active, false),
        created_at: readString(source.created_at),
        last_login: readNullableString(source.last_login),
        student_profile: mapStudentProfile(source.student_profile),
        organization_roles: asArray(source.organization_roles).map(mapOrganizationRole),
    };
}

