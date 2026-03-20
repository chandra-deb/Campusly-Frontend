export const API_CONFIG = {
    BASE_URL: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000/api',
    REQUEST_TIMEOUT_MS: 30000,
    REFRESH_ENDPOINT: '/auth/refresh',
} as const;
