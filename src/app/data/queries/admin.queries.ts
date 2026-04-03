import { computed, type Ref } from 'vue';
import { useQuery, useMutation, useQueryClient } from '@tanstack/vue-query';
import {
    getAdminStatsOverview,
    getOrganizationDetail,
    getOrganizations,
    createOrganization,
    getOrganizationPresident,
    updateOrganization,
    assignOrganizationPresident,
} from '@/app/data/api/admin.api';
import type {
    OrganizationCreateRequest,
    OrganizationDetail,
    OrganizationUpdateRequest,
    AssignPresidentRequest,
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

export function useOrganizationDetail(
    orgId: Ref<number | null>,
    options?: {
        includeInactiveMembers?: Ref<boolean>;
        memberSkip?: Ref<number>;
        memberLimit?: Ref<number>;
    },
) {
    return useQuery({
        queryKey: computed(() => [
            ...ADMIN_KEY,
            'organizations',
            orgId.value,
            'detail',
            options?.memberSkip?.value ?? 0,
            options?.memberLimit?.value ?? 50,
            options?.includeInactiveMembers?.value ?? false,
        ]),
        queryFn: (): Promise<OrganizationDetail> => getOrganizationDetail(orgId.value!, {
            memberSkip: options?.memberSkip?.value,
            memberLimit: options?.memberLimit?.value,
            includeInactiveMembers: options?.includeInactiveMembers?.value,
        }),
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
            void queryClient.invalidateQueries({ queryKey: [...ADMIN_KEY, 'stats', 'overview'] });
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
            queryClient.setQueryData(
                [...ADMIN_KEY, 'organizations', orgId.value, 'detail'],
                (current: OrganizationDetail | undefined) =>
                    current ? { ...current, ...updatedOrganization } : current,
            );
            void queryClient.invalidateQueries({
                queryKey: [...ADMIN_KEY, 'organizations', 'all-presidents'],
            });
            void queryClient.invalidateQueries({
                queryKey: [...ADMIN_KEY, 'organizations', orgId.value, 'detail'],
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
            void queryClient.invalidateQueries({
                queryKey: [...ADMIN_KEY, 'organizations', orgId.value, 'detail'],
            });
            void queryClient.invalidateQueries({
                queryKey: [...ADMIN_KEY, 'stats', 'overview'],
            });
        },
    });
}

export function useAdminStats() {
    return useQuery({
        queryKey: [...ADMIN_KEY, 'stats', 'overview'],
        queryFn: getAdminStatsOverview,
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

    const needsAttentionOrgs = computed(() =>
        (presidentsQuery.data.value ?? []).filter((o) => !o.president),
    );

    return {
        orgsQuery,
        presidentsQuery,
        needsAttentionOrgs,
    };
}
