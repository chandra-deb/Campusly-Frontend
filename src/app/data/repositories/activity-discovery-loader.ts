import type { ActivityListParams, ActivitySummary } from '../models/activity.models';

/** Exhaustion uses an empty page: servers may cap below the requested limit. */
export async function loadDiscoveryActivities(fetchPage: (params: ActivityListParams) => Promise<ActivitySummary[]>): Promise<ActivitySummary[]> {
    const items = new Map<number, ActivitySummary>();
    for (const status of ['PUBLISHED', 'COMPLETED'] as const) {
        let skip = 0;
        const seen = new Set<number>();
        while (true) {
            const page = await fetchPage({ status, skip, limit: 100 });
            if (!Array.isArray(page)) throw new Error('Invalid activity discovery response.');
            if (!page.length) break;
            if (!page.some(item => !seen.has(item.id))) throw new Error('Activity pagination could not be verified. Please retry.');
            for (const item of page) { seen.add(item.id); items.set(item.id, item); }
            skip += page.length;
        }
    }
    return [...items.values()];
}
