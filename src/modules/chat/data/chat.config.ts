import type { ChatDataSource } from '../models/chat.types';

/**
 * The single switch for the chat data layer.
 *
 * Defaults to `'mock'` unless `VITE_CHAT_DATA_SOURCE=api` is injected.
 * Keep exact literal `import.meta.env` references so `social-harness.mjs`
 * can transpile this module cleanly to CommonJS for `node --test`.
 */
export const CHAT_DATA_SOURCE: ChatDataSource =
    (import.meta.env.VITE_CHAT_DATA_SOURCE as string | undefined) === 'api'
        ? 'api'
        : 'mock';

const configuredHttpUrl = (
    (import.meta.env.VITE_MESSAGING_HTTP_URL as string | undefined) ?? ''
)
    .trim()
    .replace(/\/+$/, '');

const configuredWsUrl = (
    (import.meta.env.VITE_MESSAGING_WS_URL as string | undefined) ?? ''
).trim();

/** Optional static overrides; falls back to URLs returned by `POST /api/messaging/token`. */
export const MESSAGING_HTTP_BASE_URL: string | undefined = configuredHttpUrl || undefined;
export const MESSAGING_WS_URL: string | undefined = configuredWsUrl || undefined;

export const CHAT_DATA_STORAGE_KEY = 'cams.chat.demo.v7';
export const CHAT_ROLE_STORAGE_KEY = 'cams.chat.viewerRole';
export const CHAT_HINTS_DISMISSED_KEY = 'cams.chat.hintsDismissed';

export const CHAT_ROLE_META = [
    {
        role: 'student' as const,
        label: 'Student',
        name: 'Ayesha Rahman',
        hint: 'See groups as a member, ask questions and watch the assistant reply.',
    },
    {
        role: 'leader' as const,
        label: 'Leader',
        name: 'Chandra Deb',
        hint: 'Leads Code Sprint, CESS Members and Tech Team. See the leader panel and Draft reply.',
    },
    {
        role: 'president' as const,
        label: 'President',
        name: 'Lin Wei',
        hint: 'CESS president. Full Org Team management and Personal Assistant access.',
    },
    {
        role: 'member_drafter' as const,
        label: 'Activity Drafter',
        name: 'Rahim Uddin',
        hint: 'Delegated member with activity.create + activity.edit. Scoped Personal Assistant drafts only.',
    },
    {
        role: 'member_ops' as const,
        label: 'Event Ops',
        name: 'Fatima Noor',
        hint: 'Delegated member with attendance windows, roster stats and volunteer management.',
    },
    {
        role: 'group_assistant' as const,
        label: 'Group Assistant Member',
        name: 'Tom Chen',
        hint: 'Org member with group_assistant.manage but not a Messaging group manager.',
    },
];
