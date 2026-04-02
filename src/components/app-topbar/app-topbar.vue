<script setup lang="ts">
import { computed } from 'vue';
import { getPresidentOrgId, getCurrentChromeRoute, resolveChromeBackRoute, buildChromeNavItems, resolveChromeRole, resolveVolunteerBaseHome } from '@/app/routes/navigation.chrome';
import type { ChromeNavRole } from '@/app/routes/navigation.chrome';
import { appendQueryToPath, parseQueryString } from '@/app/core/utils/query-string';
import { resolveRoleHomeRoute } from '@/app/routes/auth-flow.resolver';
import { APP_ROUTES, normalizeRoutePath, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';
import appLogo from '@/static/logo-blue.svg';

const props = withDefaults(
  defineProps<{
    title?: string
    roleLabel?: string
    navRole?: ChromeNavRole
    backFallback?: string
    showBack?: boolean
  }>(),
  {
    title: '',
    roleLabel: '',
    navRole: undefined,
    backFallback: '',
    showBack: true,
  },
);

const authStore = useAuthStore();
const currentRoute = getCurrentChromeRoute();
const chromeRole = computed(() => resolveChromeRole(props.roleLabel, props.navRole));
const navItems = computed(() =>
  buildChromeNavItems(chromeRole.value, {
    presidentOrgId: getPresidentOrgId(authStore.user.value),
    baseHomeRoute: resolveVolunteerBaseHome(authStore.user.value),
  }),
);

const canGoBack = computed(() => {
  if (!props.showBack) {
    return false;
  }

  const pages = getCurrentPages();
  return pages.length > 1
    || navItems.value.some((item) => item.matchRoutes.includes(currentRoute) && normalizeRoutePath(item.route) !== currentRoute);
});

const displayTitle = computed(() => props.title || props.roleLabel || 'Navigate');
const isUtilityMode = computed(() => !canGoBack.value);
const initials = computed(() => {
  const source = authStore.user.value?.name || authStore.user.value?.email || 'User';
  const parts = source.trim().split(/\s+/).filter(Boolean);

  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`.toUpperCase();
  }

  return source.slice(0, 2).toUpperCase();
});
const homeRoute = computed(() => {
  if (chromeRole.value === 'volunteer') {
    return navItems.value[0]?.route ?? toPageUrl(APP_ROUTES.STUDENT_HOME);
  }

  return toPageUrl(resolveRoleHomeRoute(authStore.effectiveRoleMode.value ?? 'STUDENT'));
});
const searchRoute = computed(() => {
  return navItems.value.find((item) => item.key === 'activities')?.route
    || navItems.value[1]?.route
    || homeRoute.value;
});

function goBack() {
  const pages = getCurrentPages();

  if (pages.length > 1) {
    uni.navigateBack({ delta: 1 });
    return;
  }

  uni.redirectTo({
    url: resolveChromeBackRoute(currentRoute, navItems.value, props.backFallback || undefined),
  });
}

function navigateTo(url: string) {
  if (!url || normalizeRoutePath(url) === currentRoute) {
    return;
  }

  uni.redirectTo({ url });
}

function goHome() {
  navigateTo(homeRoute.value);
}

function openSearch() {
  navigateTo(searchRoute.value);
}

function openProfile() {
  const actionLabels = ['Open dashboard'];
  const actionHandlers: Array<() => void> = [goHome];

  if (authStore.isPresident.value) {
    const nextMode = authStore.effectiveRoleMode.value === 'PRESIDENT' ? 'STUDENT' : 'PRESIDENT';
    actionLabels.push(`Switch to ${nextMode.toLowerCase()} view`);
    actionHandlers.push(() => {
      authStore.setRoleMode(nextMode);
      uni.reLaunch({ url: toPageUrl(resolveRoleHomeRoute(nextMode)) });
    });
  }

  actionLabels.push('Logout');
  actionHandlers.push(() => {
    authStore.logout();
    uni.reLaunch({ url: toPageUrl(APP_ROUTES.AUTH_LOGIN) });
  });

  uni.showActionSheet({
    itemList: actionLabels,
    success: ({ tapIndex }) => actionHandlers[tapIndex]?.(),
  });
}

function routeAttendance(query: Record<string, string>) {
  const target = appendQueryToPath(toPageUrl(APP_ROUTES.STUDENT_ATTENDANCE_ENTRY), query);
  uni.navigateTo({ url: target });
}

function routeActivity(activityId: string, invite = '') {
  const target = appendQueryToPath(toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_DETAIL), {
    id: activityId,
    invite,
  });

  uni.navigateTo({ url: target });
}

function handleScannedPayload(rawValue: string) {
  const value = rawValue.trim();
  if (!value) {
    return;
  }

  const normalized = value.replace(/^https?:\/\/[^/]+/i, '');
  const [path, rawQuery = ''] = normalized.split('?');
  const query = parseQueryString(rawQuery);

  if (path === '/attendance' || path === '/a' || query.token || query.t || query.k) {
    routeAttendance(query);
    return;
  }

  if (path === '/activity' && query.id) {
    routeActivity(query.id, query.invite ?? '');
    return;
  }

  const activityMatch = path.match(/^\/activities\/(\d+)(?:\/register)?$/);
  if (activityMatch?.[1]) {
    routeActivity(activityMatch[1], query.invite ?? '');
    return;
  }

  uni.showToast({
    title: 'QR code recognized, but no supported route was found.',
    icon: 'none',
  });
}

function openScanner() {
  uni.scanCode({
    scanType: ['qrCode'],
    success: (result) => {
      handleScannedPayload(String(result.result ?? ''));
    },
    fail: (error) => {
      if (String((error as { errMsg?: string })?.errMsg ?? '').includes('cancel')) {
        return;
      }

      uni.showToast({
        title: 'Unable to scan QR code.',
        icon: 'none',
      });
    },
  });
}
</script>

<template>
  <view class="app-topbar">
    <up-navbar
      title=""
      bgColor="rgba(250, 250, 250, 0.92)"
      :fixed="true"
      :placeholder="true"
      :border="false"
      height="68px"
      leftIcon=""
      @leftClick="goBack"
    >
      <template #left>
        <view v-if="!isUtilityMode" class="app-topbar__action" @click.stop="goBack">
          <up-icon name="arrow-left" size="18" color="var(--ds-foreground)" />
        </view>
        <view v-else class="app-topbar__placeholder" />
      </template>

      <template #center>
        <view v-if="isUtilityMode" class="app-topbar__utility-row">
          <view class="app-topbar__utility-left">
            <view class="app-topbar__brand" @click.stop="goHome">
              <image class="app-topbar__brand-logo" :src="appLogo" mode="aspectFit" />
            </view>
          </view>

          <view class="app-topbar__utility-middle">
            <view class="app-topbar__search" @click.stop="openSearch">
              <up-icon name="search" size="18" color="var(--ds-muted-foreground)" />
              <text class="app-topbar__search-text">Search activities, sessions, or teams</text>
            </view>
          </view>

          <view class="app-topbar__utility-right">
            <view class="app-topbar__utility" @click.stop="openScanner">
              <up-icon name="scan" size="18" color="var(--ds-foreground)" />
            </view>
            <view class="app-topbar__avatar" @click.stop="openProfile">
              <text class="app-topbar__avatar-text">{{ initials }}</text>
            </view>
          </view>
        </view>
        <text v-else class="app-topbar__title">{{ displayTitle }}</text>
      </template>

      <template #right>
        <view v-if="!isUtilityMode" class="app-topbar__actions">
          <view class="app-topbar__utility" @click.stop="openScanner">
            <up-icon name="scan" size="18" color="var(--ds-foreground)" />
          </view>
          <view class="app-topbar__avatar" @click.stop="openProfile">
            <text class="app-topbar__avatar-text">{{ initials }}</text>
          </view>
        </view>
        <view v-else class="app-topbar__placeholder" />
      </template>
    </up-navbar>
  </view>
</template>

<style scoped>
.app-topbar {
  padding-top: 10rpx;
  padding-bottom: 12rpx;
}

.app-topbar :deep(.u-navbar__content) {
  padding: 0 18rpx;
  box-sizing: border-box;
}

.app-topbar :deep(.u-navbar__content__left),
.app-topbar :deep(.u-navbar__content__right) {
  padding: 0;
}

.app-topbar :deep(.u-navbar__content__title) {
  max-width: 100%;
}

.app-topbar__utility-row {
  width: 100%;
  display: grid;
  grid-template-columns: 88rpx minmax(0, 1fr) 176rpx;
  align-items: center;
  gap: 14rpx;
  padding-top: 8rpx;
  padding-bottom: 8rpx;
  box-sizing: border-box;
}

.app-topbar__utility-left,
.app-topbar__utility-middle,
.app-topbar__utility-right {
  min-width: 0;
  display: flex;
  align-items: center;
}

.app-topbar__utility-left {
  justify-content: flex-start;
}

.app-topbar__utility-middle {
  justify-content: stretch;
}

.app-topbar__utility-right {
  justify-content: flex-end;
  gap: 12rpx;
}

.app-topbar__brand {
  width: 88rpx;
  height: 88rpx;
  display: flex;
  align-items: center;
  justify-content: center;
}

.app-topbar__placeholder {
  width: 1rpx;
  height: 1rpx;
}

.app-topbar__brand-logo {
  width: 64rpx;
  height: 64rpx;
  display: block;
}

.app-topbar__action {
  width: 88rpx;
  height: 88rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--ds-radius-pill);
  background: rgba(255, 255, 255, 0.88);
  border: 2rpx solid rgba(15, 23, 42, 0.06);
  box-shadow: var(--ds-shadow-sm);
}

.app-topbar__title {
  font-size: 30rpx;
  font-weight: 600;
  color: var(--ds-foreground);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.app-topbar__search {
  width: 100%;
  height: 80rpx;
  padding: 0 24rpx;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 14rpx;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  border: 2rpx solid rgba(15, 23, 42, 0.06);
  box-shadow: var(--ds-shadow-sm);
}

.app-topbar__search-text {
  flex: 1;
  font-size: 24rpx;
  color: var(--ds-muted-foreground);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.app-topbar__actions {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

.app-topbar__utility,
.app-topbar__avatar {
  width: 76rpx;
  height: 76rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  border: 2rpx solid rgba(15, 23, 42, 0.06);
  box-shadow: var(--ds-shadow-sm);
}

.app-topbar__avatar {
  background: linear-gradient(135deg, rgba(220, 38, 38, 0.14), rgba(248, 113, 113, 0.22));
  border-color: rgba(220, 38, 38, 0.18);
}

.app-topbar__avatar-text {
  font-size: 24rpx;
  font-weight: 700;
  color: var(--ds-accent);
}
</style>
