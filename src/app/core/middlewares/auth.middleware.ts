import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, isProtectedRoute, toPageUrl } from '@/app/routes/app-routes';
import { shouldRedirectProtectedRouteToVerify } from '@/app/routes/auth-flow.resolver';

type NavigationArg = {
    url?: string;
    path?: string;
};

function getNavigationPath(args: NavigationArg): string {
    return args.url ?? args.path ?? '';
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

function createGuardInterceptor() {
    return {
        invoke(args: NavigationArg) {
            const targetPath = getNavigationPath(args);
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
