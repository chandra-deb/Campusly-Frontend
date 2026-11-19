import { AI_ENDPOINTS } from '@/app/core/constants/api.constants';
import { request } from '@/app/data/api/http.client';

export type AiChatRole = 'user' | 'assistant' | 'tool';

export interface AiChatToolCall {
    id: string;
    name: string;
    arguments: Record<string, unknown>;
}

export interface AiChatMessage {
    role: AiChatRole;
    content: string | null;
    tool_calls?: AiChatToolCall[];
    tool_call_id?: string;
    name?: string;
}

export interface AiChatResponse {
    response: string;
    request_id: string;
}

export async function chatWithAssistant(orgId: number, text: string, history: AiChatMessage[]): Promise<AiChatResponse> {
    return request<AiChatResponse>({
        url: AI_ENDPOINTS.CHAT(orgId),
        method: 'POST',
        data: { text, history },
    });
}
