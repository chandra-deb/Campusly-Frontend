import { normalizeRoutePath, toPageUrl } from '@/app/routes/app-routes';

/**
 * Pages use a custom navigation bar, so they render their own back control.
 * Falls back to a relaunch when the page was opened directly (deep link / refresh).
 */
export function goBackOr(fallbackRoute: string): void {
  if (getCurrentPages().length > 1) {
    uni.navigateBack();
    return;
  }
  uni.reLaunch({ url: toPageUrl(fallbackRoute) });
}

/** Go back when the previous page already is `route` (avoids stacking duplicates); otherwise replace the current page with it. */
export function returnToOrRedirect(route: string): void {
  const pages = getCurrentPages();
  const previous = pages[pages.length - 2] as unknown as { route?: string; $page?: { route?: string } } | undefined;
  const previousRoute = previous?.route ?? previous?.$page?.route;
  if (previousRoute && normalizeRoutePath(previousRoute) === route) {
    uni.navigateBack();
    return;
  }
  uni.redirectTo({ url: toPageUrl(route) });
}
