<script setup lang="ts">
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import ActivityReflectionsSection from '../components/activity-reflections-section.vue';
const activityId = ref(0);
onLoad(query => { const value = String(query?.activityId || ''); activityId.value = /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : 0; });
</script>
<template><view class="page"><ActivityReflectionsSection :activity-id="activityId" full /></view></template>
<style scoped lang="scss">@import '../styles/social-writing.scss';</style>
