<script setup lang="ts">
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { formatDurationMinutes } from '@/app/core/utils/formatters';

const message = ref('Shift ended.');
const duration = ref<number | null>(null);
const scans = ref(0);

function backToVolunteerHome() {
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.VOLUNTEER_HOME) });
}

onLoad((query) => {
  if (typeof query?.message === 'string') {
    message.value = decodeURIComponent(query.message);
  }

  const parsedDuration = Number(query?.duration ?? '');
  if (Number.isFinite(parsedDuration)) {
    duration.value = parsedDuration;
  }

  const parsedScans = Number(query?.scans ?? '');
  if (Number.isFinite(parsedScans)) {
    scans.value = parsedScans;
  }
});
</script>

<template>
  <role-shell title="Shift Summary" subtitle="Volunteer shift closed and final stats recorded." roleLabel="Volunteer">
    <app-card variant="featured" padding="md">
      <view class="ds-page-stack">
        <state-banner tone="success" title="Shift completed" :message="message" />
        <view class="ds-grid ds-grid--two">
          <stat-card label="Duration" :value="formatDurationMinutes(duration)" />
          <stat-card label="Scans" :value="scans" accent />
        </view>
        <app-button variant="primary" size="lg" :block="true" @click="backToVolunteerHome">Back to volunteer home</app-button>
      </view>
    </app-card>
  </role-shell>
</template>
