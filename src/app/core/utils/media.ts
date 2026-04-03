import { API_CONFIG } from '@/app/core/constants/api.constants';

const ABSOLUTE_URL_RE = /^(?:https?:)?\/\//i;

export function resolveMediaUrl(value: string | null | undefined): string {
    const trimmed = value?.trim() ?? '';

    if (!trimmed) {
        return '';
    }

    if (trimmed.startsWith('data:')) {
        return trimmed;
    }

    if (trimmed.startsWith('//')) {
        return `https:${trimmed}`;
    }

    if (ABSOLUTE_URL_RE.test(trimmed)) {
        return trimmed;
    }

    const origin = API_CONFIG.BASE_URL.match(/^https?:\/\/[^/]+/i)?.[0] ?? '';

    if (!origin) {
        return trimmed;
    }

    return `${origin}/${trimmed.replace(/^\/+/, '')}`;
}
