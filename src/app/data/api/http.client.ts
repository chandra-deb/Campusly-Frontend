import { API_CONFIG, getRequestUrlConfigError } from '@/app/core/constants/api.constants';
import { clearTokens, getAccessToken } from '@/app/core/services/token.service';
import { refreshAccessToken } from '@/app/core/services/token-refresh.service';

export interface RequestOptions {
    url: string;
    method?: UniApp.RequestOptions['method'];
    data?: UniApp.RequestOptions['data'];
    header?: Record<string, string>;
    skipAuth?: boolean;
    retryOnUnauthorized?: boolean;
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

interface ApiErrorPayload {
    message?: unknown;
    detail?: unknown;
}

interface ValidationErrorItem {
    loc?: unknown;
    msg?: unknown;
}

function toAbsoluteUrl(url: string): string {
    if (url.startsWith('http://') || url.startsWith('https://')) {
        return url;
    }

    return `${API_CONFIG.BASE_URL}${url}`;
}

function formatValidationDetail(detail: unknown): string | null {
    if (!Array.isArray(detail)) {
        return null;
    }

    const messages = detail
        .map((item) => {
            if (typeof item !== 'object' || item === null) {
                return null;
            }

            const { loc, msg } = item as ValidationErrorItem;
            const location = Array.isArray(loc)
                ? loc
                    .filter((segment) => segment !== 'body')
                    .map((segment) => String(segment))
                    .join('.')
                : '';
            const message = typeof msg === 'string' ? msg : '';

            if (!message) {
                return null;
            }

            return location ? `${location}: ${message}` : message;
        })
        .filter((message): message is string => Boolean(message));

    if (messages.length === 0) {
        return null;
    }

    return messages.join('\n');
}

function getApiErrorMessage(data: unknown, fallback = 'Request failed'): string {
    if (typeof data === 'string' && data.trim()) {
        return data;
    }

    if (typeof data !== 'object' || data === null) {
        return fallback;
    }

    const payload = data as ApiErrorPayload;

    if (typeof payload.message === 'string' && payload.message.trim()) {
        return payload.message;
    }

    if (typeof payload.detail === 'string' && payload.detail.trim()) {
        return payload.detail;
    }

    return formatValidationDetail(payload.detail) ?? fallback;
}

function requestRaw<T>(options: RequestOptions, token?: string): Promise<HttpResponse<T>> {
    return new Promise((resolve, reject) => {
        const requestUrl = toAbsoluteUrl(options.url);
        const configError = getRequestUrlConfigError(requestUrl);

        if (configError) {
            reject(new ApiError(configError, 0, { url: requestUrl }));
            return;
        }

        uni.request({
            url: requestUrl,
            method: options.method ?? 'GET',
            data: options.data,
            timeout: API_CONFIG.REQUEST_TIMEOUT_MS,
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
            clearTokens();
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
            clearTokens();
            throw new ApiError('Unauthorized', retryResponse.statusCode, retryResponse.data);
        }

        throw new ApiError(
            getApiErrorMessage(retryResponse.data),
            retryResponse.statusCode,
            retryResponse.data,
        );
    }

    throw new ApiError(
        getApiErrorMessage(response.data),
        response.statusCode,
        response.data,
    );
}
