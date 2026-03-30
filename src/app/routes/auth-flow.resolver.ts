import { APP_ROUTES } from '@/app/routes/app-routes';
import type { AppRoleMode, AuthMeResponse } from '@/app/data/models/auth.models';
import { resolvePreferredRoleMode } from '@/app/data/models/auth.models';
import { getPendingVerificationStatus } from '@/app/core/services/pending-verification.service';

export function resolveRoleHomeRoute(roleMode: AppRoleMode | null | undefined): string {
    switch (roleMode) {
        case 'ADMIN':
            return APP_ROUTES.ADMIN_HOME;
        case 'PRESIDENT':
            return APP_ROUTES.PRESIDENT_HOME;
        case 'STUDENT':
        default:
            return APP_ROUTES.STUDENT_ACTIVITY_LIST;
    }
}

export function resolveAuthenticatedHomeRoute(
    user: AuthMeResponse | null | undefined,
    preferredMode?: AppRoleMode | null,
): string {
    const resolvedMode = preferredMode ?? resolvePreferredRoleMode(user);
    return resolveRoleHomeRoute(resolvedMode);
}

export function resolveIndexRoute(isAuthenticated: boolean, user?: AuthMeResponse | null, roleMode?: AppRoleMode | null): string {
    const pending = getPendingVerificationStatus();
    if (pending.hasRecord) {
        return APP_ROUTES.AUTH_VERIFY_EMAIL;
    }

    return isAuthenticated ? resolveAuthenticatedHomeRoute(user, roleMode) : APP_ROUTES.AUTH_LOGIN;
}

export function shouldRedirectProtectedRouteToVerify(isAuthenticated: boolean): boolean {
    if (!isAuthenticated) {
        return false;
    }

    return getPendingVerificationStatus().hasRecord;
}
