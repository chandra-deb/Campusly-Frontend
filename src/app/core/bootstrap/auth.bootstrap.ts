import { useAuthStore } from '@/app/store/auth.store';
import { registerAuthNavigationGuards } from '@/app/core/middlewares/auth.middleware';

let bootstrapped = false;

export function bootstrapAuthCore(): void {
    if (bootstrapped) {
        return;
    }

    const authStore = useAuthStore();
    authStore.hydrateSession();
    void authStore.hydrateSessionFromServer();
    registerAuthNavigationGuards();

    bootstrapped = true;
}
