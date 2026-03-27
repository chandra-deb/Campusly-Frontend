import { APP_ROUTES } from '@/app/routes/app-routes';
import { getPendingVerificationStatus } from '@/app/core/services/pending-verification.service';

export function resolveIndexRoute(isAuthenticated: boolean): string {
    const pending = getPendingVerificationStatus();
    if (pending.hasRecord) {
        return APP_ROUTES.AUTH_VERIFY_EMAIL;
    }

    return isAuthenticated ? APP_ROUTES.STUDENT_ACTIVITY_LIST : APP_ROUTES.AUTH_LOGIN;
}

export function shouldRedirectProtectedRouteToVerify(isAuthenticated: boolean): boolean {
    if (!isAuthenticated) {
        return false;
    }

    return getPendingVerificationStatus().hasRecord;
}