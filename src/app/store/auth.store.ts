import { computed, ref } from 'vue';
import { rememberWebpushrUser } from '@/app/core/services/webpushr.service';
import { unbindTpnsUser } from '@/app/core/services/tpns.service';
import { clearTokens, getTokens, hydrateTokensFromStorage, saveTokens } from '@/app/core/services/token.service';
import { clearPendingVerification, getPendingVerificationStatus } from '@/app/core/services/pending-verification.service';
import { removePresidentShortcut } from '@/app/core/services/president-shortcut.service';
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
    clearPendingVerification();
    removePresidentShortcut();
    tokens.value = session;
    user.value = null;
    rememberWebpushrUser(null);
    unbindTpnsUser();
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
    clearPendingVerification();
    removePresidentShortcut();
    clearTokens();
    tokens.value = null;
    user.value = null;
    rememberWebpushrUser(null);
    unbindTpnsUser();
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
