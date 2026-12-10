import { API_CONFIG } from '@/app/core/constants/api.constants';
import { pickPublicWebOrigin } from '@/app/core/utils/public-web-origin';

/**
 * Origin to embed in public share / QR links, without a trailing slash.
 *
 * Thin platform adapter: only H5 may read `window.location`; Android app-plus
 * always uses `API_CONFIG.PUBLIC_WEB_BASE_URL`.
 */
export function getPublicWebOrigin(): string {
    let browserOrigin: string | undefined;
    // #ifdef H5
    browserOrigin = typeof window !== 'undefined' ? window.location?.origin : undefined;
    // #endif
    return pickPublicWebOrigin(browserOrigin, API_CONFIG.PUBLIC_WEB_BASE_URL);
}
