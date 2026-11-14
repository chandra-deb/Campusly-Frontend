<script setup lang="ts">
import { computed, ref } from 'vue';
import { onShow, onHide, onPullDownRefresh } from '@dcloudio/uni-app';
import type { ActivityType } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useActivityDiscovery } from '../composables/use-activity-discovery';
import { classifyActivity, sortActivities, type ActivityBucket } from '../utils/activity-discovery';
import ActivityDiscoveryCard from '../components/activity-discovery-card.vue';
const discovery = useActivityDiscovery();
const { items, loading, error, now } = discovery;
const bucket = ref<ActivityBucket>('upcoming'), type = ref<ActivityType | 'ALL'>('ALL');
const buckets: Array<{ value: ActivityBucket; label: string }> = [{ value:'upcoming',label:'Upcoming' },{ value:'ongoing',label:'Ongoing' },{ value:'past',label:'Past' },{ value:'tba',label:'Dates TBA' }];
const types = ['ALL','GENERAL','WORKSHOP','COMPETITION'] as const;
const filtered = computed(() => sortActivities(items.value.filter(a => classifyActivity(a, now.value) === bucket.value && (type.value === 'ALL' || a.type === type.value)), bucket.value));
function open(id: number) { uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_DETAIL)}?id=${id}` }); }
onShow(() => { discovery.setVisible(true); void discovery.load(); });
onHide(() => discovery.setVisible(false));
onPullDownRefresh(async () => { try { await discovery.load(); } finally { uni.stopPullDownRefresh(); } });
</script>
<template><view class="browse-page"><view class="heading"><text>Activities</text><button @click="bucket = 'past'">Past activity archive</button></view><view class="filters" aria-label="Activity dates"><button v-for="item in buckets" :key="item.value" :aria-pressed="bucket === item.value" @click="bucket = item.value">{{ item.label }}</button></view><view class="filters" aria-label="Activity type"><button v-for="item in types" :key="item" :aria-pressed="type === item" @click="type = item">{{ item === 'ALL' ? 'All' : item.charAt(0) + item.slice(1).toLowerCase() }}</button></view><view v-if="loading && !items.length" role="status">Loading activities…</view><view v-if="error" role="alert"><text>{{ error }}</text><button @click="discovery.load()">Retry complete activity list</button></view><ActivityDiscoveryCard v-for="activity in filtered" :key="activity.id" :activity="activity" :now="now" @open="open" /><text v-if="!loading && !error && !filtered.length">No activities in this view.</text></view></template>
<style scoped>.browse-page{min-height:100vh;box-sizing:border-box;background:#f5f5f5;padding:16px;display:flex;flex-direction:column;gap:12px;max-width:760px;margin:auto}.heading{display:flex;align-items:center;justify-content:space-between;font-size:18px;font-weight:600}.heading button{font-size:12px;margin:0;min-height:44px}.filters{display:flex;flex-wrap:wrap;gap:6px}.filters button{font-size:12px;margin:0;min-height:44px;border-radius:24px;background:#fff}.filters button[aria-pressed="true"]{background:linear-gradient(135deg,#E63946,#FF8C42);color:white}button:focus-visible{outline:2px solid #E63946}</style>
