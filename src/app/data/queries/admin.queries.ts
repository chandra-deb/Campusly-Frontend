import { computed, type Ref } from 'vue';
import { useQuery, useMutation, useQueryClient } from '@tanstack/vue-query';
import {
    getOrganizations,
    createOrganization,
    getOrganizationPresident,
    updateOrganization,
    assignOrganizationPresident,
} from '@/app/data/api/admin.api';
import { getActivities } from '@/app/data/api/activities.api';
import type {
    OrganizationCreateRequest,
    OrganizationUpdateRequest,
    AssignPresidentRequest,
    AdminDashboardStats,
    OrganizationWithPresident,
} from '@/app/data/models/admin.models';

const ADMIN_KEY = ['admin'] as const;

export function useOrganizations() {
    return useQuery({
        queryKey: [...ADMIN_KEY, 'organizations'],
        queryFn: getOrganizations,
        staleTime: 30_000,
    });
}

export function useOrganizationPresident(orgId: Ref<number | null>) {
    return useQuery({
        queryKey: computed(() => [...ADMIN_KEY, 'organizations', orgId.value, 'president']),
        queryFn: () => getOrganizationPresident(orgId.value!),
        enabled: computed(() => orgId.value !== null && orgId.value > 0),
        staleTime: 30_000,
        retry: false,
    });
}

export function useCreateOrganization() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (payload: OrganizationCreateRequest) => createOrganization(payload),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: [...ADMIN_KEY, 'organizations'] });
        },
    });
}

export function useUpdateOrganization(orgId: Ref<number | null>) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (payload: OrganizationUpdateRequest) =>
            updateOrganization(orgId.value!, payload),
        onSuccess: (updatedOrganization) => {
            queryClient.setQueryData<OrganizationWithPresident[] | undefined>(
                [...ADMIN_KEY, 'organizations', 'all-presidents'],
                (current) =>
                    current?.map((org) =>
                        org.id === updatedOrganization.id
                            ? { ...org, ...updatedOrganization }
                            : org,
                    ),
            );
            queryClient.setQueryData(
                [...ADMIN_KEY, 'organizations'],
                (current: OrganizationWithPresident[] | undefined) =>
                    current?.map((org) =>
                        org.id === updatedOrganization.id
                            ? { ...org, ...updatedOrganization }
                            : org,
                    ),
            );
            void queryClient.invalidateQueries({
                queryKey: [...ADMIN_KEY, 'organizations', 'all-presidents'],
            });
        },
    });
}

export function useAssignPresident(orgId: Ref<number | null>) {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (payload: AssignPresidentRequest) =>
            assignOrganizationPresident(orgId.value!, payload),
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: [...ADMIN_KEY, 'organizations', orgId.value, 'president'],
            });
            void queryClient.invalidateQueries({
                queryKey: [...ADMIN_KEY, 'organizations'],
            });
            void queryClient.invalidateQueries({
                queryKey: [...ADMIN_KEY, 'organizations', 'all-presidents'],
            });
        },
    });
}

export function useActivityCount() {
    return useQuery({
        queryKey: [...ADMIN_KEY, 'activity-count'],
        queryFn: async () => {
            try {
                const activities = await getActivities({ limit: 200 });
                return activities.length;
            } catch {
                return 0;
            }
        },
        staleTime: 60_000,
    });
}

export function useOrganizationsWithPresidents() {
    const orgsQuery = useOrganizations();

    const presidentsQuery = useQuery({
        queryKey: computed(() => [
            ...ADMIN_KEY,
            'organizations',
            'all-presidents',
            orgsQuery.data.value?.map((o) => o.id).join(',') ?? '',
        ]),
        queryFn: async (): Promise<OrganizationWithPresident[]> => {
            const orgs = orgsQuery.data.value ?? [];
            const results = await Promise.allSettled(
                orgs.map((org) => getOrganizationPresident(org.id)),
            );

            return orgs.map((org, i) => ({
                ...org,
                president: results[i]?.status === 'fulfilled' ? results[i].value : null,
                presidentLoading: false,
            }));
        },
        enabled: computed(() => !!orgsQuery.data.value && orgsQuery.data.value.length > 0),
        staleTime: 30_000,
    });

    const dashboardStats = computed<AdminDashboardStats>(() => {
        const enriched = presidentsQuery.data.value ?? [];
        const orgs = orgsQuery.data.value ?? [];
        const totalOrganizations = orgs.length;
        const activeOrganizations = orgs.filter((o) => o.is_active).length;
        const needsAttentionCount = enriched.filter((o) => !o.president).length;

        return {
            totalOrganizations,
            activeOrganizations,
            totalActivities: 0,
            needsAttentionCount,
        };
    });

    const needsAttentionOrgs = computed(() =>
        (presidentsQuery.data.value ?? []).filter((o) => !o.president),
    );

    return {
        orgsQuery,
        presidentsQuery,
        dashboardStats,
        needsAttentionOrgs,
    };
}
