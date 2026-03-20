export function getStorageValue<T>(key: string): T | null {
    const value = uni.getStorageSync(key);
    return value ? (value as T) : null;
}

export function setStorageValue<T>(key: string, value: T): void {
    uni.setStorageSync(key, value);
}

export function removeStorageValue(key: string): void {
    uni.removeStorageSync(key);
}
