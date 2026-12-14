import type { ChatDataSource } from '../models/chat.types';

/**
 * The single switch for the chat preview.
 *
 * Keep this `'mock'` until the messaging + AI endpoints are deployed. Setting it
 * to `'api'` swaps every page onto `chat.repository.api.ts` without touching
 * the screens or the demo data.
 */
export const CHAT_DATA_SOURCE: ChatDataSource = 'mock';

export const CHAT_DATA_STORAGE_KEY = 'cams.chat.demo.v5';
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
        hint: 'CESS president. Sees leader tools and can delete groups.',
    },
];
