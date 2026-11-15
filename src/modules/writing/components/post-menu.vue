<script setup lang="ts">
import type { PostViewer } from '@/app/data/models/writing';
defineProps<{ viewer: PostViewer; pending?: boolean }>();
const emit = defineEmits<{ edit: []; delete: []; report: []; manage: [] }>();
</script>
<template><view class="post-menu"><button v-if="viewer.can_edit" :disabled="pending" @click="emit('edit')">Edit post</button><button v-if="viewer.can_delete" :disabled="pending" @click="emit('delete')">Delete post</button><button @click="emit('report')">Report post</button><button v-if="viewer.can_hide_comments" @click="emit('manage')">Manage hidden comments</button></view></template>
<style scoped>.post-menu{display:flex;flex-direction:column;gap:4px;padding:8px;background:#f8f8f8;border-radius:12px}.post-menu button{background:white;text-align:left;font-size:14px;min-height:44px;margin:0;width:100%}.post-menu button:focus-visible{outline:2px solid #E63946}</style>
