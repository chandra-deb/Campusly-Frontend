const MONTHS = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
];

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function toDate(value: string | number | Date): Date {
    return value instanceof Date ? value : new Date(value);
}

export function isSameDay(a: Date, b: Date): boolean {
    return (
        a.getFullYear() === b.getFullYear() &&
        a.getMonth() === b.getMonth() &&
        a.getDate() === b.getDate()
    );
}

export function dayKey(value: string | number | Date): string {
    const date = toDate(value);
    const month = `${date.getMonth() + 1}`.padStart(2, '0');
    const day = `${date.getDate()}`.padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
}

export function formatTime(value: string | number | Date): string {
    const date = toDate(value);
    if (Number.isNaN(date.getTime())) return '';
    let hours = date.getHours();
    const minutes = `${date.getMinutes()}`.padStart(2, '0');
    const suffix = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${hours}:${minutes} ${suffix}`;
}

export function formatShortDate(value: string | number | Date): string {
    const date = toDate(value);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

export function formatDayLabel(value: string | number | Date, now = new Date()): string {
    const date = toDate(value);
    if (Number.isNaN(date.getTime())) return '';
    if (isSameDay(date, now)) return 'Today';
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (isSameDay(date, yesterday)) return 'Yesterday';
    const weekAgo = new Date(now);
    weekAgo.setDate(weekAgo.getDate() - 6);
    if (date >= weekAgo) return WEEKDAYS[date.getDay()];
    if (date.getFullYear() === now.getFullYear()) {
        return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
    }
    return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

export function formatConversationTime(value: string | null, now = new Date()): string {
    if (!value) return '';
    const date = toDate(value);
    if (Number.isNaN(date.getTime())) return '';
    if (isSameDay(date, now)) return formatTime(date);
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (isSameDay(date, yesterday)) return 'Yesterday';
    const weekAgo = new Date(now);
    weekAgo.setDate(weekAgo.getDate() - 7);
    if (date >= weekAgo) return WEEKDAYS[date.getDay()].slice(0, 3);
    return formatShortDate(date);
}

export function formatPauseUntil(value: string | null): string {
    if (!value) return '';
    const date = toDate(value);
    if (Number.isNaN(date.getTime())) return '';
    if (isSameDay(date, new Date())) return formatTime(date);
    return `${formatShortDate(date)} at ${formatTime(date)}`;
}

export function minutesBetween(from: string, to = new Date()): number {
    const start = toDate(from).getTime();
    if (!Number.isFinite(start)) return 0;
    return Math.max(0, Math.round((to.getTime() - start) / 60_000));
}

/** Voice-note style duration for the mock recorder. */
export function formatDuration(seconds: number): string {
    const safe = Math.max(0, Math.floor(seconds));
    return `0:${`${safe}`.padStart(2, '0')}`;
}
