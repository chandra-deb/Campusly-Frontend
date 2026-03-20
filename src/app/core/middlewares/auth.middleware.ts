import { useAuthStore } from '@/app/store/auth.store';
import { APP_ROUTES, isProtectedRoute, toPageUrl } from '@/app/routes/app-routes';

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
    return authStore.isAuthenticated.value;
}

function redirectToLogin(): void {
    uni.navigateTo({
        url: toPageUrl(APP_ROUTES.AUTH_LOGIN),
    });
}

function createGuardInterceptor() {
    return {
        invoke(args: NavigationArg) {
            const targetPath = getNavigationPath(args);
            const allow = shouldAllowNavigation(targetPath);

            if (!allow) {
                redirectToLogin();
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
