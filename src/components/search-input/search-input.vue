<script setup lang="ts">
import { ref, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    modelValue?: string
    placeholder?: string
    debounceMs?: number
  }>(),
  {
    modelValue: '',
    placeholder: 'Search...',
    debounceMs: 250,
  },
);

const emit = defineEmits<{
  'update:modelValue': [value: string]
  search: [value: string]
}>();

const internal = ref(props.modelValue);
let timer: ReturnType<typeof setTimeout> | null = null;

watch(() => props.modelValue, (v) => { internal.value = v; });

function onInput(event: any) {
  const value = event.detail?.value ?? '';
  internal.value = value;
  emit('update:modelValue', value);

  if (timer) clearTimeout(timer);
  timer = setTimeout(() => emit('search', value), props.debounceMs);
}

function onClear() {
  internal.value = '';
  emit('update:modelValue', '');
  emit('search', '');
}
</script>

<template>
  <view class="si">
    <view class="si__icon">
      <up-icon name="search" size="16" color="var(--ds-muted-foreground)" />
    </view>
    <input
      class="si__field"
      :value="internal"
      :placeholder="placeholder"
      placeholder-class="si__placeholder"
      @input="onInput"
    />
    <view v-if="internal" class="si__clear" @click="onClear">
      <up-icon name="close" size="12" color="var(--ds-muted-foreground)" />
    </view>
  </view>
</template>

<style scoped>
.si {
  display: flex;
  align-items: center;
  height: 88rpx;
  background: var(--ds-card);
  border: 2rpx solid var(--ds-border);
  border-radius: var(--ds-radius-md);
  padding: 0 24rpx;
  gap: 16rpx;
  box-sizing: border-box;
  width: 100%;
  transition: border-color 0.2s ease;
}

.si:focus-within {
  border-color: var(--ds-accent);
  box-shadow: 0 0 0 4rpx rgba(220, 38, 38, 0.10);
}

.si__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.si__field {
  flex: 1;
  height: 100%;
  font-family: var(--ds-font-body);
  font-size: 28rpx;
  color: var(--ds-foreground);
  background: transparent;
}

.si__placeholder {
  color: var(--ds-muted-foreground);
  font-size: 28rpx;
}

.si__clear {
  width: 44rpx;
  height: 44rpx;
  border-radius: 50%;
  background: var(--ds-muted);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
</style>
