type UnknownRecord = Record<string, unknown>;

export function asRecord(value: unknown): UnknownRecord {
    if (typeof value === 'object' && value !== null) {
        return value as UnknownRecord;
    }

    return {};
}

export function asArray(value: unknown): unknown[] {
    return Array.isArray(value) ? value : [];
}

export function readString(value: unknown, fallback = ''): string {
    return typeof value === 'string' ? value : fallback;
}

export function readNullableString(value: unknown): string | null {
    return typeof value === 'string' ? value : null;
}

export function readNumber(value: unknown, fallback = 0): number {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
    }

    if (typeof value === 'string') {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) {
            return parsed;
        }
    }

    return fallback;
}

export function readNullableNumber(value: unknown): number | null {
    if (value === null || value === undefined) {
        return null;
    }

    return readNumber(value);
}

export function readBoolean(value: unknown, fallback = false): boolean {
    return typeof value === 'boolean' ? value : fallback;
}

export function readStringArray(value: unknown): string[] {
    return asArray(value).filter((item): item is string => typeof item === 'string');
}

export function readNumberArray(value: unknown): number[] {
    return asArray(value)
        .map((item) => readNumber(item, Number.NaN))
        .filter((item) => Number.isFinite(item));
}

export function readEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
    if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) {
        return value as T;
    }

    return fallback;
}

export function unwrapApiPayload<T>(raw: unknown): T {
    if (Array.isArray(raw)) {
        return raw as T;
    }

    const source = asRecord(raw);

    if ('data' in source) {
        return source.data as T;
    }

    if ('result' in source) {
        return source.result as T;
    }

    if ('results' in source) {
        return source.results as T;
    }

    if ('item' in source) {
        return source.item as T;
    }

    return raw as T;
}
