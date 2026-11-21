<script setup lang="ts">
import { computed, ref } from 'vue';
import { useAuthStore } from '@/app/store/auth.store';

const auth = useAuthStore();
const visible = computed(() => auth.sessionHydrationError.value === 'network');
const retrying = ref(false);

async function retry(): Promise<void> {
    if (retrying.value) return;
    retrying.value = true;
    try {
        await auth.retrySessionHydration();
    } finally {
        retrying.value = false;
    }
}
</script>

<template>
    <view v-if="visible" role="alert" class="session-retry">
        <text class="session-retry__message">Couldn't load your profile. Check your connection.</text>
        <button class="session-retry__button" :disabled="retrying" @click="retry">
            {{ retrying ? 'Retrying…' : 'Retry' }}
        </button>
    </view>
</template>

<style scoped>
.session-retry {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin: 0 0 12px;
    padding: 10px 12px;
    border: 1px solid #f0c2c2;
    border-radius: 10px;
    background: #fff5f5;
}

.session-retry__message {
    flex: 1;
    color: #8a2b2b;
    font-size: 13px;
    line-height: 1.4;
}

.session-retry__button {
    flex-shrink: 0;
    padding: 6px 12px;
    border: 1px solid #c0392b;
    border-radius: 8px;
    background: #fff;
    color: #c0392b;
    font-size: 13px;
}

.session-retry__button[disabled] {
    opacity: 0.6;
}
</style>
