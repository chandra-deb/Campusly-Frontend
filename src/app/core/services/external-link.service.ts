/**
 * Open an http(s) URL in the system browser.
 *
 * Thin platform adapter: Android app-plus uses `plus.runtime.openURL`, H5 uses
 * `window.open`. Returns false when no platform opener is available so callers
 * can show their own fallback.
 */
export function openExternalUrl(url: string, onFail?: () => void): boolean {
    // #ifdef APP-PLUS
    if (typeof plus !== 'undefined' && plus.runtime?.openURL) {
        plus.runtime.openURL(url, () => onFail?.());
        return true;
    }
    // #endif
    // #ifdef H5
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(url, '_blank', 'noopener,noreferrer');
        return true;
    }
    // #endif
    return false;
}
