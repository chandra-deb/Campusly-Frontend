import { computed, ref } from 'vue';
import { rememberWebpushrUser } from '@/app/core/services/webpushr.service';
import {
    clearTokens,
    getStoredUserId,
    getTokens,
    hydrateTokensFromStorage,
    saveTokens,
} from '@/app/core/services/token.service';
import { notifyAuthSessionChange } from '@/app/core/services/session-lifecycle.service';
import { clearPendingVerification, getPendingVerificationStatus } from '@/app/core/services/pending-verification.service';
import { removePresidentShortcut } from '@/app/core/services/president-shortcut.service';
import { isSessionInvalidError } from '@/app/core/utils/session-errors';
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
const sessionHydrationError = ref<'network' | null>(null);
const isAuthenticated = computed(() => Boolean(tokens.value?.accessToken));
const hasPendingVerification = computed(() => getPendingVerificationStatus().hasRecord);
let hydrationGeneration = 0;
let inFlightHydration: Promise<boolean> | null = null;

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

    const prevUserId = user.value?.id ?? getStoredUserId();
    saveTokens(session);
    const nextUserId = getStoredUserId();
    clearPendingVerification();
    removePresidentShortcut();
    hydrationGeneration += 1;
    inFlightHydration = null;
    isHydratingSession.value = false;
    tokens.value = session;
    user.value = null;
    sessionHydrationError.value = null;
    rememberWebpushrUser(null);
    notifyAuthSessionChange({
        type: 'login',
        prevUserId,
        nextUserId,
    });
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

    if (inFlightHydration) {
        return inFlightHydration;
    }

    const generation = hydrationGeneration;
    isHydratingSession.value = true;
    sessionHydrationError.value = null;

    const run = (async (): Promise<boolean> => {
        try {
            const profile = await meRequest();
            if (generation !== hydrationGeneration) {
                return false;
            }
            user.value = profile;
            sessionHydrationError.value = null;
            return true;
        } catch (error) {
            if (generation !== hydrationGeneration) {
                return false;
            }
            if (isSessionInvalidError(error)) {
                logout();
            } else {
                // Transport/server failures are transient: keep the stored session
                // and let the UI offer a retry instead of destroying credentials.
                sessionHydrationError.value = 'network';
            }
            return false;
        } finally {
            if (generation === hydrationGeneration) {
                isHydratingSession.value = false;
                inFlightHydration = null;
            }
        }
    })();

    inFlightHydration = run;
    return run;
}

function retrySessionHydration(): Promise<boolean> {
    return hydrateSessionFromServer();
}

function logout(): void {
    const prevUserId = user.value?.id ?? getStoredUserId();
    hydrationGeneration += 1;
    inFlightHydration = null;
    isHydratingSession.value = false;
    clearPendingVerification();
    removePresidentShortcut();
    clearTokens();
    tokens.value = null;
    user.value = null;
    sessionHydrationError.value = null;
    rememberWebpushrUser(null);
    notifyAuthSessionChange({
        type: 'logout',
        prevUserId,
        nextUserId: null,
    });
}

export function useAuthStore() {
    return {
        tokens,
        user,
        isHydratingSession,
        isAuthenticated,
        hasPendingVerification,
        sessionHydrationError,
        hydrateSession,
        hydrateSessionFromServer,
        retrySessionHydration,
        login,
        registerStudent,
        resendVerification,
        verifyEmail,
        forgotPassword,
        resetPassword,
        logout,
    };
}
