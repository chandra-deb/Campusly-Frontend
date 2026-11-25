import { request } from '@/app/data/api/http.client';

export interface AssistantPrompt {
    turn_id: string;
    prompt: string;
}

export interface AssistantTurn extends AssistantPrompt {
    reply: string;
}

export interface AssistantConversation {
    id: string;
    title: string;
    turns: AssistantTurn[];
}

function base(orgId: number) {
    return `/organizations/${orgId}/personal-assistant/v1`;
}

export function getAssistantAccess(orgId: number) {
    return request<{ available: boolean }>({ url: base(orgId) });
}

export function openAssistantConversation(orgId: number) {
    return request<AssistantConversation>({ url: `${base(orgId)}/conversation`, method: 'POST' });
}

export function readAssistantConversation(orgId: number, id: string) {
    return request<AssistantConversation>({ url: conversationUrl(orgId, id) });
}

export function deleteAssistantConversation(orgId: number, id: string) {
    return request<void>({ url: conversationUrl(orgId, id), method: 'DELETE' });
}

function conversationUrl(orgId: number, id: string) {
    return `${base(orgId)}/conversations/${encodeURIComponent(id)}`;
}

export function askAssistant(orgId: number, id: string, turn: AssistantPrompt) {
    return request<AssistantTurn>({
        url: `${conversationUrl(orgId, id)}/reply`,
        method: 'POST',
        data: turn,
        timeout: 8000,
    });
}
