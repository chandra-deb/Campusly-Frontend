import { STORAGE_KEYS } from '@/app/core/constants/storage-keys';
import { getStorageValue, removeStorageValue, setStorageValue } from './storage.service';

interface PresidentShortcutRecord {
    expiresAt: number;
}

export function rememberPresidentShortcut(): void {
    const expiry = new Date();
    const originalDay = expiry.getDate();
    expiry.setDate(1);
    expiry.setMonth(expiry.getMonth() + 6);
    const lastDayOfExpiryMonth = new Date(expiry.getFullYear(), expiry.getMonth() + 1, 0).getDate();
    expiry.setDate(Math.min(originalDay, lastDayOfExpiryMonth));

    const record: PresidentShortcutRecord = {
        expiresAt: expiry.getTime(),
    };
    setStorageValue(STORAGE_KEYS.PRESIDENT_MANAGEMENT_SHORTCUT, record);
}

export function hasPresidentShortcut(): boolean {
    const record = getStorageValue<PresidentShortcutRecord>(STORAGE_KEYS.PRESIDENT_MANAGEMENT_SHORTCUT);
    if (!record || !Number.isFinite(record.expiresAt)) {
        removeStorageValue(STORAGE_KEYS.PRESIDENT_MANAGEMENT_SHORTCUT);
        return false;
    }

    if (record.expiresAt <= Date.now()) {
        removeStorageValue(STORAGE_KEYS.PRESIDENT_MANAGEMENT_SHORTCUT);
        return false;
    }

    return true;
}
