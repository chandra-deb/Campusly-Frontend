import { ref } from 'vue';
import { meRequest } from '@/app/data/api/auth.api';
import { hasPresidentShortcut } from '@/app/core/services/president-shortcut.service';

export function usePresidentShortcutTab() {
    const isVisible = ref(false);

    async function refresh(): Promise<void> {
        try {
            isVisible.value = hasPresidentShortcut(await meRequest());
        } catch {
            isVisible.value = false;
        }
    }

    return { isVisible, refresh };
}
