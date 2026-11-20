/**
 * Mock-only data and helpers for the activity discussion prototype.
 * NOT a real API client. Replace with src/app/data/api/discussion.api.ts
 * when the backend branch is available.
 */

export type MockRole = 'student' | 'president';
export type MockScenario = 'normal' | 'invalid-link' | 'deleted' | 'unavailable' | 'non-member' | 'empty';

export interface MockMessage {
    id: string;
    sequence: number;
    senderId: number;
    authorName: string;
    presidentPost: boolean;
    kind: 'text' | 'notice';
    body: string;
    createdAt: string;
    clientMessageId: string;
    delivery?: 'pending' | 'failed';
}

export const MOCK_ACTIVITY = {
    id: 42,
    title: 'Annual Hackathon 2026',
    roomId: '8c1f4e5a-2b7d-4a90-9f31-0d6e5b7c1a22',
} as const;

export const MOCK_ME = {
    studentId: 7,
    name: 'You',
} as const;

let seedSequence = 0;
const nextSequence = () => ++seedSequence;

export function createSeedMessages(): MockMessage[] {
    seedSequence = 0;
    return [
        {
            id: 'm-1',
            sequence: nextSequence(),
            senderId: 3,
            authorName: 'Alice Chen',
            presidentPost: true,
            kind: 'notice',
            body: 'Welcome to the Annual Hackathon discussion! Team registration closes on Friday. Post questions here and we will answer them as they come in.',
            createdAt: '2026-11-21T09:00:00Z',
            clientMessageId: '11111111-1111-4111-8111-111111111111',
        },
        {
            id: 'm-2',
            sequence: nextSequence(),
            senderId: 12,
            authorName: 'Bob Martinez',
            presidentPost: false,
            kind: 'text',
            body: 'Is there a limit on team size? A few of us want to join together.',
            createdAt: '2026-11-21T09:04:00Z',
            clientMessageId: '22222222-2222-4222-8222-222222222222',
        },
        {
            id: 'm-3',
            sequence: nextSequence(),
            senderId: 3,
            authorName: 'Alice Chen',
            presidentPost: true,
            kind: 'text',
            body: 'Teams can be up to 4 members. You can still join individually if your friends are already in a full team.',
            createdAt: '2026-11-21T09:06:00Z',
            clientMessageId: '33333333-3333-4333-8333-333333333333',
        },
        {
            id: 'm-4',
            sequence: nextSequence(),
            senderId: 19,
            authorName: 'Priya Nair',
            presidentPost: false,
            kind: 'text',
            body: 'Will the venue be open the night before for setup?',
            createdAt: '2026-11-21T09:11:00Z',
            clientMessageId: '44444444-4444-4444-8444-444444444444',
        },
    ];
}

/** The pinned notice is an attributed pin action; null means unpinned. */
export const PINNED_SEQUENCE = 1;

export function formatMockTime(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

export const DELETE_CONFIRMATION =
    'Permanently delete this group, its membership and all message history? ' +
    'The activity and its registration and attendance records will stay intact. ' +
    'This cannot be undone.';

/** Incoming message used by the "simulate missed message" control. */
export function createIncomingMessage(sequence: number): MockMessage {
    return {
        id: `incoming-${sequence}`,
        sequence,
        senderId: 25,
        authorName: 'Daniel Okafor',
        presidentPost: false,
        kind: 'text',
        body: 'Just joined through the announcement link — is the kickoff at 9am sharp?',
        createdAt: new Date().toISOString(),
        clientMessageId: `55555555-5555-4555-8555-${String(sequence).padStart(12, '0')}`,
    };
}
