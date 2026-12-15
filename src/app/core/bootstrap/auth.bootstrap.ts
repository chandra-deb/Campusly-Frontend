import { useAuthStore } from '@/app/store/auth.store';
import { registerAuthNavigationGuards, checkInitialH5Route } from '@/app/core/middlewares/auth.middleware';
import { onAuthSessionChange } from '@/app/core/services/session-lifecycle.service';
import { sweepUserMessagingStorage } from '@/app/core/messaging/uni-adapters';

let bootstrapped = false;

interface BootstrapAuthCoreOptions {
    skipServerHydration?: boolean;
}

export function bootstrapAuthCore(options?: BootstrapAuthCoreOptions): void {
    if (bootstrapped) {
        return;
    }

    onAuthSessionChange((evt) => {
        if (evt.type === 'logout' && evt.prevUserId) {
            sweepUserMessagingStorage(evt.prevUserId);
        }
    });

    const authStore = useAuthStore();
    authStore.hydrateSession();

    if (!options?.skipServerHydration) {
        void authStore.hydrateSessionFromServer();
    }

    registerAuthNavigationGuards();
    checkInitialH5Route();

    bootstrapped = true;
}
