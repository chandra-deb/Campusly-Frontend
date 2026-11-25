import { request } from '@/app/data/api/http.client';

function base(orgId: number) {
    return `/organizations/${orgId}/personal-assistant/v1`;
}

export function getAssistantAccess(orgId: number) {
    return request<{ available: boolean }>({ url: base(orgId) });
}

export function askAssistant(orgId: number, turn: { prompt: string; turn_id: string }) {
    return request<{ reply: string; turn_id: string }>({
        url: `${base(orgId)}/reply`,
        method: 'POST',
        data: turn,
        timeout: 8000,
    });
}
