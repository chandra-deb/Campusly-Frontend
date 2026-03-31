<script setup lang="ts">
import { computed } from 'vue';
import { getPresidentOrgId, getCurrentChromeRoute, buildChromeNavItems, isChromeTopLevelRoute, resolveChromeRole, resolveVolunteerBaseHome } from '@/app/routes/navigation.chrome';
import type { ChromeIconName, ChromeNavRole } from '@/app/routes/navigation.chrome';
import { normalizeRoutePath } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';

const props = withDefaults(
  defineProps<{
    roleLabel?: string
    navRole?: ChromeNavRole
  }>(),
  {
    roleLabel: '',
    navRole: undefined,
  },
);

const authStore = useAuthStore();
const currentRoute = getCurrentChromeRoute();
const chromeRole = computed(() => resolveChromeRole(props.roleLabel, props.navRole));
const items = computed(() =>
  buildChromeNavItems(chromeRole.value, {
    presidentOrgId: getPresidentOrgId(authStore.user.value),
    baseHomeRoute: resolveVolunteerBaseHome(authStore.user.value),
  }),
);

const iconMap: Record<ChromeIconName, { inactive: string; active: string }> = {
  home: { inactive: 'home', active: 'home-fill' },
  compass: { inactive: 'grid', active: 'grid-fill' },
  stack: { inactive: 'list-dot', active: 'list-dot' },
  spark: { inactive: 'star', active: 'star-fill' },
  briefcase: { inactive: 'bag', active: 'bag-fill' },
  plus: { inactive: 'plus-circle', active: 'plus-circle-fill' },
  users: { inactive: 'account', active: 'account-fill' },
  shield: { inactive: 'calendar', active: 'calendar-fill' },
};

function isActive(matchRoutes: string[]): boolean {
  return matchRoutes.includes(currentRoute);
}

function navigateTo(route: string) {
  if (normalizeRoutePath(route) === currentRoute) {
    return;
  }

  if (isChromeTopLevelRoute(currentRoute, items.value)) {
    uni.redirectTo({ url: route });
    return;
  }

  uni.redirectTo({ url: route });
}

function handleTabChange(name: string | number) {
  navigateTo(items.value.find((item) => item.key === String(name))?.route || '');
}
</script>

<template>
  <view class="app-bottom-nav">
    <up-tabbar
      :value="items.find((item) => isActive(item.matchRoutes))?.key || items[0]?.key"
      :fixed="true"
      :placeholder="true"
      :safeAreaInsetBottom="true"
      :border="false"
      activeColor="var(--ds-accent)"
      inactiveColor="var(--ds-muted-foreground)"
      backgroundColor="rgba(255,255,255,0.95)"
      customStyle="left: 20rpx; right: 20rpx; bottom: 20rpx; width: auto; border-radius: 40rpx; box-shadow: 0 22rpx 44rpx rgba(15,23,42,0.12); border: 2rpx solid rgba(15,23,42,0.06); overflow: hidden;"
      @change="handleTabChange"
    >
      <up-tabbar-item
        v-for="item in items"
        :key="item.key"
        :name="item.key"
      >
        <template #inactive-icon>
          <view class="app-bottom-nav__icon-wrap">
            <up-icon :name="iconMap[item.icon].inactive" size="20" color="var(--ds-muted-foreground)" />
          </view>
        </template>
        <template #active-icon>
          <view class="app-bottom-nav__icon-wrap app-bottom-nav__icon-wrap--active">
            <up-icon :name="iconMap[item.icon].active" size="20" color="var(--ds-accent)" />
          </view>
        </template>
        <template #text>
          <text class="app-bottom-nav__label" :class="{ 'app-bottom-nav__label--active': isActive(item.matchRoutes) }">
            {{ item.label }}
          </text>
        </template>
      </up-tabbar-item>
    </up-tabbar>
  </view>
</template>

<style scoped>
.app-bottom-nav :deep(.u-tabbar__content__item-wrapper) {
  height: 116rpx;
}

.app-bottom-nav :deep(.u-safe-bottom) {
  background: rgba(255, 255, 255, 0.95);
}

.app-bottom-nav__icon-wrap {
  width: 64rpx;
  height: 64rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 22rpx;
  background: rgba(255, 255, 255, 0.72);
}

.app-bottom-nav__icon-wrap--active {
  background: rgba(255, 255, 255, 0.96);
  box-shadow: var(--ds-shadow-accent);
}

.app-bottom-nav__label {
  max-width: 100%;
  font-size: 20rpx;
  font-weight: 600;
  color: var(--ds-muted-foreground);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.app-bottom-nav__label--active {
  color: var(--ds-accent);
}
</style>
