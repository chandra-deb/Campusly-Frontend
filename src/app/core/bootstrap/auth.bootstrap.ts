import { useAuthStore } from '@/app/store/auth.store';
import { registerAuthNavigationGuards } from '@/app/core/middlewares/auth.middleware';

let bootstrapped = false;

interface BootstrapAuthCoreOptions {
    skipServerHydration?: boolean;
}

export function bootstrapAuthCore(options?: BootstrapAuthCoreOptions): void {
    if (bootstrapped) {
        return;
    }

    const authStore = useAuthStore();
    authStore.hydrateSession();

    if (!options?.skipServerHydration) {
        void authStore.hydrateSessionFromServer();
    }

    registerAuthNavigationGuards();

    bootstrapped = true;
}
