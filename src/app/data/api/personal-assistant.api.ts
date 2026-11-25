import { request } from '@/app/data/api/http.client';

function base(orgId: number) {
    return `/organizations/${orgId}/personal-assistant/v1`;
}

export function getAssistantAccess(orgId: number) {
    return request<{ available: boolean }>({ url: base(orgId) });
}

export function askAssistant(orgId: number, prompt: string) {
    return request<{ reply: string }>({
        url: `${base(orgId)}/reply`,
        method: 'POST',
        data: { prompt },
    });
}
