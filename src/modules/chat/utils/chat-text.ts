export interface TextSegment {
    text: string;
    mention: boolean;
    assistant: boolean;
}

export interface AvatarTone {
    background: string;
    foreground: string;
}

/** Five youthful Campusly tonal washes matching home.vue and DESIGN.md. */
export const AVATAR_TONES: AvatarTone[] = [
    { background: '#FFE8E1', foreground: '#B3402B' }, // Peach
    { background: '#E3F2FD', foreground: '#1565C0' }, // Sky
    { background: '#FFF3D6', foreground: '#8A5A00' }, // Marigold
    { background: '#E6F5EF', foreground: '#1E6B52' }, // Mint
    { background: '#EFECE8', foreground: '#57534E' }, // Stone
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

export function avatarTone(seed: string): AvatarTone {
    let hash = 0;
    for (let index = 0; index < seed.length; index += 1) {
        hash = (hash * 31 + seed.charCodeAt(index)) % 997;
    }
    return AVATAR_TONES[hash % AVATAR_TONES.length] ?? AVATAR_TONES[0];
}

/** Retained for callers that only need the deterministic avatar swatch colour. */
export function avatarColor(seed: string): string {
    return avatarTone(seed).background;
}

/**
 * Split message text into plain and @mention spans. Mentions arrive with the
 * message (resolved from the member list), so names with spaces work without
 * guessing from the text.
 */
export function mentionSegments(text: string, mentions: string[]): TextSegment[] {
    const names = [...new Set(['assistant', 'maya', ...mentions].map((name) => name.trim()).filter(Boolean))]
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
            assistant:
                candidate.name.toLowerCase() === 'assistant' ||
                candidate.name.toLowerCase() === 'maya',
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
    if (lower.includes('@maya')) found.add('Maya');
    return [...found];
}
