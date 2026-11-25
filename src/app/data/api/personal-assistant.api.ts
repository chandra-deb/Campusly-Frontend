import { request } from '@/app/data/api/http.client';

export interface AssistantPrompt {
    turn_id: string;
    prompt: string;
}

export interface AssistantActivityDraft {
    kind: 'activity';
    title: string;
    description: string;
    activity_type: 'GENERAL' | 'COMPETITION' | 'WORKSHOP' | 'SEMINAR' | 'VOLUNTEER';
    capacity: string;
}

export interface AssistantDiscussionDraft {
    kind: 'notice' | 'message';
    activity_id: number;
    activity_title: string;
    body: string;
}

export interface AssistantTurn extends AssistantPrompt {
    reply: string;
    transient?: boolean;
    draft?: AssistantActivityDraft | AssistantDiscussionDraft;
    sources?: { kind: 'organization' | 'activity'; id: number; label: string; current?: boolean }[];
}

export interface AssistantConversationSummary {
    id: string;
    title: string;
}

export interface AssistantConversation extends AssistantConversationSummary {
    turns: AssistantTurn[];
}

function base(orgId: number) {
    return `/organizations/${orgId}/personal-assistant/v1`;
}

export function getAssistantAccess(orgId: number) {
    return request<{ available: boolean }>({ url: base(orgId) });
}

export function listAssistantConversations(orgId: number) {
    return request<AssistantConversationSummary[]>({ url: `${base(orgId)}/conversations` });
}

export function createAssistantConversation(orgId: number) {
    return request<AssistantConversation>({ url: `${base(orgId)}/conversations`, method: 'POST' });
}

export function renameAssistantConversation(orgId: number, id: string, title: string) {
    return request<AssistantConversationSummary>({
        url: conversationUrl(orgId, id), method: 'PATCH', data: { title },
    });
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
        data: { ...turn, campusly: true },
        timeout: 8000,
    });
}

export interface CreateActivityAction {
    kind: 'create_activity';
    title: string;
    description: string;
    activity_type: AssistantActivityDraft['activity_type'];
    capacity: number | null;
}

export interface DiscussionAction {
    kind: 'publish_notice' | 'send_group_message';
    activity_id: number;
    room_id?: string;
    body: string;
}

export type AssistantAction = CreateActivityAction | DiscussionAction;

export interface AssistantActionPreview {
    approval: string;
    action: AssistantAction;
    organization: string;
    expires_at: number;
    activity_title?: string;
    sender?: string;
}

export interface AssistantActionReceipt {
    action_id: string;
    kind: AssistantAction['kind'];
    activity_id: number;
    result_id: string;
}

export interface AssistantActionScope {
    orgId: number;
    conversationId: string;
    actionId: string;
}

export function previewAssistantAction(scope: AssistantActionScope, action: AssistantAction) {
    return request<AssistantActionPreview>({
        url: `${conversationUrl(scope.orgId, scope.conversationId)}/actions/preview`,
        method: 'POST',
        data: { action_id: scope.actionId, action },
        timeout: 8000,
    });
}

export function confirmAssistantAction(scope: AssistantActionScope, preview: AssistantActionPreview) {
    return request<AssistantActionReceipt>({
        url: `${conversationUrl(scope.orgId, scope.conversationId)}/actions/confirm`,
        method: 'POST',
        data: { action_id: scope.actionId, action: preview.action, approval: preview.approval },
        timeout: 8000,
    });
}

export type MemoryKind = 'format' | 'detail' | 'tone';

export interface MemoryChoice {
    kind: MemoryKind;
    value: string;
}

export interface AssistantPreference extends MemoryChoice {
    id: string;
    source: { kind: 'manual' } | { kind: 'chat_suggestion'; conversation_id: string; turn_id: string };
    created_at: string;
    updated_at: string;
}

export function listAssistantMemory(orgId: number) {
    return request<AssistantPreference[]>({ url: `${base(orgId)}/memory` });
}

export function saveAssistantMemory(orgId: number, kind: MemoryKind, value: string) {
    return request<AssistantPreference>({
        url: `${base(orgId)}/memory`, method: 'POST', data: { kind, value },
    });
}

export function removeAssistantMemory(orgId: number, id: string) {
    return request<void>({ url: `${base(orgId)}/memory/${encodeURIComponent(id)}`, method: 'DELETE' });
}

export function updateAssistantMemory(orgId: number, item: AssistantPreference, value: string) {
    return request<AssistantPreference>({
        url: `${base(orgId)}/memory/${encodeURIComponent(item.id)}`,
        method: 'PATCH',
        data: { kind: item.kind, value, expected_updated_at: item.updated_at },
    });
}


function suggestionUrl(orgId: number, conversationId: string, turnId: string) {
    return `${conversationUrl(orgId, conversationId)}/memory-suggestions/${encodeURIComponent(turnId)}`;
}

export function previewMemorySuggestion(orgId: number, conversationId: string, turnId: string) {
    return request<{ suggestion: MemoryChoice | null }>({
        url: suggestionUrl(orgId, conversationId, turnId),
    });
}

export function acceptMemorySuggestion(orgId: number, conversationId: string, turnId: string, choice: MemoryChoice) {
    return request<AssistantPreference>({
        url: suggestionUrl(orgId, conversationId, turnId), method: 'POST', data: choice,
    });
}
