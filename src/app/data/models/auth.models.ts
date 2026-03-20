export interface AuthTokens {
    accessToken: string;
    refreshToken: string;
    tokenType: string;
}

export interface LoginResponse {
    access_token: string;
    refresh_token: string;
    token_type?: string;
}

export interface RefreshTokenResponse {
    access_token: string;
}

export interface RefreshTokenRequest {
    refresh_token: string;
}

export interface AuthMeResponse {
    id?: number;
    email?: string;
    name?: string;
    role?: string;
    student_id?: string;
    department?: string;
    [key: string]: unknown;
}
