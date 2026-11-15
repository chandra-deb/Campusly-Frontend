import { ref, computed, getCurrentScope, onScopeDispose } from 'vue';
import { getDiscoveryActivities } from '@/app/data/repositories/activity-discovery.repository';
import type { ActivitySummary } from '@/app/data/models/activity.models';
import { activeActivityPreview, nextActivityBoundary } from '../utils/activity-discovery';
import { registerWritingStateReset } from '@/modules/writing/utils/memory';

export function useActivityDiscovery(fetchAll = getDiscoveryActivities) {
    const items = ref<ActivitySummary[]>([]), loading = ref(false), error = ref(''), now = ref(Date.now());
    const preview = computed(() => activeActivityPreview(items.value, now.value));
    let visible = false, disposed = false, epoch = 0, timer: ReturnType<typeof setTimeout> | undefined;
    function stop() { if (timer) clearTimeout(timer); timer = undefined; }
    function schedule() {
        stop(); now.value = Date.now();
        if (!visible || disposed || (typeof document !== 'undefined' && document.hidden)) return;
        const boundary = nextActivityBoundary(items.value, now.value);
        if (boundary !== null) timer = setTimeout(schedule, Math.min(2147483647, Math.max(1, boundary - now.value)));
    }
    function setVisible(value: boolean) { visible = value; schedule(); }
    async function load() {
        if (loading.value || disposed) return;
        const request = epoch; loading.value = true; error.value = ''; schedule();
        try { const result = await fetchAll(); if (request === epoch && !disposed) { items.value = result; schedule(); } }
        catch (e) { if (request === epoch && !disposed) error.value = e instanceof Error ? e.message : 'Could not load activities.'; }
        finally { if (request === epoch && !disposed) loading.value = false; }
    }
    const unregister = registerWritingStateReset(() => { epoch++; items.value = []; loading.value = false; error.value = ''; stop(); });
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', schedule);
    function dispose() { disposed = true; epoch++; stop(); unregister(); if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', schedule); }
    if (getCurrentScope()) onScopeDispose(dispose);
    return { items, loading, error, now, preview, load, setVisible, dispose };
}
