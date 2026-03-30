import { computed, ref } from 'vue';
import { STORAGE_KEYS } from '@/app/core/constants/storage-keys';
import { getStorageValue, removeStorageValue, setStorageValue } from '@/app/core/services/storage.service';
import { clearTokens, getTokens, hydrateTokensFromStorage, saveTokens } from '@/app/core/services/token.service';
import { clearPendingVerification, getPendingVerificationStatus } from '@/app/core/services/pending-verification.service';
import { loginRequest, meRequest, registerStudentRequest, resendVerificationRequest, verifyEmailRequest, forgotPasswordRequest, resetPasswordRequest } from '@/app/data/api/auth.api';
import type {
    AppRoleMode,
    ApiMessageResponse,
    AuthMeResponse,
    AuthTokens,
    RegisterStudentRequest,
} from '@/app/data/models/auth.models';
import { hasPresidentRole, resolvePreferredRoleMode } from '@/app/data/models/auth.models';

const tokens = ref<AuthTokens | null>(getTokens());
const user = ref<AuthMeResponse | null>(null);
const isHydratingSession = ref(false);
const roleMode = ref<AppRoleMode | null>(getStorageValue<AppRoleMode>(STORAGE_KEYS.AUTH_ROLE_MODE));
const isAuthenticated = computed(() => Boolean(tokens.value?.accessToken));
const hasPendingVerification = computed(() => getPendingVerificationStatus().hasRecord);
const isAdmin = computed(() => user.value?.user_type === 'ADMIN');
const isPresident = computed(() => hasPresidentRole(user.value));
const isStudent = computed(() => user.value?.user_type === 'STUDENT');
const effectiveRoleMode = computed<AppRoleMode | null>(() => {
    if (!user.value) {
        return roleMode.value;
    }

    if (roleMode.value === 'ADMIN' && user.value.user_type === 'ADMIN') {
        return roleMode.value;
    }

    if (roleMode.value === 'PRESIDENT' && isPresident.value) {
        return roleMode.value;
    }

    if (roleMode.value === 'STUDENT' && isStudent.value) {
        return roleMode.value;
    }

    return resolvePreferredRoleMode(user.value);
});

function persistRoleMode(nextRoleMode: AppRoleMode | null): void {
    roleMode.value = nextRoleMode;

    if (nextRoleMode) {
        setStorageValue(STORAGE_KEYS.AUTH_ROLE_MODE, nextRoleMode);
        return;
    }

    removeStorageValue(STORAGE_KEYS.AUTH_ROLE_MODE);
}

function hydrateSession(): void {
    tokens.value = hydrateTokensFromStorage();
}

function setRoleMode(nextRoleMode: AppRoleMode): void {
    persistRoleMode(nextRoleMode);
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
    if (!tokens.value?.accessToken || isHydratingSession.value) {
        return Boolean(tokens.value?.accessToken);
    }

    isHydratingSession.value = true;

    try {
        user.value = await meRequest();
        persistRoleMode(resolvePreferredRoleMode(user.value));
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
    clearTokens();
    tokens.value = null;
    user.value = null;
    persistRoleMode(null);
}

export function useAuthStore() {
    return {
        tokens,
        user,
        roleMode,
        effectiveRoleMode,
        isHydratingSession,
        isAuthenticated,
        hasPendingVerification,
        isAdmin,
        isPresident,
        isStudent,
        hydrateSession,
        hydrateSessionFromServer,
        login,
        registerStudent,
        resendVerification,
        verifyEmail,
        forgotPassword,
        resetPassword,
        setRoleMode,
        logout,
    };
}
