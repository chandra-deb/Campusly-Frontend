<script setup lang="ts">
import { computed } from 'vue';

type IconAttributes = Record<string, string | number | boolean>;
type IconElement = [string, IconAttributes];
type IconArray = IconElement[];

const props = withDefaults(
  defineProps<{
    icon: IconArray
    altIcon?: IconArray
    showAlt?: boolean
    size?: number | string
    color?: string
    strokeWidth?: number
  }>(),
  {
    altIcon: undefined,
    showAlt: false,
    size: 22,
    color: 'var(--ds-muted-foreground)',
    strokeWidth: 1.8,
  },
);

function toKebabCase(value: string): string {
  return value.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`);
}

function normalizeColor(value: string): string {
  if (value.startsWith('var(')) {
    return '#64748B';
  }

  return value;
}

function renderAttributes(attributes: IconAttributes): string {
  return Object.entries(attributes)
    .filter(([key, value]) => key !== 'key' && value !== false && value !== undefined && value !== null)
    .map(([key, value]) => {
      const normalizedKey = toKebabCase(key);

      if (key === 'stroke' && value === 'currentColor') {
        return `${normalizedKey}="${normalizeColor(props.color)}"`;
      }

      if (key === 'fill' && value === 'currentColor') {
        return `${normalizedKey}="${normalizeColor(props.color)}"`;
      }

      if (key === 'strokeWidth') {
        return `${normalizedKey}="${props.strokeWidth}"`;
      }

      if (value === true) {
        return normalizedKey;
      }

      return `${normalizedKey}="${String(value)}"`;
    })
    .join(' ');
}

const activeIcon = computed(() => {
  return props.showAlt && props.altIcon ? props.altIcon : props.icon;
});

const imageSrc = computed(() => {
  const content = activeIcon.value
    .map(([tag, attributes]) => `<${tag} ${renderAttributes(attributes)} />`)
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">${content}</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
});

const iconSize = computed(() => {
  return typeof props.size === 'number' ? `${props.size}px` : props.size;
});
</script>

<template>
  <image
    class="app-icon"
    :src="imageSrc"
    mode="aspectFit"
    :style="{ width: iconSize, height: iconSize }"
  />
</template>

<style scoped>
.app-icon {
  display: inline-block;
  flex-shrink: 0;
}
</style>
