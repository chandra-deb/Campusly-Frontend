import { ref, computed, getCurrentScope, onScopeDispose } from 'vue';
import * as api from '@/app/data/api/writing';
import type { WritingConfig } from '@/app/data/models/writing';
import { useAuthStore } from '@/app/store/auth.store';
import { registerWritingStateReset, writingStateGeneration, isWritingStateCurrent } from '../utils/memory';
import { writingError } from './use-writing-feed';

export function useWritingAccess(client: Pick<typeof api, 'getWritingConfig'> = api) {
    const config = ref<WritingConfig | null>(null), loading = ref(false), error = ref('');
    const auth = useAuthStore(); let epoch = 0;
    const enabled = computed(() => !!config.value?.enabled && !error.value);
    const canCompose = computed(() => enabled.value && auth.user.value?.user_type === 'STUDENT');
    function reset() { epoch++; config.value = null; loading.value = false; error.value = ''; }
    async function load() {
        if (loading.value) return;
        const request = epoch, generation = writingStateGeneration(); loading.value = true; error.value = '';
        try {
            if (!auth.user.value) await auth.hydrateSessionFromServer();
            if (request !== epoch || !isWritingStateCurrent(generation)) return;
            const value = await client.getWritingConfig(); if (request === epoch && isWritingStateCurrent(generation)) config.value = value;
        }
        catch (e) { if (request === epoch && isWritingStateCurrent(generation)) { config.value = null; error.value = writingError(e); } }
        finally { if (request === epoch && isWritingStateCurrent(generation)) loading.value = false; }
    }
    const unregister = registerWritingStateReset(reset);
    function dispose() { reset(); unregister(); }
    if (getCurrentScope()) onScopeDispose(dispose);
    return { config, loading, error, enabled, canCompose, load, reset, dispose };
}
