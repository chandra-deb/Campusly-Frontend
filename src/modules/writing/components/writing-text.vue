<script setup lang="ts">
defineProps<{ text: string }>();
</script>

<template><text class="writing-text" selectable>{{ text }}</text></template>

<style scoped>
.writing-text { display: block; white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; line-height: 1.75; }
</style>
