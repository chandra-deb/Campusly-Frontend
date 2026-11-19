import type { AiChatMessage } from '@/app/data/api/ai.api';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  isError?: boolean;
}

// 12 turns. The provider token limit makes very long transcripts fail, so the
// client keeps only the most recent complete user/assistant pairs.
export const MAX_CHAT_MESSAGES = 24;

export function isProviderErrorNotice(text: string): boolean {
  return /^The AI provider (returned HTTP|is unavailable)/.test(text);
}

// The chat endpoint returns only the assistant's final text, so the confirm bar
// is driven by conservative phrases a preview/answer uses when it wants the
// president to confirm a block. Keep this narrow: a false positive would show
// a block action on an ordinary answer.
const CONFIRMATION_PATTERNS = [
  /would be blocked/i,
  /should i proceed/i,
  /please confirm/i,
  /awaiting (?:your )?confirmation/i,
  /call again with confirm\s*=\s*true/i,
  /this is a write operation/i,
];

export function isConfirmationPending(text: string): boolean {
  return CONFIRMATION_PATTERNS.some(pattern => pattern.test(text));
}

export function appendChatTurn(history: ChatMessage[], text: string, reply: string): ChatMessage[] {
  const next: ChatMessage[] = [
    ...history,
    { role: 'user', content: text },
    { role: 'assistant', content: reply, isError: isProviderErrorNotice(reply) },
  ];
  return next.length > MAX_CHAT_MESSAGES ? next.slice(next.length - MAX_CHAT_MESSAGES) : next;
}

export function toRequestHistory(messages: ChatMessage[]): AiChatMessage[] {
  return messages.map(({ role, content }) => ({ role, content }));
}
