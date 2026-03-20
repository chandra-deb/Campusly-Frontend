import { STORAGE_KEYS } from '@/app/core/constants/storage-keys';
import { getStorageValue, removeStorageValue, setStorageValue } from '@/app/core/services/storage.service';
import type { AuthTokens } from '@/app/data/models/auth.models';

let tokenCache: AuthTokens | null = null;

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

export function saveAccessToken(accessToken: string): void {
    if (!tokenCache) {
        return;
    }

    tokenCache = {
        ...tokenCache,
        accessToken,
    };
    setStorageValue(STORAGE_KEYS.AUTH_TOKENS, tokenCache);
}

export function clearTokens(): void {
    tokenCache = null;
    removeStorageValue(STORAGE_KEYS.AUTH_TOKENS);
}
