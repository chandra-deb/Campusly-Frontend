export interface NormalizedText { stored_text: string; counted_text: string; char_count: number }
export type WritingTextField = 'title' | 'body' | 'comment' | 'name' | 'description' | 'details' | 'reason';
export type WritingTextCode = 'INVALID_TEXT' | 'TEXT_TOO_SHORT' | 'TEXT_TOO_LONG';
export class WritingTextError extends Error {
    code: WritingTextCode;
    constructor(code: WritingTextCode) { super(code); this.name = 'WritingTextError'; this.code = code; }
}
// Unicode White_Space, deliberately not JavaScript \s (which includes FEFF).
const whitespace = '[\\u0009-\\u000D\\u0020\\u0085\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000]';
const runs = new RegExp(`${whitespace}+`, 'gu');
const edges = new RegExp(`^${whitespace}+|${whitespace}+$`, 'gu');
const rawCaps: Partial<Record<WritingTextField, number>> = { title: 600, body: 40000, comment: 8000 };
const textFields: readonly string[] = ['title', 'body', 'comment', 'name', 'description', 'details', 'reason'];
export function normalizeWritingText(value: string, field: WritingTextField = 'body'): NormalizedText {
    if (typeof value !== 'string' || !textFields.includes(field)) throw new WritingTextError('INVALID_TEXT');
    const rawCap = rawCaps[field];
    if (rawCap !== undefined && Array.from(value).length > rawCap) throw new WritingTextError('TEXT_TOO_LONG');
    const normalized = value.replace(/\r\n?/g, '\n').normalize('NFC');
    for (const char of normalized) {
        if ((/\p{Cc}/u.test(char) && char !== '\n' && char !== '\t') ||
            (/\p{Cf}/u.test(char) && char !== '\u200C' && char !== '\u200D') || /\p{Cs}/u.test(char)) throw new WritingTextError('INVALID_TEXT');
    }
    const collapsed = normalized.replace(runs, ' ').replace(/^ +| +$/g, '');
    const stored = field === 'title' || field === 'name' ? collapsed : normalized.replace(edges, '');
    return { stored_text: stored, counted_text: collapsed, char_count: Array.from(collapsed).filter(char => char !== '\u200C' && char !== '\u200D').length };
}
/** Pass server-provided bounds. Draft callers pass min=0. */
export function validateWritingText(value: string, field: WritingTextField, min: number, max: number): NormalizedText {
    const normalized = normalizeWritingText(value, field);
    if (normalized.char_count < min) throw new WritingTextError('TEXT_TOO_SHORT');
    if (normalized.char_count > max) throw new WritingTextError('TEXT_TOO_LONG');
    return normalized;
}
