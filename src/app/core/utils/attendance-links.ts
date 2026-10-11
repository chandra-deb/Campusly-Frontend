/**
 * Public attendance-link builders for QR codes (H5 in WeChat webview).
 *
 * Volunteer QRs encode the public path `{base}/a?t=v&w=…&v=…&k=…`
 * (see `attendance-public-links.md`); `App.vue` maps `/a` on launch to the
 * internal attendance-confirmation page, preserving the query params.
 *
 * Pure functions: callers supply the base (page passes
 * `import.meta.env.VITE_ATTENDANCE_PUBLIC_BASE_URL` + `window.location.origin`).
 */

export const VOLUNTEER_ATTENDANCE_PATH = '/a';

function stripTrailingSlash(value: string): string {
    return value.endsWith('/') ? value.slice(0, -1) : value;
}

function isAbsoluteHttpUrl(value: string): boolean {
    try {
        const parsed = new URL(value);
        return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.host !== '';
    } catch {
        return false;
    }
}

/**
 * Mirrors Flutter `RouteUtils._resolvePublicAttendanceBaseUrl`:
 * explicit base wins when valid, else the fallback origin.
 */
export function resolveQrBaseUrl(explicitBase: string, fallbackOrigin: string): string {
    const trimmed = explicitBase.trim();
    if (trimmed && isAbsoluteHttpUrl(trimmed)) {
        return stripTrailingSlash(trimmed);
    }
    return stripTrailingSlash(fallbackOrigin.trim());
}

export function buildVolunteerAttendanceLink(
    baseUrl: string,
    windowId: number,
    volunteerId: number,
    token: string,
): string {
    const params = new URLSearchParams();
    params.set('t', 'v');
    params.set('w', String(windowId));
    params.set('v', String(volunteerId));
    params.set('k', token);
    return `${stripTrailingSlash(baseUrl)}${VOLUNTEER_ATTENDANCE_PATH}?${params.toString()}`;
}

export function buildStandardAttendanceLink(baseUrl: string, token: string): string {
    return `${stripTrailingSlash(baseUrl)}/attendance?token=${encodeURIComponent(token)}`;
}
