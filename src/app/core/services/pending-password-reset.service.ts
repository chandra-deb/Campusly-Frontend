import { STORAGE_KEYS } from '@/app/core/constants/storage-keys';
import { getStorageValue, removeStorageValue, setStorageValue } from '@/app/core/services/storage.service';

const PASSWORD_RESET_TTL_MS = 10 * 60 * 1000; // 10 minutes
const RESEND_COOLDOWN_MS = 60 * 1000; // 1 minute

export interface PendingPasswordResetState {
    email: string;
    issuedAt: number;
    expiresAt: number;
    resendAvailableAt: number;
}

export interface PendingPasswordResetStatus {
    state: PendingPasswordResetState | null;
    hasRecord: boolean;
    isActive: boolean;
    isExpired: boolean;
    remainingMs: number;
    remainingSeconds: number;
    resendRemainingMs: number;
    resendRemainingSeconds: number;
}

function isValidEmail(value: unknown): value is string {
    if (typeof value !== 'string') {
        return false;
    }

    const email = value.trim();
    return email.length > 3 && email.includes('@') && email.includes('.');
}

function asValidTimestamp(value: unknown): number | null {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        return null;
    }

    return Math.floor(value);
}

function sanitizePendingPasswordResetState(value: unknown): PendingPasswordResetState | null {
    if (!value || typeof value !== 'object') {
        return null;
    }

    const raw = value as Partial<PendingPasswordResetState>;
    if (!isValidEmail(raw.email)) {
        return null;
    }

    const issuedAt = asValidTimestamp(raw.issuedAt);
    const expiresAt = asValidTimestamp(raw.expiresAt);
    const resendAvailableAt = asValidTimestamp(raw.resendAvailableAt);

    if (issuedAt === null || expiresAt === null || resendAvailableAt === null) {
        return null;
    }

    if (expiresAt < issuedAt) {
        return null;
    }

    return {
        email: raw.email.trim(),
        issuedAt,
        expiresAt,
        resendAvailableAt,
    };
}

function toSeconds(ms: number): number {
    if (ms <= 0) {
        return 0;
    }

    return Math.ceil(ms / 1000);
}

export function createPendingPasswordReset(email: string, now = Date.now()): PendingPasswordResetState {
    return {
        email: email.trim(),
        issuedAt: now,
        expiresAt: now + PASSWORD_RESET_TTL_MS,
        resendAvailableAt: now + RESEND_COOLDOWN_MS,
    };
}

export function getPendingPasswordReset(): PendingPasswordResetState | null {
    const stored = getStorageValue<PendingPasswordResetState>(STORAGE_KEYS.PENDING_PASSWORD_RESET);
    const sanitized = sanitizePendingPasswordResetState(stored);

    if (!sanitized) {
        removeStorageValue(STORAGE_KEYS.PENDING_PASSWORD_RESET);
        return null;
    }

    return sanitized;
}

export function setPendingPasswordReset(state: PendingPasswordResetState): void {
    setStorageValue(STORAGE_KEYS.PENDING_PASSWORD_RESET, state);
}

export function startPendingPasswordReset(email: string, now = Date.now()): PendingPasswordResetState {
    const state = createPendingPasswordReset(email, now);
    setPendingPasswordReset(state);
    return state;
}

export function setPendingPasswordResetResendCooldown(now = Date.now()): PendingPasswordResetState | null {
    const current = getPendingPasswordReset();
    if (!current) {
        return null;
    }

    const updated: PendingPasswordResetState = {
        ...current,
        issuedAt: now,
        expiresAt: now + PASSWORD_RESET_TTL_MS,
        resendAvailableAt: now + RESEND_COOLDOWN_MS,
    };

    setPendingPasswordReset(updated);
    return updated;
}

export function clearPendingPasswordReset(): void {
    removeStorageValue(STORAGE_KEYS.PENDING_PASSWORD_RESET);
}

export function getPendingPasswordResetStatus(now = Date.now()): PendingPasswordResetStatus {
    const state = getPendingPasswordReset();
    if (!state) {
        return {
            state: null,
            hasRecord: false,
            isActive: false,
            isExpired: false,
            remainingMs: 0,
            remainingSeconds: 0,
            resendRemainingMs: 0,
            resendRemainingSeconds: 0,
        };
    }

    const remainingMs = Math.max(state.expiresAt - now, 0);
    const resendRemainingMs = Math.max(state.resendAvailableAt - now, 0);

    return {
        state,
        hasRecord: true,
        isActive: remainingMs > 0,
        isExpired: remainingMs === 0,
        remainingMs,
        remainingSeconds: toSeconds(remainingMs),
        resendRemainingMs,
        resendRemainingSeconds: toSeconds(resendRemainingMs),
    };
}
