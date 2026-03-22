import { STORAGE_KEYS } from '@/app/core/constants/storage-keys';
import { getStorageValue, removeStorageValue, setStorageValue } from '@/app/core/services/storage.service';

const VERIFICATION_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;

export interface PendingVerificationState {
    email: string;
    issuedAt: number;
    expiresAt: number;
    resendAvailableAt: number;
}

export interface PendingVerificationStatus {
    state: PendingVerificationState | null;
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

function sanitizePendingVerificationState(value: unknown): PendingVerificationState | null {
    if (!value || typeof value !== 'object') {
        return null;
    }

    const raw = value as Partial<PendingVerificationState>;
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

export function createPendingVerification(email: string, now = Date.now()): PendingVerificationState {
    return {
        email: email.trim(),
        issuedAt: now,
        expiresAt: now + VERIFICATION_TTL_MS,
        resendAvailableAt: now + RESEND_COOLDOWN_MS,
    };
}

export function getPendingVerification(): PendingVerificationState | null {
    const stored = getStorageValue<PendingVerificationState>(STORAGE_KEYS.PENDING_VERIFICATION);
    const sanitized = sanitizePendingVerificationState(stored);

    if (!sanitized) {
        removeStorageValue(STORAGE_KEYS.PENDING_VERIFICATION);
        return null;
    }

    return sanitized;
}

export function setPendingVerification(state: PendingVerificationState): void {
    setStorageValue(STORAGE_KEYS.PENDING_VERIFICATION, state);
}

export function startPendingVerification(email: string, now = Date.now()): PendingVerificationState {
    const state = createPendingVerification(email, now);
    setPendingVerification(state);
    return state;
}

export function setPendingVerificationResendCooldown(now = Date.now()): PendingVerificationState | null {
    const current = getPendingVerification();
    if (!current) {
        return null;
    }

    const updated: PendingVerificationState = {
        ...current,
        issuedAt: now,
        expiresAt: now + VERIFICATION_TTL_MS,
        resendAvailableAt: now + RESEND_COOLDOWN_MS,
    };

    setPendingVerification(updated);
    return updated;
}

export function clearPendingVerification(): void {
    removeStorageValue(STORAGE_KEYS.PENDING_VERIFICATION);
}

export function getPendingVerificationStatus(now = Date.now()): PendingVerificationStatus {
    const state = getPendingVerification();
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