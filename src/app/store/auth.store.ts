import { computed, ref } from 'vue';
import { clearTokens, getTokens, hydrateTokensFromStorage, saveTokens } from '@/app/core/services/token.service';
import { loginRequest, meRequest } from '@/app/data/api/auth.api';
import type { AuthMeResponse, AuthTokens } from '@/app/data/models/auth.models';

const tokens = ref<AuthTokens | null>(getTokens());
const user = ref<AuthMeResponse | null>(null);
const isHydratingSession = ref(false);
const isAuthenticated = computed(() => Boolean(tokens.value?.accessToken));

function hydrateSession(): void {
    tokens.value = hydrateTokensFromStorage();
}

async function login(email: string, password: string): Promise<void> {
    const response = await loginRequest({ email, password });
    const session: AuthTokens = {
        accessToken: response.access_token,
        refreshToken: response.refresh_token,
        tokenType: response.token_type ?? 'bearer',
    };

    saveTokens(session);
    tokens.value = session;
    user.value = null;
}

async function hydrateSessionFromServer(): Promise<boolean> {
    if (!tokens.value?.accessToken || isHydratingSession.value) {
        return Boolean(tokens.value?.accessToken);
    }

    isHydratingSession.value = true;

    try {
        user.value = await meRequest();
        return true;
    } catch {
        logout();
        return false;
    } finally {
        isHydratingSession.value = false;
    }
}

function logout(): void {
    clearTokens();
    tokens.value = null;
    user.value = null;
}

export function useAuthStore() {
    return {
        tokens,
        user,
        isHydratingSession,
        isAuthenticated,
        hydrateSession,
        hydrateSessionFromServer,
        login,
        logout,
    };
}
