import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, isProtectedRoute, normalizeRoutePath, toPageUrl } from '@/app/routes/app-routes';
import { getPendingVerificationStatus } from '@/app/core/services/pending-verification.service';
import { shouldRedirectProtectedRouteToVerify } from '@/app/routes/auth-flow.resolver';

type NavigationArg = {
    url?: string;
    path?: string;
};

function getNavigationPath(args: NavigationArg): string {
    return args.url ?? args.path ?? '';
}

function isVerifyEmailRoute(targetPath: string): boolean {
    return normalizeRoutePath(targetPath) === APP_ROUTES.AUTH_VERIFY_EMAIL;
}

function hasPendingVerificationSession(): boolean {
    return getPendingVerificationStatus().hasRecord;
}

function shouldAllowNavigation(targetPath: string): boolean {
    if (!isProtectedRoute(targetPath)) {
        return true;
    }

    const authStore = useAuthStore();
    if (!authStore.isAuthenticated.value) {
        return false;
    }

    return !shouldRedirectProtectedRouteToVerify(authStore.isAuthenticated.value);
}

function redirectToLogin(returnUrl?: string): void {
    const encoded = returnUrl ? `?returnUrl=${encodeURIComponent(returnUrl)}` : '';
    uni.navigateTo({
        url: `${toPageUrl(APP_ROUTES.AUTH_LOGIN)}${encoded}`,
    });
}

function redirectToVerifyEmail(): void {
    uni.navigateTo({
        url: toPageUrl(APP_ROUTES.AUTH_VERIFY_EMAIL),
    });
}

function redirectToRegister(): void {
    uni.navigateTo({
        url: toPageUrl(APP_ROUTES.AUTH_REGISTER),
    });
}

function createGuardInterceptor() {
    return {
        invoke(args: NavigationArg) {
            const targetPath = getNavigationPath(args);

            if (isVerifyEmailRoute(targetPath) && !hasPendingVerificationSession()) {
                redirectToRegister();
                return false;
            }

            const allow = shouldAllowNavigation(targetPath);

            if (!allow) {
                const authStore = useAuthStore();
                if (isProtectedRoute(targetPath) && authStore.isAuthenticated.value) {
                    redirectToVerifyEmail();
                } else {
                    redirectToLogin(targetPath);
                }
            }

            return allow;
        },
    };
}

export function registerAuthNavigationGuards(): void {
    uni.addInterceptor('navigateTo', createGuardInterceptor());
    uni.addInterceptor('redirectTo', createGuardInterceptor());
    uni.addInterceptor('reLaunch', createGuardInterceptor());
    uni.addInterceptor('switchTab', createGuardInterceptor());
}

export function checkInitialH5Route(): void {
    // Only applies to H5 where deep links bypass uni-app interceptors
    // We check the window hash because we use hash routing
    if (typeof window === 'undefined') {
        return;
    }

    const hash = window.location.hash;
    const targetPath = hash.replace(/^#\//, '');

    // Ignore empty paths
    if (!targetPath) {
        return;
    }

    const [pathWithoutQuery, queryString] = targetPath.split('?');

    if (isVerifyEmailRoute(pathWithoutQuery) && !hasPendingVerificationSession()) {
        redirectToRegister();
        return;
    }

    const allow = shouldAllowNavigation(pathWithoutQuery);

    if (!allow) {
        const authStore = useAuthStore();
        if (isProtectedRoute(pathWithoutQuery) && authStore.isAuthenticated.value) {
            redirectToVerifyEmail();
        } else {
            // Need the full targetPath with '?id=...' for return sequence
            // Prepend a '/' since targetPath is stripped, e.g. "modules/student..."
            redirectToLogin(`/${targetPath}`);
        }
    }
}
