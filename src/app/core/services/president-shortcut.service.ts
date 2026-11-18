import { STORAGE_KEYS } from '@/app/core/constants/storage-keys';
import { getStorageValue, removeStorageValue, setStorageValue } from './storage.service';

interface PresidentShortcutRecord {
    expiresAt: number;
}

/**
 * The shortcut is only a UI hint: it decides whether the Manage tab is shown.
 * Authorization is enforced by the backend, which rejects non-presidents with
 * a 403. That rejection is handled by `bounceOutOfPresidentArea`, which removes
 * this shortcut so the tab disappears for good.
 */
export function rememberPresidentShortcut(): void {
    const expiry = new Date();
    const originalDay = expiry.getDate();
    expiry.setDate(1);
    expiry.setMonth(expiry.getMonth() + 6);
    const lastDayOfExpiryMonth = new Date(expiry.getFullYear(), expiry.getMonth() + 1, 0).getDate();
    expiry.setDate(Math.min(originalDay, lastDayOfExpiryMonth));

    setStorageValue(STORAGE_KEYS.PRESIDENT_MANAGEMENT_SHORTCUT, {
        expiresAt: expiry.getTime(),
    } satisfies PresidentShortcutRecord);
}

export function removePresidentShortcut(): void {
    removeStorageValue(STORAGE_KEYS.PRESIDENT_MANAGEMENT_SHORTCUT);
}

export function hasPresidentShortcut(): boolean {
    const record = getStorageValue<PresidentShortcutRecord>(STORAGE_KEYS.PRESIDENT_MANAGEMENT_SHORTCUT);
    if (!record || !Number.isFinite(record.expiresAt)) {
        removePresidentShortcut();
        return false;
    }

    if (record.expiresAt <= Date.now()) {
        removePresidentShortcut();
        return false;
    }

    return true;
}
