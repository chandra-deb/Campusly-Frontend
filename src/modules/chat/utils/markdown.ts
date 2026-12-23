import * as MarkdownItModule from 'markdown-it';
import type {
    MarkdownIt as MarkdownItInstance,
    MarkdownItOptions,
    Token,
} from 'markdown-it';
import { API_CONFIG } from '@/app/core/constants/api.constants';
import { getPublicWebOrigin } from '@/app/core/services/public-web-origin.service';
import { APP_ROUTES } from '@/app/routes/app-routes';
import { mentionSegments } from './chat-text';

export interface InlineRun {
    text: string;
    bold: boolean;
    italic: boolean;
    strike: boolean;
    code: boolean;
    link: string | null;
    linkId: number | null;
    mention: 'user' | 'agent' | null;
}

export interface ParagraphBlock {
    kind: 'paragraph';
    lines: InlineRun[][];
    indent: number;
    quoteDepth: number;
    marker?: string;
}

export interface HeadingBlock {
    kind: 'heading';
    level: number;
    lines: InlineRun[][];
    indent: number;
    quoteDepth: number;
    marker?: string;
}

export interface CodeBlock {
    kind: 'code';
    text: string;
    indent: number;
    quoteDepth: number;
}

export interface HrBlock {
    kind: 'hr';
    indent: number;
    quoteDepth: number;
}

export interface TableRow {
    header: boolean;
    cells: InlineRun[][];
}

export interface TableBlock {
    kind: 'table';
    rows: TableRow[];
    indent: number;
    quoteDepth: number;
}

export type MarkdownBlock =
    | ParagraphBlock
    | HeadingBlock
    | CodeBlock
    | HrBlock
    | TableBlock;

export interface ParseMarkdownOptions {
    /** When provided, @mentions in plain text are split into highlighted runs. */
    mentions?: string[];
}

type MarkdownItConstructor = new (options?: MarkdownItOptions) => MarkdownItInstance;

const MarkdownItCtor = (
    (MarkdownItModule as unknown as { default?: MarkdownItConstructor }).default
    ?? (MarkdownItModule as unknown as MarkdownItConstructor)
);

const markdownParser = new MarkdownItCtor({
    html: false,
    breaks: true,
    linkify: false,
    typographer: false,
});

const APP_ROUTE_PATHS = new Set<string>(Object.values(APP_ROUTES));

interface ParseContext {
    indent: number;
    quoteDepth: number;
    listDepth: number;
    mentions?: string[];
}

interface InlineStyle {
    bold: number;
    italic: number;
    strike: number;
    linkStack: Array<{ id: number; url: string | null }>;
}

function getAttr(token: Token, name: string): string {
    if (!token.attrs) return '';
    const entry = token.attrs.find(([key]) => key === name);
    return entry ? String(entry[1]) : '';
}

function extractHttpAuthority(url: string): string | null {
    const match = /^https?:\/\/([^/?#]+)/i.exec(url.trim());
    return match ? (match[1] ?? null) : null;
}

function normalizeHttpAuthority(raw: string): string | null {
    if (!raw || raw.includes('@')) return null;
    let host = raw;
    let port = '';
    if (raw.startsWith('[')) {
        const closeIndex = raw.indexOf(']');
        if (closeIndex <= 1) return null;
        host = raw.slice(0, closeIndex + 1);
        port = raw.slice(closeIndex + 1);
    } else {
        const colonIndex = raw.indexOf(':');
        if (colonIndex !== -1 && raw.indexOf(':', colonIndex + 1) !== -1) return null;
        host = colonIndex === -1 ? raw : raw.slice(0, colonIndex);
        port = colonIndex === -1 ? '' : raw.slice(colonIndex);
    }
    if (!host || (port && !/^:\d+$/.test(port))) return null;
    const normalizedHost = host.toLowerCase();
    if (!normalizedHost.startsWith('[') && !/^[a-z0-9.-]+$/.test(normalizedHost)) return null;
    return `${normalizedHost}${port}`;
}

function isAllowedAppAuthority(authority: string): boolean {
    const host = authority.startsWith('[')
        ? authority.slice(0, authority.indexOf(']') + 1)
        : (authority.split(':')[0] ?? '');
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') return true;
    const origins = [getPublicWebOrigin(), API_CONFIG.PUBLIC_WEB_BASE_URL];
    for (const origin of origins) {
        const rawAuthority = extractHttpAuthority(origin);
        const normalized = rawAuthority ? normalizeHttpAuthority(rawAuthority) : null;
        if (normalized && normalized === authority) return true;
    }
    return false;
}

/**
 * Normalize a markdown link target to an in-app H5 route. The assistant only
 * emits links to this app, so external hosts are never opened directly and
 * absolute URLs are accepted only for known app origins. This implementation
 * assumes H5 route URLs; mini-app support may need a different navigation
 * handler if this component is reused there later.
 */
export function normalizeInternalAppLink(raw: string): string | null {
    if (!raw) return null;
    let href = raw.trim();
    if (!href) return null;
    // Reject whitespace/control characters and backslashes to avoid ambiguous
    // URL parsing before matching against the app's known page routes.
    if (/[\u0000-\u001f\u007f\s\\]/.test(href)) return null;
    if (href.startsWith('//')) return null;

    let pathAndQuery = href;
    const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(href);
    if (schemeMatch) {
        const scheme = schemeMatch[1].toLowerCase();
        if (scheme !== 'http' && scheme !== 'https') return null;
        const rest = href.slice(schemeMatch[0].length);
        if (!rest.startsWith('//')) return null;
        const afterSlashes = rest.slice(2);
        if (!afterSlashes) return null;
        const rawAuthority = /^[^/?#]*/.exec(afterSlashes)?.[0] ?? '';
        const authority = normalizeHttpAuthority(rawAuthority);
        if (!authority || !isAllowedAppAuthority(authority)) return null;
        pathAndQuery = afterSlashes.slice(rawAuthority.length);
        if (!pathAndQuery) return null;
    } else if (href.startsWith('#')) {
        pathAndQuery = href.slice(1);
    } else if (!href.startsWith('/')) {
        pathAndQuery = `/${href}`;
    }

    // Normalize H5 hash-router URLs such as `/#/modules/...` or `#/modules/...`.
    if (pathAndQuery.startsWith('/#/')) pathAndQuery = pathAndQuery.slice(2);
    else if (pathAndQuery.startsWith('#/')) pathAndQuery = pathAndQuery.slice(1);
    if (!pathAndQuery.startsWith('/')) return null;
    if (pathAndQuery.startsWith('//')) return null;

    const fragmentIndex = pathAndQuery.indexOf('#');
    if (fragmentIndex !== -1) pathAndQuery = pathAndQuery.slice(0, fragmentIndex);

    const queryIndex = pathAndQuery.indexOf('?');
    const rawPath = queryIndex === -1 ? pathAndQuery : pathAndQuery.slice(0, queryIndex);
    const rawQuery = queryIndex === -1 ? '' : pathAndQuery.slice(queryIndex + 1);
    const routePath = rawPath.replace(/^\/+/, '').replace(/\/+$/, '');
    if (!APP_ROUTE_PATHS.has(routePath)) return null;

    return `/${routePath}${rawQuery ? `?${rawQuery}` : ''}`;
}

function splitMentionRuns(
    text: string,
    mentions: string[] | undefined,
    link: string | null,
): Array<{ text: string; mention: 'user' | 'agent' | null }> {
    if (!mentions || link) return [{ text, mention: null }];
    return mentionSegments(text, mentions).map((segment) => ({
        text: segment.text,
        mention: segment.mention ? (segment.assistant ? 'agent' : 'user') : null,
    }));
}

function parseInline(
    tokens: Token[],
    mentions: string[] | undefined,
): InlineRun[][] {
    const lines: InlineRun[][] = [[]];
    const style: InlineStyle = { bold: 0, italic: 0, strike: 0, linkStack: [] };
    let nextLinkId = 0;

    const pushRun = (
        text: string,
        options: { code?: boolean } = {},
    ) => {
        if (!text) return;
        const activeLink = style.linkStack.length
            ? (style.linkStack[style.linkStack.length - 1] ?? null)
            : null;
        const link = activeLink?.url ?? null;
        const linkId = link ? (activeLink?.id ?? null) : null;
        const pieces = options.code
            ? [{ text, mention: null as 'user' | 'agent' | null }]
            : splitMentionRuns(text, mentions, link);
        for (const piece of pieces) {
            if (!piece.text) continue;
            lines[lines.length - 1]?.push({
                text: piece.text,
                bold: style.bold > 0,
                italic: style.italic > 0,
                strike: style.strike > 0,
                code: Boolean(options.code),
                link,
                linkId,
                mention: options.code ? null : piece.mention,
            });
        }
    };

    for (const token of tokens) {
        switch (token.type) {
            case 'text':
                pushRun(token.content);
                break;
            case 'code_inline':
                pushRun(token.content, { code: true });
                break;
            case 'softbreak':
            case 'hardbreak':
                lines.push([]);
                break;
            case 'strong_open':
                style.bold += 1;
                break;
            case 'strong_close':
                style.bold = Math.max(0, style.bold - 1);
                break;
            case 'em_open':
                style.italic += 1;
                break;
            case 'em_close':
                style.italic = Math.max(0, style.italic - 1);
                break;
            case 's_open':
                style.strike += 1;
                break;
            case 's_close':
                style.strike = Math.max(0, style.strike - 1);
                break;
            case 'link_open': {
                const rawHref = getAttr(token, 'href');
                const url = normalizeInternalAppLink(rawHref);
                style.linkStack.push({
                    id: url ? nextLinkId++ : -1,
                    url,
                });
                break;
            }
            case 'link_close':
                style.linkStack.pop();
                break;
            case 'image': {
                const alt = token.content || '';
                if (alt) pushRun(alt);
                break;
            }
            case 'html_inline':
                // Raw HTML is disabled in the parser; keep it as visible text.
                pushRun(token.content);
                break;
            default:
                break;
        }
    }

    return lines;
}

function findClose(
    tokens: Token[],
    start: number,
    openType: string,
    closeType: string,
): number {
    let depth = 0;
    for (let index = start; index < tokens.length; index += 1) {
        const type = tokens[index]?.type;
        if (type === openType) depth += 1;
        else if (type === closeType) {
            depth -= 1;
            if (depth === 0) return index;
        }
    }
    return tokens.length;
}

function flattenCell(lines: InlineRun[][]): InlineRun[] {
    if (lines.length <= 1) return lines[0] ?? [];
    const runs: InlineRun[] = [];
    lines.forEach((line, index) => {
        if (index > 0) {
            runs.push({
                text: ' ',
                bold: false,
                italic: false,
                strike: false,
                code: false,
                link: null,
                linkId: null,
                mention: null,
            });
        }
        runs.push(...line);
    });
    return runs;
}

function parseTable(tokens: Token[], context: ParseContext): TableBlock | null {
    const rows: TableRow[] = [];
    let inHeader = false;
    let currentRow: InlineRun[][] | null = null;

    for (let index = 0; index < tokens.length; index += 1) {
        const token = tokens[index];
        if (!token) continue;
        if (token.type === 'thead_open') inHeader = true;
        else if (token.type === 'tbody_open') inHeader = false;
        else if (token.type === 'tr_open') currentRow = [];
        else if (token.type === 'tr_close') {
            if (currentRow) rows.push({ header: inHeader, cells: currentRow });
            currentRow = null;
        } else if (token.type === 'th_open' || token.type === 'td_open') {
            const inlineToken = tokens[index + 1];
            const lines = inlineToken?.type === 'inline'
                ? parseInline(inlineToken.children ?? [], context.mentions)
                : [];
            if (currentRow) currentRow.push(flattenCell(lines));
        }
    }

    if (!rows.length) return null;
    return {
        kind: 'table',
        rows,
        indent: context.indent,
        quoteDepth: context.quoteDepth,
    };
}

function parseList(
    tokens: Token[],
    openToken: Token,
    context: ParseContext,
): MarkdownBlock[] {
    const blocks: MarkdownBlock[] = [];
    const ordered = openToken.type === 'ordered_list_open';
    const rawStart = ordered ? getAttr(openToken, 'start') : '';
    let counter = Number.parseInt(rawStart, 10);
    if (!Number.isFinite(counter) || counter <= 0) counter = 1;
    const itemIndent = context.listDepth;
    const itemContext: ParseContext = {
        ...context,
        indent: itemIndent,
        listDepth: itemIndent + 1,
    };

    let index = 0;
    while (index < tokens.length) {
        const token = tokens[index];
        if (!token) {
            index += 1;
            continue;
        }
        if (token.type !== 'list_item_open') {
            index += 1;
            continue;
        }
        const closeIndex = findClose(tokens, index, 'list_item_open', 'list_item_close');
        const itemBlocks = parseBlocks(tokens.slice(index + 1, closeIndex), itemContext);
        const marker = ordered ? `${counter}.` : '•';
        counter += 1;
        const first = itemBlocks[0];
        if (first && (first.kind === 'paragraph' || first.kind === 'heading')) {
            first.marker = marker;
        } else {
            itemBlocks.unshift({
                kind: 'paragraph',
                lines: [],
                indent: itemIndent,
                quoteDepth: context.quoteDepth,
                marker,
            });
        }
        blocks.push(...itemBlocks);
        index = closeIndex + 1;
    }
    return blocks;
}

function parseBlocks(tokens: Token[], context: ParseContext): MarkdownBlock[] {
    const blocks: MarkdownBlock[] = [];
    let index = 0;
    while (index < tokens.length) {
        const token = tokens[index];
        if (!token) {
            index += 1;
            continue;
        }

        switch (token.type) {
            case 'paragraph_open': {
                const inlineToken = tokens[index + 1];
                if (inlineToken?.type === 'inline') {
                    blocks.push({
                        kind: 'paragraph',
                        lines: parseInline(inlineToken.children ?? [], context.mentions),
                        indent: context.indent,
                        quoteDepth: context.quoteDepth,
                    });
                }
                const closeIndex = findClose(tokens, index, 'paragraph_open', 'paragraph_close');
                index = closeIndex + 1;
                break;
            }
            case 'heading_open': {
                const inlineToken = tokens[index + 1];
                const level = Number.parseInt(token.tag.slice(1), 10);
                if (inlineToken?.type === 'inline') {
                    blocks.push({
                        kind: 'heading',
                        level: Number.isFinite(level) && level > 0 ? Math.min(level, 6) : 1,
                        lines: parseInline(inlineToken.children ?? [], context.mentions),
                        indent: context.indent,
                        quoteDepth: context.quoteDepth,
                    });
                }
                const closeIndex = findClose(tokens, index, 'heading_open', 'heading_close');
                index = closeIndex + 1;
                break;
            }
            case 'fence':
            case 'code_block':
                blocks.push({
                    kind: 'code',
                    text: token.content.replace(/\n$/, ''),
                    indent: context.indent,
                    quoteDepth: context.quoteDepth,
                });
                index += 1;
                break;
            case 'hr':
                blocks.push({
                    kind: 'hr',
                    indent: context.indent,
                    quoteDepth: context.quoteDepth,
                });
                index += 1;
                break;
            case 'bullet_list_open':
            case 'ordered_list_open': {
                const closeType = token.type === 'bullet_list_open'
                    ? 'bullet_list_close'
                    : 'ordered_list_close';
                const closeIndex = findClose(tokens, index, token.type, closeType);
                blocks.push(...parseList(tokens.slice(index + 1, closeIndex), token, context));
                index = closeIndex + 1;
                break;
            }
            case 'blockquote_open': {
                const closeIndex = findClose(tokens, index, 'blockquote_open', 'blockquote_close');
                blocks.push(
                    ...parseBlocks(tokens.slice(index + 1, closeIndex), {
                        ...context,
                        quoteDepth: context.quoteDepth + 1,
                    }),
                );
                index = closeIndex + 1;
                break;
            }
            case 'table_open': {
                const closeIndex = findClose(tokens, index, 'table_open', 'table_close');
                const table = parseTable(tokens.slice(index + 1, closeIndex), context);
                if (table) blocks.push(table);
                index = closeIndex + 1;
                break;
            }
            case 'html_block': {
                // HTML is disabled; render the source defensively as escaped text.
                const lines: InlineRun[][] = token.content
                    .replace(/\n$/, '')
                    .split('\n')
                    .map((line) => [{
                        text: line,
                        bold: false,
                        italic: false,
                        strike: false,
                        code: false,
                        link: null,
                        linkId: null,
                        mention: null,
                    }]);
                blocks.push({
                    kind: 'paragraph',
                    lines,
                    indent: context.indent,
                    quoteDepth: context.quoteDepth,
                });
                index += 1;
                break;
            }
            case 'inline': {
                if (token.children?.length) {
                    blocks.push({
                        kind: 'paragraph',
                        lines: parseInline(token.children, context.mentions),
                        indent: context.indent,
                        quoteDepth: context.quoteDepth,
                    });
                }
                index += 1;
                break;
            }
            default:
                index += 1;
                break;
        }
    }
    return blocks;
}

export function parseMarkdown(
    markdown: string,
    options: ParseMarkdownOptions = {},
): MarkdownBlock[] {
    if (typeof markdown !== 'string' || !markdown) return [];
    const tokens = markdownParser.parse(markdown, {});
    return parseBlocks(tokens, {
        indent: 0,
        quoteDepth: 0,
        listDepth: 0,
        mentions: options.mentions,
    });
}
