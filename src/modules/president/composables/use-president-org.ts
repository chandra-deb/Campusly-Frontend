import { ref, type Ref } from 'vue';
import { meRequest } from '@/app/data/api/auth.api';
import {
    getManageableOrgRoles,
    hasPower as orgHasPower,
    type ManageableOrgSummary,
    type OrgRoleSummary,
} from '@/app/data/models/president.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { rememberPresidentShortcut, removePresidentShortcut } from '@/app/core/services/president-shortcut.service';

export type PresidentOrgContext = ManageableOrgSummary;

export interface PresidentOrgComposable {
    org: Ref<PresidentOrgContext | null>;
    orgs: Ref<PresidentOrgContext[]>;
    isLoading: Ref<boolean>;
    load: () => Promise<PresidentOrgContext | null>;
    selectOrg: (orgId: number) => PresidentOrgContext | null;
    hasPower: (power: string) => boolean;
}

// Shared across page instances so switching organizations sticks while the
// user moves between Manage pages.
let selectedOrgId: number | null = null;

export function usePresidentOrg(): PresidentOrgComposable {
    const org = ref<PresidentOrgContext | null>(null);
    const orgs = ref<PresidentOrgContext[]>([]);
    const isLoading = ref(false);

    async function load(): Promise<PresidentOrgContext | null> {
        isLoading.value = true;
        try {
            const me = await meRequest();
            const manageable = getManageableOrgRoles(me.organization_roles);
            orgs.value = manageable;
            if (manageable.length === 0) {
                selectedOrgId = null;
                org.value = null;
                removePresidentShortcut();
                return null;
            }
            rememberPresidentShortcut();
            const next =
                manageable.find((item) => item.orgId === selectedOrgId) ?? manageable[0] ?? null;
            org.value = next;
            selectedOrgId = next?.orgId ?? null;
            return next;
        } catch {
            org.value = null;
            return null;
        } finally {
            isLoading.value = false;
        }
    }

    function selectOrg(orgId: number): PresidentOrgContext | null {
        const found = orgs.value.find((item) => item.orgId === orgId) ?? null;
        if (!found) return null;
        selectedOrgId = found.orgId;
        org.value = found;
        return found;
    }

    function hasPower(power: string): boolean {
        return orgHasPower(org.value, power);
    }

    return { org, orgs, isLoading, load, selectOrg, hasPower };
}

export function bounceOutOfPresidentArea(): void {
    // Reaching here means a president (or someone with a stale shortcut) tried
    // to enter the management area and the backend refused them. The shortcut
    // is now known to be invalid, so drop it before returning home — every tab
    // page re-reads it on show and the Manage button disappears for good.
    removePresidentShortcut();
    uni.showToast({ title: "You don't have management access", icon: 'none' });
    uni.reLaunch({ url: toPageUrl(APP_ROUTES.STUDENT_ME) });
}

let recheckInFlight: Promise<boolean> | null = null;

function stillHasManageableOrgs(): Promise<boolean> {
    if (recheckInFlight) return recheckInFlight;
    recheckInFlight = (async () => {
        try {
            const me = await meRequest();
            return getManageableOrgRoles(me.organization_roles).length > 0;
        } catch {
            // A transient /me failure must never lock an organizer out of Manage.
            return true;
        }
    })().finally(() => {
        recheckInFlight = null;
    });
    return recheckInFlight;
}

/**
 * Handle errors from Manage APIs.
 *
 * A section-level 403 (for example a member opening a Delegated-only section)
 * must NOT bounce the whole Manage area. We re-check `/api/auth/me` and only
 * clear the shortcut + leave Manage when the user now holds zero manageable
 * organizations.
 */
export async function handlePresidentApiError(error: unknown): Promise<boolean> {
    if ((error as { statusCode?: number } | null)?.statusCode !== 403) return false;
    const hasManageableOrgs = await stillHasManageableOrgs();
    if (!hasManageableOrgs) {
        bounceOutOfPresidentArea();
        return true;
    }
    uni.showToast({ title: "You don't have permission for this action", icon: 'none' });
    return true;
}

export type { OrgRoleSummary, ManageableOrgSummary };
