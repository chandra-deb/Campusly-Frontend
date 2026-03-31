<script setup lang="ts">
import { ref } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { appendQueryToPath, buildQueryString, expandSceneQuery } from '@/app/core/utils/query-string';

const isResolving = ref(true);
const errorMessage = ref('');

function goToActivities() {
  uni.redirectTo({
    url: toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_LIST),
  });
}

onLoad((query = {}) => {
  const safeQuery = expandSceneQuery(query as Record<string, unknown>);
  const queryString = buildQueryString(safeQuery);

  if (!queryString) {
    isResolving.value = false;
    errorMessage.value = 'Invalid QR link. Missing attendance parameters.';
    return;
  }

  uni.redirectTo({
    url: appendQueryToPath(toPageUrl(APP_ROUTES.STUDENT_ATTENDANCE_CONFIRMATION), safeQuery),
  });
});
</script>

<template>
  <view class="ds-page-shell">
    <view class="ds-page-stack">
      <app-topbar
        title="Attendance Entry"
        roleLabel="Student"
        navRole="student"
        :backFallback="APP_ROUTES.STUDENT_ACTIVITY_LIST"
      />

      <section-label pulse>Attendance Entry</section-label>
      <text class="ds-title">Opening attendance flow</text>
      <text class="ds-subtitle">Parsing the shared link or QR parameters before the mark screen loads.</text>

      <app-card variant="elevated" padding="md">
        <view class="ds-page-stack">
          <up-loading-icon mode="circle" color="#0052FF" size="34" :show="isResolving" />
          <text class="ds-subtitle">{{ isResolving ? 'Processing attendance link…' : errorMessage }}</text>
          <app-button v-if="!isResolving && errorMessage" variant="secondary" size="md" :block="true" @click="goToActivities">
            Open activities
          </app-button>
        </view>
      </app-card>
    </view>

    <app-bottom-nav roleLabel="Student" navRole="student" />
  </view>
</template>
