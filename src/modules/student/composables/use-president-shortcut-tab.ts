import { ref } from 'vue';
import { hasPresidentShortcut } from '@/app/core/services/president-shortcut.service';

export function usePresidentShortcutTab() {
    // Seed synchronously from the persisted shortcut so the tab is present on
    // first paint. No per-tab /me request: the backend is the authority, and a
    // rejected president request clears the shortcut via the bounce handler.
    const isVisible = ref(hasPresidentShortcut());

    function refresh(): void {
        isVisible.value = hasPresidentShortcut();
    }

    return { isVisible, refresh };
}
