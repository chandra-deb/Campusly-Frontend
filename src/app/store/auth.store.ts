import { computed, ref } from 'vue';
import { resetWritingState } from '@/modules/writing/utils/memory';
import { clearTokens, getTokens, hydrateTokensFromStorage, saveTokens } from '@/app/core/services/token.service';
import { clearPendingVerification, getPendingVerificationStatus } from '@/app/core/services/pending-verification.service';
import { loginRequest, meRequest, registerStudentRequest, resendVerificationRequest, verifyEmailRequest, forgotPasswordRequest, resetPasswordRequest } from '@/app/data/api/auth.api';
import type {
    ApiMessageResponse,
    AuthMeResponse,
    AuthTokens,
    RegisterStudentRequest,
} from '@/app/data/models/auth.models';

const tokens = ref<AuthTokens | null>(getTokens());
const user = ref<AuthMeResponse | null>(null);
const isHydratingSession = ref(false);
const isAuthenticated = computed(() => Boolean(tokens.value?.accessToken));
const hasPendingVerification = computed(() => getPendingVerificationStatus().hasRecord);
let sessionHydration: Promise<boolean> | null = null;
let sessionGeneration = 0;

function hydrateSession(): void {
    tokens.value = hydrateTokensFromStorage();
}

async function login(email: string, password: string): Promise<void> {
    resetWritingState();
    const response = await loginRequest({ email, password });
    const session: AuthTokens = {
        accessToken: response.access_token,
        refreshToken: response.refresh_token,
        tokenType: response.token_type ?? 'bearer',
    };

    sessionGeneration += 1;
    sessionHydration = null;
    isHydratingSession.value = false;
    saveTokens(session);
    clearPendingVerification();
    tokens.value = session;
    user.value = null;
}

async function registerStudent(payload: RegisterStudentRequest): Promise<ApiMessageResponse> {
    return registerStudentRequest(payload);
}

async function resendVerification(email: string): Promise<ApiMessageResponse> {
    return resendVerificationRequest({ email });
}

async function verifyEmail(email: string, code: string): Promise<ApiMessageResponse> {
    return verifyEmailRequest({ email, code });
}

async function forgotPassword(email: string): Promise<ApiMessageResponse> {
    return forgotPasswordRequest({ email });
}

async function resetPassword(email: string, code: string, password: string): Promise<ApiMessageResponse> {
    return resetPasswordRequest({ email, code, new_password: password });
}



async function hydrateSessionFromServer(): Promise<boolean> {
    if (!tokens.value?.accessToken) {
        return false;
    }
    // Deep-link page guards must await the same server role hydration as bootstrap.
    if (sessionHydration) return sessionHydration;
    const generation = sessionGeneration;
    isHydratingSession.value = true;
    const pending = (async () => {
        try {
            const response = await meRequest();
            if (generation !== sessionGeneration) return false;
            user.value = response;
            return true;
        } catch {
            if (generation === sessionGeneration) logout();
            return false;
        } finally {
            if (generation === sessionGeneration) {
                isHydratingSession.value = false;
                sessionHydration = null;
            }
        }
    })();
    sessionHydration = pending;
    return pending;
}

function logout(): void {
    resetWritingState();
    sessionGeneration += 1;
    sessionHydration = null;
    isHydratingSession.value = false;
    clearPendingVerification();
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
        hasPendingVerification,
        hydrateSession,
        hydrateSessionFromServer,
        login,
        registerStudent,
        resendVerification,
        verifyEmail,
        forgotPassword,
        resetPassword,
        logout,
    };
}
