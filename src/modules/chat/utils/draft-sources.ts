import type { DraftReplySource } from '../models/chat.types';

export interface DraftSourceChip {
    kind: 'activity' | 'knowledge' | 'source';
    kindLabel: string;
    label: string;
    detail: string;
    activityId: number | null;
    groupId: string | null;
}

function cleanLabel(raw: string): string {
    return raw
        .trim()
        .replace(/^(?:from|based on)\s+/i, '')
        .trim();
}

function dedupeSegments(label: string): string {
    const parts = label
        .split(' · ')
        .map((part) => part.trim())
        .filter(Boolean);
    const seen = new Set<string>();
    const result: string[] = [];
    for (const part of parts) {
        const key = part.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        result.push(part);
    }
    return result.join(' · ');
}

/**
 * Turn the structured draft sources (or the legacy source label) into compact,
 * de-duplicated chips and sheet-ready detail copy.
 *
 * Backend labels can include a leading "From " and repeat the activity/group
 * title at the end of knowledge labels; strip those so the composer stays short.
 */
export function normalizeDraftSources(
    sources: DraftReplySource[] | undefined | null,
    fallbackLabel = '',
): DraftSourceChip[] {
    const cleaned = (sources ?? [])
        .filter(
            (source) =>
                source !== null &&
                source !== undefined &&
                typeof source.label === 'string' &&
                source.label.trim().length > 0,
        )
        .map((source) => ({
            kind: source.kind === 'knowledge' ? ('knowledge' as const) : ('activity' as const),
            label: cleanLabel(source.label),
            activityId: source.activityId ?? null,
            groupId: source.groupId ?? null,
        }))
        .filter((source) => source.label.length > 0);

    const activityTitles = new Set(
        cleaned
            .filter((source) => source.kind === 'activity')
            .map((source) => source.label.toLowerCase()),
    );

    const chips: DraftSourceChip[] = [];
    const seen = new Set<string>();
    for (const source of cleaned) {
        let label = source.label;
        if (source.kind === 'knowledge') {
            const parts = source.label
                .split(' · ')
                .map((part) => part.trim())
                .filter(Boolean);
            while (parts.length > 1 && activityTitles.has(parts[parts.length - 1].toLowerCase())) {
                parts.pop();
            }
            label = parts.join(' · ') || source.label;
        }
        const key = `${source.kind}:${label.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        chips.push({
            kind: source.kind,
            kindLabel: source.kind === 'activity' ? 'Activity' : 'Knowledge',
            label,
            detail: source.label,
            activityId: source.activityId,
            groupId: source.groupId,
        });
    }
    if (chips.length > 0) return chips;

    const fallback = dedupeSegments(cleanLabel(fallbackLabel));
    if (!fallback) return [];
    return [
        {
            kind: 'source',
            kindLabel: 'Source',
            label: fallback,
            detail: fallback,
            activityId: null,
            groupId: null,
        },
    ];
}
