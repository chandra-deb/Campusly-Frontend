import type { ActivitySummary } from '../../../app/data/models/activity.models';

export type ActivityBucket = 'upcoming' | 'ongoing' | 'past' | 'tba';
const time = (value: string | null | undefined) => value ? Date.parse(value) : NaN;
export function classifyActivity(activity: ActivitySummary, now: number): ActivityBucket | null {
    if (activity.status === 'DRAFT' || activity.status === 'CANCELLED') return null;
    if (activity.status === 'COMPLETED' || activity.status === 'ARCHIVED') return 'past';
    if (activity.status !== 'PUBLISHED' && activity.status !== 'ACTIVE') return null;
    const start = time(activity.start_date), end = activity.end_date == null ? start : time(activity.end_date);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 'tba';
    if (end <= now) return 'past';
    return start <= now ? 'ongoing' : 'upcoming';
}
export function sortActivities(items: ActivitySummary[], bucket: ActivityBucket): ActivitySummary[] {
    return [...items].sort((a, b) => {
        if (bucket === 'tba') return a.id - b.id;
        const at = bucket === 'past' ? time(a.end_date) || time(a.start_date) : time(a.start_date);
        const bt = bucket === 'past' ? time(b.end_date) || time(b.start_date) : time(b.start_date);
        if (!Number.isFinite(at) || !Number.isFinite(bt)) return Number.isFinite(at) ? -1 : Number.isFinite(bt) ? 1 : a.id - b.id;
        return (bucket === 'past' ? bt - at : at - bt) || a.id - b.id;
    });
}
export function activeActivityPreview(items: ActivitySummary[], now: number): ActivitySummary[] {
    return sortActivities(items.filter(item => {
        const bucket = classifyActivity(item, now);
        return bucket === 'upcoming' || bucket === 'ongoing';
    }), 'upcoming').slice(0, 6);
}
export function nextActivityBoundary(items: ActivitySummary[], now: number): number | null {
    let next = Infinity;
    for (const item of items) {
        const bucket = classifyActivity(item, now);
        if (bucket !== 'upcoming' && bucket !== 'ongoing') continue;
        for (const value of [item.start_date, item.end_date]) {
            const at = time(value);
            if (at > now) next = Math.min(next, at);
        }
    }
    return Number.isFinite(next) ? next : null;
}
export function formatEventDate(value: string | null | undefined): string {
    const at = time(value);
    return Number.isFinite(at) ? new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Dates TBA';
}
export function registrationLabel(activity: ActivitySummary, now: number): string {
    const open = time(activity.registration_open), close = time(activity.registration_close);
    if (Number.isFinite(close) && close <= now) return 'Registration closed';
    if (Number.isFinite(open) && open > now) return 'Registration not started';
    if (activity.max_participants && activity.current_participants >= activity.max_participants) return 'Capacity reached';
    // Summary data cannot establish approval, priority, or personal eligibility.
    return 'View registration details';
}
