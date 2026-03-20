import { refreshTokenRequest } from '@/app/data/api/auth.api';
import { getRefreshToken, saveAccessToken } from '@/app/core/services/token.service';

let inFlightRefresh: Promise<string> | null = null;

export async function refreshAccessToken(): Promise<string> {
    if (inFlightRefresh) {
        return inFlightRefresh;
    }

    const refreshToken = getRefreshToken();
    if (!refreshToken) {
        throw new Error('No refresh token available');
    }

    inFlightRefresh = (async () => {
        const response = await refreshTokenRequest({ refresh_token: refreshToken });
        saveAccessToken(response.access_token);
        return response.access_token;
    })();

    try {
        return await inFlightRefresh;
    } finally {
        inFlightRefresh = null;
    }
}
