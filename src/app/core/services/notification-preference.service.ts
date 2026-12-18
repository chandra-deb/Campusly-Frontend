import { STORAGE_KEYS } from '@/app/core/constants/storage-keys';
import { getStorageValue, removeStorageValue, setStorageValue } from '@/app/core/services/storage.service';

export type NotificationPreference = 'granted' | 'declined';

function sanitizePreference(value: unknown): NotificationPreference | null {
  return value === 'granted' || value === 'declined' ? value : null;
}

export function getNotificationPreference(): NotificationPreference | null {
  const stored = getStorageValue<unknown>(STORAGE_KEYS.NOTIFICATION_PREFERENCE);
  const preference = sanitizePreference(stored);
  if (stored !== null && stored !== undefined && preference === null) {
    removeStorageValue(STORAGE_KEYS.NOTIFICATION_PREFERENCE);
  }
  return preference;
}

export function setNotificationPreference(preference: NotificationPreference): void {
  setStorageValue(STORAGE_KEYS.NOTIFICATION_PREFERENCE, preference);
}
