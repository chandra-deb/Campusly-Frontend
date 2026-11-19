/**
 * TPNS tap routing: map a normalized TPNS message to an in-app page URL.
 *
 * Kept free of `uni` calls by accepting a `navigate` callback, so the routing
 * rules can be unit-tested in plain Node.
 */

import type { TpnsMessage, TpnsPayload } from './tpns.service.ts';
import { APP_ROUTES, toPageUrl } from '../../routes/app-routes.ts';

export function routeTpnsMessage(
    message: TpnsMessage,
    navigate: (url: string) => void,
): void {
    if (message.kind !== 'click') {
        return;
    }

    const payload: TpnsPayload | null = message.payload;

    if (payload?.type === 'activity' && payload.id !== undefined && payload.id !== null && payload.id !== '') {
        navigate(`${toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_DETAIL)}?id=${encodeURIComponent(String(payload.id))}`);
        return;
    }

    if (payload?.type === 'attendance') {
        navigate(toPageUrl(APP_ROUTES.STUDENT_ATTENDANCE_CONFIRMATION));
        return;
    }

    navigate(toPageUrl(APP_ROUTES.STUDENT_HOME));
}
