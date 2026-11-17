/**
 * Browser push tagging for Webpushr.
 *
 * The backend sends browser pushes one-by-one, addressed by a custom Webpushr
 * attribute `cams_user_id` that must equal the CAMS User.id (a UUID returned by
 * GET /auth/me). This module only tags the current browser's subscriber; all
 * targeting decisions stay on the backend.
 */

const USER_ID_ATTRIBUTE = 'cams_user_id';
const CURRENT_USER_GLOBAL = '__CAMS_CURRENT_USER__';

interface WebpushrWindow extends Window {
  webpushr?: (command: string, payload: Record<string, string>) => void;
  [CURRENT_USER_GLOBAL]?: unknown;
}

function getWebpushrWindow(): WebpushrWindow | null {
  if (typeof window === 'undefined') {
    return null;
  }
  return window as WebpushrWindow;
}

/** Tag the current browser's Webpushr subscriber with the CAMS user id. */
export function tagWebpushrUser(user: { id?: string | number } | null | undefined): boolean {
  const id = user?.id;
  if (id === undefined || id === null || id === '') {
    return false;
  }

  const wpWindow = getWebpushrWindow();
  if (!wpWindow || typeof wpWindow.webpushr !== 'function') {
    return false;
  }

  wpWindow.webpushr('attributes', { [USER_ID_ATTRIBUTE]: String(id) });
  return true;
}

/**
 * Remember the current user for the Webpushr ready callback and tag immediately
 * when the library is already available. Call from any place that sets the
 * authenticated user; the ready callback in index.html re-applies the tag if
 * Webpushr's script loads after auth resolves.
 */
export function rememberWebpushrUser(user: { id?: string | number } | null | undefined): boolean {
  const wpWindow = getWebpushrWindow();
  if (wpWindow) {
    wpWindow[CURRENT_USER_GLOBAL] = user ?? null;
  }
  return tagWebpushrUser(user);
}
