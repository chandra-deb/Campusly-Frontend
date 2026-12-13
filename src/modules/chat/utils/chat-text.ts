export interface TextSegment {
    text: string;
    mention: boolean;
    assistant: boolean;
}

const AVATAR_COLORS = [
    'linear-gradient(145deg, #E63946 0%, #FF8C42 100%)',
    'linear-gradient(145deg, #2563EB 0%, #38BDF8 100%)',
    'linear-gradient(145deg, #7C3AED 0%, #C084FC 100%)',
    'linear-gradient(145deg, #0F766E 0%, #2DD4BF 100%)',
    'linear-gradient(145deg, #B45309 0%, #FBBF24 100%)',
    'linear-gradient(145deg, #BE185D 0%, #F472B6 100%)',
];

export function initials(name: string): string {
    const parts = name
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2);
    if (!parts.length) return '?';
    return parts.map((part) => part[0]?.toUpperCase() ?? '').join('');
}

export function avatarColor(seed: string): string {
    let hash = 0;
    for (let index = 0; index < seed.length; index += 1) {
        hash = (hash * 31 + seed.charCodeAt(index)) % 997;
    }
    return AVATAR_COLORS[hash % AVATAR_COLORS.length] ?? AVATAR_COLORS[0];
}

/**
 * Split message text into plain and @mention spans. Mentions arrive with the
 * message (resolved from the member list), so names with spaces work without
 * guessing from the text.
 */
export function mentionSegments(text: string, mentions: string[]): TextSegment[] {
    const names = [...new Set(['assistant', ...mentions].map((name) => name.trim()).filter(Boolean))]
        .sort((a, b) => b.length - a.length);
    if (!names.length) return [{ text, mention: false, assistant: false }];

    const candidates: Array<{ index: number; length: number; name: string }> = [];
    const lower = text.toLowerCase();
    for (const name of names) {
        const token = `@${name.toLowerCase()}`;
        let index = lower.indexOf(token);
        while (index !== -1) {
            const before = index === 0 ? ' ' : lower[index - 1];
            const afterIndex = index + token.length;
            const after = afterIndex >= lower.length ? ' ' : lower[afterIndex];
            const boundaryBefore = before === undefined || /[\s(,.:;!?]/.test(before);
            const boundaryAfter = after === undefined || /[\s,.:;!?)]/.test(after);
            if (boundaryBefore && boundaryAfter) {
                candidates.push({ index, length: token.length, name });
                break;
            }
            index = lower.indexOf(token, index + 1);
        }
    }
    if (!candidates.length) return [{ text, mention: false, assistant: false }];

    candidates.sort((a, b) => a.index - b.index);
    const segments: TextSegment[] = [];
    let cursor = 0;
    for (const candidate of candidates) {
        if (candidate.index < cursor) continue;
        if (candidate.index > cursor) {
            segments.push({ text: text.slice(cursor, candidate.index), mention: false, assistant: false });
        }
        segments.push({
            text: text.slice(candidate.index, candidate.index + candidate.length),
            mention: true,
            assistant: candidate.name.toLowerCase() === 'assistant',
        });
        cursor = candidate.index + candidate.length;
    }
    if (cursor < text.length) {
        segments.push({ text: text.slice(cursor), mention: false, assistant: false });
    }
    return segments;
}

/** The word or partial mention at the end of the composer, if any. */
export function activeMentionQuery(text: string): string | null {
    const match = /(?:^|\s)@([\w-]*)$/.exec(text);
    if (!match) return null;
    return match[1] ?? '';
}

export function applyMention(text: string, name: string): string {
    const match = /(?:^|\s)@([\w-]*)$/.exec(text);
    if (!match) return `${text}@${name} `;
    const start = match.index + (match[0].startsWith('@') ? 0 : 1);
    return `${text.slice(0, start)}@${name} `;
}

export function extractMentions(text: string, names: string[]): string[] {
    const lower = text.toLowerCase();
    const found = new Set<string>();
    for (const name of names) {
        if (lower.includes(`@${name.toLowerCase()}`)) found.add(name);
    }
    if (lower.includes('@assistant')) found.add('Assistant');
    return [...found];
}
