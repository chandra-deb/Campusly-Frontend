import { ref, type Ref } from 'vue';
import { meRequest } from '@/app/data/api/auth.api';
import { getActivePresidentRoles, type OrgRoleSummary } from '@/app/data/models/president.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { rememberPresidentShortcut, removePresidentShortcut } from '@/app/core/services/president-shortcut.service';

export interface PresidentOrgContext { orgId: number; orgName: string }
export function usePresidentOrg(): {
    org: Ref<PresidentOrgContext | null>;
    workspaces: Ref<PresidentOrgContext[]>;
    isLoading: Ref<boolean>;
    load: () => Promise<PresidentOrgContext | null>;
    selectOrganization: (id: number) => PresidentOrgContext | null;
} {
    const org = ref<PresidentOrgContext | null>(null);
    const workspaces = ref<PresidentOrgContext[]>([]);
    const isLoading = ref(false);

    function selectOrganization(id: number) {
        const selected = workspaces.value.find(workspace => workspace.orgId === id) ?? null;
        if (selected) org.value = selected;
        return selected;
    }

    async function load() {
        isLoading.value = true;
        try {
            const me = await meRequest();
            workspaces.value = getActivePresidentRoles(me.organization_roles)
                .map(role => ({ orgId: role.org_id, orgName: role.org_name }));
            org.value = workspaces.value.find(workspace => workspace.orgId === org.value?.orgId)
                ?? workspaces.value[0] ?? null;
            if (org.value) rememberPresidentShortcut();
            return org.value;
        } catch {
            workspaces.value = [];
            org.value = null;
            return null;
        } finally {
            isLoading.value = false;
        }
    }
    return { org, workspaces, isLoading, load, selectOrganization };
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
export function handlePresidentApiError(error: unknown): boolean {
    if ((error as { statusCode?: number })?.statusCode === 403) { bounceOutOfPresidentArea(); return true; }
    return false;
}
export type { OrgRoleSummary };
