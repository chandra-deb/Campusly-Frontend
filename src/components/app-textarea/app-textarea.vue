<script setup lang="ts">
withDefaults(
  defineProps<{
    modelValue?: string
    placeholder?: string
    maxlength?: number
    disabled?: boolean
    autoHeight?: boolean
  }>(),
  {
    modelValue: '',
    placeholder: '',
    maxlength: -1,
    disabled: false,
    autoHeight: true,
  },
);

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>();

function onInput(event: any) {
  emit('update:modelValue', event.detail?.value ?? '');
}
</script>

<template>
  <view :class="['app-textarea', disabled && 'app-textarea--disabled']">
    <textarea
      class="app-textarea__field"
      :value="modelValue"
      :placeholder="placeholder"
      :maxlength="maxlength"
      :disabled="disabled"
      :auto-height="autoHeight"
      placeholder-class="app-textarea__placeholder"
      @input="onInput"
    />
  </view>
</template>

<style scoped>
.app-textarea {
  width: 100%;
  box-sizing: border-box;
  border-radius: var(--ds-radius-md);
  border: 2rpx solid var(--ds-border);
  background: var(--ds-card);
  padding: 24rpx 28rpx;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.app-textarea:focus-within {
  border-color: var(--ds-accent);
  box-shadow: 0 0 0 4rpx rgba(220, 38, 38, 0.12);
}

.app-textarea--disabled {
  opacity: 0.6;
  background: var(--ds-muted);
}

.app-textarea__field {
  width: 100%;
  min-height: 176rpx;
  font-size: 28rpx;
  line-height: 1.55;
  color: var(--ds-foreground);
  font-family: var(--ds-font-body);
}

.app-textarea__placeholder {
  color: var(--ds-muted-foreground);
  font-size: 28rpx;
}
</style>
