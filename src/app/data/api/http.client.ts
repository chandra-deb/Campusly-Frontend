import { API_CONFIG } from '@/app/core/constants/api.constants';
import { isSessionInvalidError } from '@/app/core/utils/session-errors';
import { getAccessToken } from '@/app/core/services/token.service';
import { refreshAccessToken } from '@/app/core/services/token-refresh.service';
import { useAuthStore } from '@/app/store/auth.store';

export type HttpMethod = UniApp.RequestOptions['method'] | 'PATCH';

export interface RequestOptions {
    url: string;
    method?: HttpMethod;
    data?: UniApp.RequestOptions['data'];
    header?: Record<string, string>;
    skipAuth?: boolean;
    retryOnUnauthorized?: boolean;
    timeout?: number;
}

export class ApiError extends Error {
    statusCode: number;
    data: unknown;

    constructor(message: string, statusCode: number, data: unknown) {
        super(message);
        this.name = 'ApiError';
        this.statusCode = statusCode;
        this.data = data;
    }
}

interface HttpResponse<T> {
    data: T;
    statusCode: number;
}

function toAbsoluteUrl(url: string): string {
    if (url.startsWith('http://') || url.startsWith('https://')) {
        return url;
    }

    return `${API_CONFIG.BASE_URL}${url}`;
}

function requestRaw<T>(options: RequestOptions, token?: string): Promise<HttpResponse<T>> {
    return new Promise((resolve, reject) => {
        uni.request({
            url: toAbsoluteUrl(options.url),
            method: (options.method ?? 'GET') as UniApp.RequestOptions['method'],
            data: options.data,
            timeout: options.timeout ?? API_CONFIG.REQUEST_TIMEOUT_MS,
            header: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...(options.header ?? {}),
            },
            success: (response) => {
                resolve({
                    data: response.data as T,
                    statusCode: response.statusCode,
                });
            },
            fail: (error) => {
                reject(new ApiError(error.errMsg ?? 'Network request failed', 0, error));
            },
        });
    });
}

export async function request<T>(options: RequestOptions): Promise<T> {
    const currentToken = options.skipAuth ? undefined : getAccessToken() ?? undefined;
    const response = await requestRaw<T>(options, currentToken);

    if (response.statusCode >= 200 && response.statusCode < 300) {
        return response.data;
    }

    if (
        response.statusCode === 401 &&
        !options.skipAuth &&
        (options.retryOnUnauthorized ?? true)
    ) {
        let newAccessToken: string;

        try {
            newAccessToken = await refreshAccessToken();
        } catch (error) {
            // Only a rejected refresh token invalidates the session; a network
            // failure here is transient and must not destroy stored credentials.
            if (isSessionInvalidError(error)) {
                useAuthStore().logout();
            }
            throw error;
        }

        const retryResponse = await requestRaw<T>(
            {
                ...options,
                retryOnUnauthorized: false,
            },
            newAccessToken,
        );

        if (retryResponse.statusCode >= 200 && retryResponse.statusCode < 300) {
            return retryResponse.data;
        }

        // Refresh succeeded, so preserve session for business errors.
        // Only clear tokens when retry still reports unauthorized.
        if (retryResponse.statusCode === 401) {
            useAuthStore().logout();
            throw new ApiError('Unauthorized', retryResponse.statusCode, retryResponse.data);
        }

        const retryMessage =
            typeof retryResponse.data === 'object' &&
                retryResponse.data !== null &&
                'message' in retryResponse.data
                ? String((retryResponse.data as { message?: string }).message ?? 'Request failed')
                : 'Request failed';

        throw new ApiError(retryMessage, retryResponse.statusCode, retryResponse.data);
    }

    const message =
        typeof response.data === 'object' && response.data !== null && 'message' in response.data
            ? String((response.data as { message?: string }).message ?? 'Request failed')
            : 'Request failed';

    throw new ApiError(message, response.statusCode, response.data);
}
