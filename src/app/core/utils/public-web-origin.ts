/**
 * Pure helper for choosing the origin used in public share / QR links.
 *
 * H5 should use the origin it is served from. Everything else (Android app-plus
 * serves pages from `file://` / a custom scheme, so `window.location.origin` is
 * `"null"` or a non-HTTP scheme) must fall back to the configured public web
 * origin. Keep this file dependency-free so it stays unit-testable.
 */

const HTTP_ORIGIN = /^https?:\/\/[^/\s?#]+$/i;

export function pickPublicWebOrigin(browserOrigin: string | null | undefined, fallbackOrigin: string): string {
    const candidate = (browserOrigin ?? '').trim().replace(/\/+$/, '');
    const chosen = HTTP_ORIGIN.test(candidate) ? candidate : fallbackOrigin.trim();
    return chosen.replace(/\/+$/, '');
}
