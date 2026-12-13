import { STORAGE_KEYS } from '@/app/core/constants/storage-keys';
import { getStorageValue, removeStorageValue, setStorageValue } from '@/app/core/services/storage.service';
import type { AuthTokens } from '@/app/data/models/auth.models';

let tokenCache: AuthTokens | null = null;

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function decodeBase64ToBinary(base64: string): string {
    if (typeof atob === 'function') {
        return atob(base64);
    }

    const cleaned = base64.replace(/=+$/, '');
    let output = '';
    let buffer = 0;
    let bits = 0;

    for (let i = 0; i < cleaned.length; i += 1) {
        const value = BASE64_ALPHABET.indexOf(cleaned[i]);
        if (value === -1) {
            throw new Error('Invalid base64 character');
        }
        buffer = (buffer << 6) | value;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            output += String.fromCharCode((buffer >> bits) & 0xff);
        }
    }

    return output;
}

function decodeJwtPayload(token: string) {
    try {
        const base64Url = token.split('.')[1];
        if (!base64Url) return null;
        const normalized = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
        const binary = decodeBase64ToBinary(padded);
        const jsonPayload = decodeURIComponent(binary.split('').map(function (c) {
            return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
        }).join(''));
        return JSON.parse(jsonPayload);
    } catch (e) {
        return null;
    }
}

export function getStoredUserEmail(): string | null {
    const token = getAccessToken();
    console.log('[getStoredUserEmail] token exists:', !!token);
    if (!token) return null;

    const payload = decodeJwtPayload(token);
    console.log('[getStoredUserEmail] decoded payload:', payload);

    if (payload?.student_email) {
        console.log('[getStoredUserEmail] resolved via student_email:', payload.student_email);
        return payload.student_email;
    }
    if (payload?.email) {
        console.log('[getStoredUserEmail] resolved via email:', payload.email);
        return payload.email;
    }
    if (payload?.student_id) {
        console.log('[getStoredUserEmail] resolved via student_id:', payload.student_id);
        return `${payload.student_id}@nuist.edu.cn`;
    }
    if (payload?.sub) {
        console.log('[getStoredUserEmail] resolved via sub:', payload.sub);
        return `${payload.sub}@nuist.edu.cn`;
    }

    console.log('[getStoredUserEmail] could not resolve email from token');
    return null;
}

export function getStoredUserId(): string | null {
    const token = getAccessToken();
    if (!token) {
        return null;
    }
    const payload = decodeJwtPayload(token);
    return typeof payload?.sub === 'string' ? payload.sub : null;
}

export function hydrateTokensFromStorage(): AuthTokens | null {
    tokenCache = getStorageValue<AuthTokens>(STORAGE_KEYS.AUTH_TOKENS);
    return tokenCache;
}

export function getTokens(): AuthTokens | null {
    return tokenCache;
}

export function getAccessToken(): string | null {
    return tokenCache?.accessToken ?? null;
}

export function getRefreshToken(): string | null {
    return tokenCache?.refreshToken ?? null;
}

export function saveTokens(tokens: AuthTokens): void {
    tokenCache = tokens;
    setStorageValue(STORAGE_KEYS.AUTH_TOKENS, tokens);
}

export function clearTokens(): void {
    tokenCache = null;
    removeStorageValue(STORAGE_KEYS.AUTH_TOKENS);
}
