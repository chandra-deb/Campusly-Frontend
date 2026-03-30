export function formatDateTime(value?: string | null): string {
    if (!value) {
        return 'TBD';
    }

    const parsed = Date.parse(value);
    if (Number.isNaN(parsed)) {
        return value;
    }

    return new Date(parsed).toLocaleString();
}

export function formatDate(value?: string | null): string {
    if (!value) {
        return 'TBD';
    }

    const parsed = Date.parse(value);
    if (Number.isNaN(parsed)) {
        return value;
    }

    return new Date(parsed).toLocaleDateString();
}

export function formatCount(value?: number | null, noun = 'item'): string {
    const safeValue = typeof value === 'number' && Number.isFinite(value) ? value : 0;
    return `${safeValue} ${noun}${safeValue === 1 ? '' : 's'}`;
}

export function formatPercentage(value?: number | null): string {
    const safeValue = typeof value === 'number' && Number.isFinite(value) ? value : 0;
    return `${Math.round(safeValue)}%`;
}

export function formatDurationMinutes(value?: number | null): string {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return '0 min';
    }

    if (value >= 60) {
        const hours = Math.floor(value / 60);
        const minutes = Math.round(value % 60);
        return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
    }

    return `${Math.round(value)} min`;
}
