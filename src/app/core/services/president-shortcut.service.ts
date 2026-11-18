import type { AuthMeResponse } from '@/app/data/models/auth.models';
import { getActivePresidentRole } from '@/app/data/models/president.models';
import { STORAGE_KEYS } from '@/app/core/constants/storage-keys';
import { getStorageValue, removeStorageValue, setStorageValue } from './storage.service';

interface PresidentShortcutRecord {
    userIdentity: string;
    expiresAt: number;
}

function getUserIdentity(user: AuthMeResponse): string | null {
    if (user.id != null && String(user.id).trim()) return `id:${String(user.id).trim()}`;
    if (user.email?.trim()) return `email:${user.email.trim().toLowerCase()}`;
    const studentId = user.student_id ?? user.student_profile?.student_id;
    if (studentId?.trim()) return `student:${studentId.trim().toLowerCase()}`;
    return null;
}

export function rememberPresidentShortcut(user: AuthMeResponse): void {
    const userIdentity = getUserIdentity(user);
    if (!userIdentity) return;

    const expiry = new Date();
    const originalDay = expiry.getDate();
    expiry.setDate(1);
    expiry.setMonth(expiry.getMonth() + 6);
    const lastDayOfExpiryMonth = new Date(expiry.getFullYear(), expiry.getMonth() + 1, 0).getDate();
    expiry.setDate(Math.min(originalDay, lastDayOfExpiryMonth));

    const record: PresidentShortcutRecord = {
        userIdentity,
        expiresAt: expiry.getTime(),
    };
    setStorageValue(STORAGE_KEYS.PRESIDENT_MANAGEMENT_SHORTCUT, record);
}

export function hasPresidentShortcut(user: AuthMeResponse): boolean {
    // Re-confirm the actual role rather than trusting a persisted shortcut alone.
    if (!getActivePresidentRole(user.organization_roles)) return false;

    const userIdentity = getUserIdentity(user);
    if (!userIdentity) return false;

    const record = getStorageValue<PresidentShortcutRecord>(STORAGE_KEYS.PRESIDENT_MANAGEMENT_SHORTCUT);
    if (!record || typeof record.userIdentity !== 'string' || !Number.isFinite(record.expiresAt)) {
        removeStorageValue(STORAGE_KEYS.PRESIDENT_MANAGEMENT_SHORTCUT);
        return false;
    }

    if (record.expiresAt <= Date.now()) {
        removeStorageValue(STORAGE_KEYS.PRESIDENT_MANAGEMENT_SHORTCUT);
        return false;
    }

    return record.userIdentity === userIdentity;
}
