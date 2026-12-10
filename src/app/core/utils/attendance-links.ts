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
    if (typeof URL === 'function') {
        try {
            const parsed = new URL(value);
            return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.host !== '';
        } catch {
            return false;
        }
    }
    return /^https?:\/\/[^/\s?#]+(?:[/?#].*)?$/i.test(value);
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

function scanParams(raw: string): URLSearchParams | null {
    const text = raw.trim();
    if (!text) {
        return null;
    }
    if (typeof URL === 'function') {
        try {
            const url = new URL(text);
            if (url.search) {
                return url.searchParams;
            }
            return null;
        } catch {
            // Not an absolute URL — accept relative links and bare query strings.
        }
    }
    const withoutFragment = text.split('#')[0] ?? '';
    const query = withoutFragment.startsWith('?') ? withoutFragment.slice(1)
        : withoutFragment.includes('?') ? (withoutFragment.split('?')[1] ?? '')
        : withoutFragment;
    if (!query.includes('=')) {
        return null;
    }
    const params = new URLSearchParams(query);
    return params.size > 0 ? params : null;
}

/**
 * Validates a decoded QR payload and returns the query string to forward to
 * the attendance confirmation page — the same params the WeChat `/a` deep
 * link produces. Returns null for unrelated or incomplete QR text. The token
 * itself is never parsed or re-signed; the server validates it on confirm.
 */
export function parseAttendanceScanQuery(raw: string): string | null {
    const params = scanParams(raw);
    if (!params) {
        return null;
    }
    const type = params.get('t') ?? '';
    const forwarded = new URLSearchParams();
    if (type === 'v') {
        const windowId = Number(params.get('w'));
        const volunteerId = Number(params.get('v'));
        const token = params.get('k') ?? '';
        if (!Number.isInteger(windowId) || windowId <= 0 ||
            !Number.isInteger(volunteerId) || volunteerId <= 0 || !token) {
            return null;
        }
        forwarded.set('t', 'v');
        forwarded.set('w', String(windowId));
        forwarded.set('v', String(volunteerId));
        forwarded.set('k', token);
        return forwarded.toString();
    }
    const token = params.get('token') ??
        ((type === 's' || type === 'r') ? (params.get('k') ?? '') : '');
    if (!token) {
        return null;
    }
    forwarded.set('token', token);
    return forwarded.toString();
}

