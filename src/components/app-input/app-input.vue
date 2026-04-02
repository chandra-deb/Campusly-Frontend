<script setup lang="ts">
withDefaults(
  defineProps<{
    modelValue?: string
    type?: 'text' | 'number' | 'idcard' | 'digit' | 'tel'
    password?: boolean
    placeholder?: string
    maxlength?: number
    disabled?: boolean
  }>(),
  {
    modelValue: '',
    type: 'text',
    password: false,
    placeholder: '',
    maxlength: -1,
    disabled: false,
  },
);

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>();

function onInput(event: any) {
  const value = event.detail?.value ?? '';
  emit('update:modelValue', value);
}
</script>

<template>
  <view :class="['app-input', disabled && 'app-input--disabled']">
    <view class="app-input__prefix" v-if="$slots.prefix">
      <slot name="prefix" />
    </view>
    <input
      class="app-input__field"
      :value="modelValue"
      :type="type"
      :password="password"
      :placeholder="placeholder"
      :maxlength="maxlength"
      :disabled="disabled"
      placeholder-class="app-input__placeholder"
      @input="onInput"
    />
    <view class="app-input__suffix" v-if="$slots.suffix">
      <slot name="suffix" />
    </view>
  </view>
</template>

<style scoped>
.app-input {
  display: flex;
  flex-direction: row;
  align-items: center;
  height: 104rpx;
  background: var(--ds-card);
  border: 2rpx solid var(--ds-border);
  border-radius: var(--ds-radius-md);
  padding: 0 28rpx;
  transition: all 0.2s ease;
  gap: 16rpx;
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  min-width: 0;
}

.app-input:focus-within {
  border-color: var(--ds-accent);
  box-shadow: 0 0 0 4rpx rgba(220, 38, 38, 0.12);
}

.app-input--disabled {
  opacity: 0.5;
  pointer-events: none;
  background: var(--ds-muted);
}

.app-input__prefix,
.app-input__suffix {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.app-input__field {
  flex: 1;
  height: 100%;
  font-family: var(--ds-font-body);
  font-size: 28rpx;
  color: var(--ds-foreground);
  background: transparent;
}

.app-input__placeholder {
  color: var(--ds-muted-foreground);
  font-size: 28rpx;
}
</style>
