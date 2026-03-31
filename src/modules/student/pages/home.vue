<script setup lang="ts">
import { computed, ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { getActivities, getMyRegistrations } from '@/app/data/api/activities.api';
import type { ActivitySummary, ActivityType, RegistrationItem } from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';
import { formatDate } from '@/app/core/utils/formatters';

const authStore = useAuthStore();

const isLoading = ref(false);
const errorMessage = ref('');
const nearestRegistration = ref<RegistrationItem | null>(null);
const availableActivities = ref<ActivitySummary[]>([]);
const recentUpdates = ref<ActivitySummary[]>([]);

/**
 * Temporary mock content when backend returns empty.
 * Remove by deleting `USE_MOCK_WHEN_EMPTY` + `makeMockActivities()` + the fallback blocks in `loadHomeData()`.
 */
const USE_MOCK_WHEN_EMPTY = true;

const userName = computed(() => {
  const name = authStore.user.value?.name;
  if (name) return name.split(' ')[0] ?? name;
  return authStore.user.value?.student_profile?.student_id ?? 'Student';
});

const greeting = computed(() => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
});

function findNearestRegistration(items: RegistrationItem[]): RegistrationItem | null {
  const now = Date.now();
  return (
    items
      .filter((r) => r.status === 'REGISTERED' && r.activity_start_date)
      .sort((a, b) => Date.parse(a.activity_start_date ?? '') - Date.parse(b.activity_start_date ?? ''))
      .find((r) => {
        const end = r.activity_end_date ? Date.parse(r.activity_end_date) : null;
        return !end || end >= now;
      }) ?? null
  );
}

function typeAccent(type?: ActivityType | string | null): string {
  switch (type) {
    case 'COMPETITION': return '#DC2626';
    case 'WORKSHOP': return '#7C3AED';
    case 'SEMINAR': return '#059669';
    case 'VOLUNTEER': return '#D97706';
    default: return '#0052FF';
  }
}

function typeBg(type?: ActivityType | string | null): string {
  switch (type) {
    case 'COMPETITION': return 'rgba(220,38,38,0.10)';
    case 'WORKSHOP': return 'rgba(124,58,237,0.10)';
    case 'SEMINAR': return 'rgba(5,150,105,0.10)';
    case 'VOLUNTEER': return 'rgba(217,119,6,0.10)';
    default: return 'rgba(0,82,255,0.10)';
  }
}

function typeInitials(type?: ActivityType | string | null): string {
  switch (type) {
    case 'COMPETITION': return 'CP';
    case 'WORKSHOP': return 'WS';
    case 'SEMINAR': return 'SM';
    case 'VOLUNTEER': return 'VL';
    default: return 'GN';
  }
}

function typeLabel(type?: ActivityType | string | null): string {
  switch (type) {
    case 'COMPETITION': return 'Competition';
    case 'WORKSHOP': return 'Workshop';
    case 'SEMINAR': return 'Seminar';
    case 'VOLUNTEER': return 'Volunteer';
    default: return 'General';
  }
}

function makeMockActivities(): { available: ActivitySummary[]; updates: ActivitySummary[]; next: RegistrationItem } {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const toIso = (ms: number) => new Date(ms).toISOString();

  const available: ActivitySummary[] = [
    {
      id: 101,
      org_id: 1,
      created_by: 'system',
      title: 'Intro to Robotics Workshop',
      description: 'Hands-on session with sensors and Arduino basics.',
      category: 'Engineering',
      type: 'WORKSHOP',
      max_participants: 40,
      has_waitlist: true,
      waitlist_max: 20,
      registration_open: toIso(now - 5 * day),
      registration_close: toIso(now + 3 * day),
      start_date: toIso(now + 4 * day),
      end_date: toIso(now + 4 * day),
      status: 'PUBLISHED',
      created_at: toIso(now - 10 * day),
      updated_at: toIso(now - 2 * day),
      published_at: toIso(now - 8 * day),
      priority_departments: [],
      is_priority_activity: false,
      current_participants: 18,
    },
    {
      id: 102,
      org_id: 2,
      created_by: 'system',
      title: 'Programming Contest Tryouts',
      description: 'Team selection + warmup problems.',
      category: 'Computer Science',
      type: 'COMPETITION',
      max_participants: 120,
      has_waitlist: false,
      waitlist_max: null,
      registration_open: toIso(now - 2 * day),
      registration_close: toIso(now + 8 * day),
      start_date: toIso(now + 10 * day),
      end_date: toIso(now + 10 * day),
      status: 'PUBLISHED',
      created_at: toIso(now - 12 * day),
      updated_at: toIso(now - 1 * day),
      published_at: toIso(now - 10 * day),
      priority_departments: [],
      is_priority_activity: false,
      current_participants: 86,
    },
    {
      id: 103,
      org_id: 3,
      created_by: 'system',
      title: 'Research Seminar: AI in Healthcare',
      description: 'Guest speaker + Q&A.',
      category: 'Seminar',
      type: 'SEMINAR',
      max_participants: 80,
      has_waitlist: false,
      waitlist_max: null,
      registration_open: toIso(now - 1 * day),
      registration_close: toIso(now + 14 * day),
      start_date: toIso(now + 15 * day),
      end_date: toIso(now + 15 * day),
      status: 'PUBLISHED',
      created_at: toIso(now - 6 * day),
      updated_at: toIso(now - 1 * day),
      published_at: toIso(now - 5 * day),
      priority_departments: [],
      is_priority_activity: false,
      current_participants: 22,
    },
  ];

  const updates: ActivitySummary[] = [
    {
      id: 201,
      org_id: 4,
      created_by: 'system',
      title: 'Volunteer Day Wrap-up',
      description: 'Highlights, photos, and participation certificates.',
      category: 'Community',
      type: 'VOLUNTEER',
      max_participants: null,
      has_waitlist: false,
      waitlist_max: null,
      registration_open: null,
      registration_close: null,
      start_date: toIso(now - 20 * day),
      end_date: toIso(now - 20 * day),
      status: 'COMPLETED',
      created_at: toIso(now - 30 * day),
      updated_at: toIso(now - 19 * day),
      published_at: toIso(now - 28 * day),
      priority_departments: [],
      is_priority_activity: false,
      current_participants: 0,
    },
    {
      id: 202,
      org_id: 5,
      created_by: 'system',
      title: 'Workshop Recap: Public Speaking',
      description: 'Key takeaways and recommended resources.',
      category: 'Skills',
      type: 'WORKSHOP',
      max_participants: null,
      has_waitlist: false,
      waitlist_max: null,
      registration_open: null,
      registration_close: null,
      start_date: toIso(now - 9 * day),
      end_date: toIso(now - 9 * day),
      status: 'COMPLETED',
      created_at: toIso(now - 15 * day),
      updated_at: toIso(now - 8 * day),
      published_at: toIso(now - 14 * day),
      priority_departments: [],
      is_priority_activity: false,
      current_participants: 0,
    },
  ];

  const next: RegistrationItem = {
    id: 9001,
    activity_id: available[0]!.id,
    student_id: 0,
    status: 'REGISTERED',
    registered_at: toIso(now - 2 * day),
    withdrawn_at: null,
    cancelled_at: null,
    cancellation_reason: null,
    used_member_invite: false,
    activity_title: available[0]!.title,
    activity_status: 'PUBLISHED',
    activity_start_date: available[0]!.start_date,
    activity_end_date: available[0]!.end_date,
  };

  return { available, updates, next };
}

async function loadHomeData() {
  if (isLoading.value) return;
  isLoading.value = true;
  errorMessage.value = '';

  try {
    if (!authStore.user.value && authStore.isAuthenticated.value) {
      await authStore.hydrateSessionFromServer();
    }

    const [registrations, published, completed] = await Promise.all([
      getMyRegistrations(false),
      getActivities({ status: 'PUBLISHED', limit: 20 }),
      getActivities({ status: 'COMPLETED', limit: 8 }),
    ]);

    nearestRegistration.value = findNearestRegistration(registrations.registrations);
    availableActivities.value = published;
    recentUpdates.value = completed;

    if (
      USE_MOCK_WHEN_EMPTY
      && !nearestRegistration.value
      && availableActivities.value.length === 0
      && recentUpdates.value.length === 0
    ) {
      const mock = makeMockActivities();
      nearestRegistration.value = mock.next;
      availableActivities.value = mock.available;
      recentUpdates.value = mock.updates;
    }
  } catch (error) {
    if (USE_MOCK_WHEN_EMPTY) {
      const mock = makeMockActivities();
      nearestRegistration.value = mock.next;
      availableActivities.value = mock.available;
      recentUpdates.value = mock.updates;
      errorMessage.value = '';
    } else {
      errorMessage.value = error instanceof Error ? error.message : 'Failed to load home.';
    }
  } finally {
    isLoading.value = false;
  }
}

function openActivity(activityId: number) {
  uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_DETAIL)}?id=${activityId}` });
}

function openActivityList() {
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.STUDENT_ACTIVITY_LIST) });
}

function openProgressList() {
  uni.redirectTo({ url: toPageUrl(APP_ROUTES.STUDENT_PROGRESS_LIST) });
}

onShow(() => {
  void loadHomeData();
});
</script>

<template>
  <view class="sh-home">
    <app-topbar title="Home" roleLabel="Student" navRole="student" :showBack="false" />

    <!-- ── Greeting ──────────────────────────────────────────── -->
    <view class="sh-home__greeting">
      <text class="sh-home__greeting-label">{{ greeting }},</text>
      <text class="sh-home__greeting-name">{{ userName }}</text>
      <view v-if="authStore.user.value?.student_profile" class="sh-home__greeting-meta">
        <view class="sh-home__greeting-pill">
          <text class="sh-home__greeting-pill-text">
            {{ authStore.user.value.student_profile.department }} · Year {{ authStore.user.value.student_profile.year }}
          </text>
        </view>
      </view>
    </view>

    <!-- Error -->
    <view v-if="errorMessage" class="sh-home__padded">
      <state-banner tone="danger" title="Unable to load" :message="errorMessage" />
    </view>

    <!-- ── Section 1: Next Registered Activity ──────────────── -->
    <view class="sh-home__padded sh-home__padded--section">
      <view v-if="isLoading && !nearestRegistration" class="sh-home__next-skeleton" />

      <!-- Hero card -->
      <view
        v-else-if="nearestRegistration"
        class="sh-home__next-card"
        hover-class="sh-home__next-card--pressed"
        :hover-stay-time="80"
        @click="openActivity(nearestRegistration.activity_id)"
      >
        <!-- Layered background -->
        <view class="sh-home__next-bg" />
        <!-- Decorative rings -->
        <view class="sh-home__next-ring sh-home__next-ring--outer" />
        <view class="sh-home__next-ring sh-home__next-ring--inner" />

        <view class="sh-home__next-inner">
          <!-- Top label row -->
          <view class="sh-home__next-top-row">
            <view class="sh-home__next-label-chip">
              <up-icon name="checkmark" size="11" color="rgba(255,255,255,0.8)" />
              <text class="sh-home__next-label-text">Next Activity</text>
            </view>
          </view>

          <!-- Title -->
          <text class="sh-home__next-title">
            {{ nearestRegistration.activity_title ?? 'Activity' }}
          </text>

          <!-- Date row -->
          <view class="sh-home__next-date-row">
            <up-icon name="calendar" size="13" color="rgba(255,255,255,0.55)" />
            <text class="sh-home__next-date-text">
              {{ formatDate(nearestRegistration.activity_start_date) }}
            </text>
            <view v-if="nearestRegistration.activity_end_date" class="sh-home__next-date-sep" />
            <text v-if="nearestRegistration.activity_end_date" class="sh-home__next-date-text">
              {{ formatDate(nearestRegistration.activity_end_date) }}
            </text>
          </view>

          <!-- CTA button -->
          <view class="sh-home__next-cta-btn">
            <text class="sh-home__next-cta-text">View details</text>
            <up-icon name="arrow-right" size="13" color="#0052FF" />
          </view>
        </view>
      </view>

      <!-- Empty state -->
      <view v-else class="sh-home__next-empty">
        <view class="sh-home__next-empty-icon-wrap">
          <up-icon name="clock" size="22" color="var(--ds-accent)" />
        </view>
        <view class="sh-home__next-empty-body">
          <text class="sh-home__next-empty-title">No upcoming activities</text>
          <text class="sh-home__next-empty-hint">Register for activities to track them here</text>
        </view>
        <view class="sh-home__next-empty-btn" @click="openActivityList">
          <text class="sh-home__next-empty-btn-text">Browse</text>
          <up-icon name="arrow-right" size="12" color="var(--ds-accent)" />
        </view>
      </view>
    </view>

    <!-- ── Section 2: Available Activities ──────────────────── -->
    <view class="sh-home__browse-section">
      <view class="sh-home__section-hd sh-home__section-hd--padded">
        <view class="sh-home__section-hd-left">
          <view class="sh-home__section-dot" />
          <text class="sh-home__section-title">Available Activities</text>
        </view>
        <view class="sh-home__see-all" @click="openActivityList">
          <text class="sh-home__see-all-text">See all</text>
          <up-icon name="arrow-right" size="11" color="var(--ds-accent)" />
        </view>
      </view>

      <!-- Skeletons -->
      <view v-if="isLoading && !availableActivities.length" class="sh-home__activity-scroll">
        <view class="sh-home__activity-list">
          <view v-for="n in 3" :key="n" class="sh-home__card-skeleton" />
        </view>
      </view>

      <scroll-view
        v-else
        scroll-x
        class="sh-home__activity-scroll"
        :show-scrollbar="false"
      >
        <view class="sh-home__activity-list">
          <view
            v-for="activity in availableActivities"
            :key="activity.id"
            class="sh-home__act-card"
            hover-class="sh-home__act-card--pressed"
            :hover-stay-time="80"
            @click="openActivity(activity.id)"
          >
            <!-- Color top strip -->
            <view
              class="sh-home__act-strip"
              :style="`background: ${typeAccent(activity.type)};`"
            />
            <view class="sh-home__act-body">
              <!-- Badge -->
              <view
                class="sh-home__act-badge"
                :style="`background: ${typeBg(activity.type)};`"
              >
                <text
                  class="sh-home__act-badge-text"
                  :style="`color: ${typeAccent(activity.type)};`"
                >{{ typeInitials(activity.type) }}</text>
              </view>

              <text class="sh-home__act-name">{{ activity.title }}</text>

              <view class="sh-home__act-footer">
                <view class="sh-home__act-date-row">
                  <up-icon name="calendar" size="11" color="var(--ds-muted-foreground)" />
                  <text class="sh-home__act-date">{{ formatDate(activity.start_date) }}</text>
                </view>
                <view v-if="activity.max_participants" class="sh-home__act-cap">
                  <view
                    class="sh-home__act-cap-dot"
                    :style="`background: ${activity.current_participants >= (activity.max_participants ?? 0) ? '#DC2626' : '#22C55E'}`"
                  />
                  <text class="sh-home__act-cap-text">
                    {{ activity.current_participants }}/{{ activity.max_participants }}
                  </text>
                </view>
              </view>
            </view>
          </view>

          <!-- Empty -->
          <view v-if="!availableActivities.length" class="sh-home__act-empty">
            <view class="sh-home__empty-disc">
              <up-icon name="list" size="20" color="var(--ds-accent)" />
            </view>
            <text class="sh-home__act-empty-title">No activities yet</text>
            <text class="sh-home__act-empty-hint">Check back soon</text>
          </view>
        </view>
      </scroll-view>
    </view>

    <!-- ── Section 3: Recent Updates ────────────────────────── -->
    <view class="sh-home__padded sh-home__padded--section sh-home__padded--last">
      <view class="sh-home__section-hd">
        <view class="sh-home__section-hd-left">
          <view class="sh-home__section-dot" />
          <text class="sh-home__section-title">Recent Updates</text>
        </view>
        <view class="sh-home__see-all" @click="openProgressList">
          <text class="sh-home__see-all-text">See all</text>
          <up-icon name="arrow-right" size="11" color="var(--ds-accent)" />
        </view>
      </view>

      <view class="sh-home__updates-list">
        <view
          v-for="update in recentUpdates"
          :key="update.id"
          class="sh-home__upd-card"
          hover-class="sh-home__upd-card--pressed"
          :hover-stay-time="80"
          @click="openActivity(update.id)"
        >
          <!-- Faint type-color wash -->
          <view
            class="sh-home__upd-wash"
            :style="`background: ${typeAccent(update.type)};`"
          />
          <view class="sh-home__upd-inner">
            <view class="sh-home__upd-top-row">
              <view
                class="sh-home__upd-type-chip"
                :style="`background: ${typeBg(update.type)};`"
              >
                <text
                  class="sh-home__upd-type-text"
                  :style="`color: ${typeAccent(update.type)};`"
                >{{ typeLabel(update.type) }}</text>
              </view>
              <text class="sh-home__upd-date">{{ formatDate(update.end_date) }}</text>
            </view>

            <text class="sh-home__upd-title">{{ update.title }}</text>

            <text v-if="update.description" class="sh-home__upd-desc">
              {{ update.description }}
            </text>
            <text v-else class="sh-home__upd-desc sh-home__upd-desc--muted">
              Activity completed — tap to view summary
            </text>

            <view class="sh-home__upd-footer">
              <text class="sh-home__upd-read-label">Read summary</text>
              <up-icon name="arrow-right" size="11" color="var(--ds-muted-foreground)" />
            </view>
          </view>
        </view>

        <!-- Empty -->
        <view v-if="!isLoading && !recentUpdates.length" class="sh-home__upd-empty">
          <view class="sh-home__empty-disc">
            <up-icon name="bell" size="20" color="var(--ds-accent)" />
          </view>
          <view class="sh-home__upd-empty-text">
            <text class="sh-home__upd-empty-title">No updates yet</text>
            <text class="sh-home__upd-empty-hint">Post-event summaries will appear here once activities are completed</text>
          </view>
        </view>
      </view>
    </view>

    <app-bottom-nav roleLabel="Student" navRole="student" />
  </view>
</template>

<style scoped>
/* ── Page Shell ───────────────────────────────────────────── */
.sh-home {
  min-height: 100vh;
  background: var(--ds-background);
  padding-bottom: 140rpx;
  box-sizing: border-box;
}

/* ── Greeting ─────────────────────────────────────────────── */
.sh-home__greeting {
  padding: 28rpx 28rpx 32rpx;
  display: flex;
  flex-direction: column;
  gap: 2rpx;
}

.sh-home__greeting-label {
  font-size: 26rpx;
  color: var(--ds-muted-foreground);
  font-family: var(--ds-font-body);
  letter-spacing: 0.01em;
}

.sh-home__greeting-name {
  font-size: 58rpx;
  font-weight: 700;
  font-family: var(--ds-font-display);
  color: var(--ds-foreground);
  line-height: 1.08;
}

.sh-home__greeting-meta {
  margin-top: 16rpx;
}

.sh-home__greeting-pill {
  display: inline-flex;
  align-self: flex-start;
  background: rgba(0, 82, 255, 0.06);
  border: 1rpx solid rgba(0, 82, 255, 0.16);
  border-radius: var(--ds-radius-pill);
  padding: 9rpx 22rpx;
}

.sh-home__greeting-pill-text {
  font-size: 23rpx;
  font-weight: 500;
  color: var(--ds-accent);
  letter-spacing: 0.01em;
}

/* ── Layout Utilities ─────────────────────────────────────── */
.sh-home__padded {
  padding-left: 28rpx;
  padding-right: 28rpx;
}

.sh-home__padded--section {
  margin-bottom: 52rpx;
}

.sh-home__padded--last {
  margin-bottom: 0;
}

/* ── Section Header ───────────────────────────────────────── */
.sh-home__section-hd {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 22rpx;
}

.sh-home__section-hd--padded {
  padding-left: 28rpx;
  padding-right: 28rpx;
}

.sh-home__section-hd-left {
  display: flex;
  align-items: center;
  gap: 12rpx;
}

/* Small accent dot before section titles */
.sh-home__section-dot {
  width: 8rpx;
  height: 8rpx;
  border-radius: 50%;
  background: var(--ds-accent);
  flex-shrink: 0;
}

.sh-home__section-title {
  font-size: 33rpx;
  font-weight: 700;
  font-family: var(--ds-font-display);
  color: var(--ds-foreground);
}

.sh-home__see-all {
  display: flex;
  align-items: center;
  gap: 5rpx;
  padding: 9rpx 18rpx;
  border-radius: var(--ds-radius-pill);
  border: 1rpx solid rgba(0, 82, 255, 0.22);
  background: rgba(0, 82, 255, 0.05);
}

.sh-home__see-all-text {
  font-size: 23rpx;
  font-weight: 600;
  color: var(--ds-accent);
}

/* ── Next Activity Hero Card ──────────────────────────────── */
.sh-home__next-skeleton {
  height: 300rpx;
  border-radius: 28rpx;
  background: linear-gradient(90deg, var(--ds-muted) 25%, #e8edf5 50%, var(--ds-muted) 75%);
}

.sh-home__next-card {
  position: relative;
  border-radius: 28rpx;
  overflow: hidden;
  min-height: 290rpx;
  /* rich accent shadow */
  box-shadow:
    0 2rpx 4rpx rgba(0, 0, 0, 0.06),
    0 12rpx 40rpx rgba(0, 60, 200, 0.32);
}

.sh-home__next-card--pressed {
  opacity: 0.88;
}

/* Very dark navy → slightly lighter at bottom-right */
.sh-home__next-bg {
  position: absolute;
  inset: 0;
  background: linear-gradient(145deg, #061426 0%, #092050 55%, #0A2D7A 100%);
}

/* Decorative rings — purely visual, positioned top-right */
.sh-home__next-ring {
  position: absolute;
  border-radius: 50%;
  border: 2rpx solid rgba(255, 255, 255, 0.07);
}

.sh-home__next-ring--outer {
  width: 360rpx;
  height: 360rpx;
  top: -120rpx;
  right: -100rpx;
}

.sh-home__next-ring--inner {
  width: 220rpx;
  height: 220rpx;
  top: -60rpx;
  right: -40rpx;
  border-color: rgba(255, 255, 255, 0.10);
}

.sh-home__next-inner {
  position: relative;
  z-index: 1;
  padding: 40rpx 40rpx 36rpx;
  display: flex;
  flex-direction: column;
}

.sh-home__next-top-row {
  margin-bottom: 22rpx;
}

/* Compact chip: checkmark + "NEXT ACTIVITY" text */
.sh-home__next-label-chip {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  background: rgba(255, 255, 255, 0.10);
  border: 1rpx solid rgba(255, 255, 255, 0.18);
  border-radius: var(--ds-radius-pill);
  padding: 8rpx 20rpx;
  align-self: flex-start;
}

.sh-home__next-label-text {
  font-size: 19rpx;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.82);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.sh-home__next-title {
  font-size: 44rpx;
  font-weight: 700;
  font-family: var(--ds-font-display);
  color: #ffffff;
  line-height: 1.18;
  margin-bottom: 22rpx;
  display: block;
}

.sh-home__next-date-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
  margin-bottom: 28rpx;
}

.sh-home__next-date-sep {
  width: 20rpx;
  height: 2rpx;
  background: rgba(255, 255, 255, 0.25);
  flex-shrink: 0;
}

.sh-home__next-date-text {
  font-size: 25rpx;
  color: rgba(255, 255, 255, 0.60);
}

/* White pill CTA — looks intentionally tappable */
.sh-home__next-cta-btn {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  align-self: flex-start;
  background: #ffffff;
  border-radius: var(--ds-radius-pill);
  padding: 14rpx 28rpx;
}

.sh-home__next-cta-text {
  font-size: 25rpx;
  font-weight: 600;
  color: #0052FF;
}

/* ── Next Activity Empty State ────────────────────────────── */
.sh-home__next-empty {
  background: var(--ds-card);
  border: 1rpx solid var(--ds-border);
  border-radius: 24rpx;
  padding: 36rpx 32rpx;
  display: flex;
  align-items: center;
  gap: 20rpx;
  justify-content: space-between;
  box-shadow: var(--ds-shadow-sm);
}

.sh-home__next-empty-icon-wrap {
  width: 78rpx;
  height: 78rpx;
  border-radius: var(--ds-radius-lg);
  background: rgba(0, 82, 255, 0.07);
  border: 1rpx solid rgba(0, 82, 255, 0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.sh-home__next-empty-body {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  flex: 1;
  min-width: 0;
}

.sh-home__next-empty-title {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--ds-foreground);
  display: block;
}

.sh-home__next-empty-hint {
  font-size: 23rpx;
  color: var(--ds-muted-foreground);
  display: block;
  line-height: 1.4;
}

.sh-home__next-empty-btn {
  display: flex;
  align-items: center;
  gap: 6rpx;
  flex-shrink: 0;
  padding: 11rpx 22rpx;
  background: rgba(0, 82, 255, 0.06);
  border: 1rpx solid rgba(0, 82, 255, 0.18);
  border-radius: var(--ds-radius-pill);
}

.sh-home__next-empty-btn-text {
  font-size: 24rpx;
  font-weight: 600;
  color: var(--ds-accent);
}

/* ── Available Activities (horizontal scroll) ─────────────── */
.sh-home__browse-section {
  margin-bottom: 52rpx;
}

.sh-home__activity-scroll {
  width: 100%;
}

.sh-home__activity-list {
  display: flex;
  flex-direction: row;
  gap: 16rpx;
  padding: 4rpx 28rpx 16rpx;
  box-sizing: border-box;
}

/* ── Activity Card ────────────────────────────────────────── */
.sh-home__act-card {
  flex-shrink: 0;
  width: 256rpx;
  background: var(--ds-card);
  border: 1rpx solid var(--ds-border);
  border-radius: 24rpx;
  overflow: hidden;
  box-shadow:
    0 1rpx 2rpx rgba(0, 0, 0, 0.04),
    0 4rpx 12rpx rgba(0, 0, 0, 0.06);
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
}

.sh-home__act-card--pressed {
  opacity: 0.75;
}

/* 5rpx colored top strip */
.sh-home__act-strip {
  height: 5rpx;
  width: 100%;
  flex-shrink: 0;
}

.sh-home__act-body {
  padding: 24rpx 22rpx 22rpx;
  display: flex;
  flex-direction: column;
  gap: 14rpx;
  flex: 1;
}

/* Square badge: big initials in type color */
.sh-home__act-badge {
  width: 60rpx;
  height: 60rpx;
  border-radius: 14rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.sh-home__act-badge-text {
  font-size: 22rpx;
  font-weight: 800;
  letter-spacing: 0.02em;
}

.sh-home__act-name {
  font-size: 27rpx;
  font-weight: 600;
  color: var(--ds-foreground);
  line-height: 1.32;
  flex: 1;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.sh-home__act-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: auto;
  padding-top: 14rpx;
  border-top: 1rpx solid var(--ds-border);
}

.sh-home__act-date-row {
  display: flex;
  align-items: center;
  gap: 6rpx;
}

.sh-home__act-date {
  font-size: 21rpx;
  color: var(--ds-muted-foreground);
}

.sh-home__act-cap {
  display: flex;
  align-items: center;
  gap: 6rpx;
}

.sh-home__act-cap-dot {
  width: 10rpx;
  height: 10rpx;
  border-radius: 50%;
  flex-shrink: 0;
}

.sh-home__act-cap-text {
  font-size: 21rpx;
  color: var(--ds-muted-foreground);
}

/* ── Activity skeleton ────────────────────────────────────── */
.sh-home__card-skeleton {
  flex-shrink: 0;
  width: 256rpx;
  height: 250rpx;
  background: linear-gradient(90deg, var(--ds-muted) 25%, #e8edf5 50%, var(--ds-muted) 75%);
  border-radius: 24rpx;
}

/* ── Activity browse empty card ───────────────────────────── */
.sh-home__act-empty {
  flex-shrink: 0;
  width: 256rpx;
  background: var(--ds-card);
  border: 1rpx dashed var(--ds-border);
  border-radius: 24rpx;
  padding: 44rpx 24rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14rpx;
  box-sizing: border-box;
}

.sh-home__act-empty-title {
  font-size: 26rpx;
  font-weight: 600;
  color: var(--ds-foreground);
  display: block;
  text-align: center;
}

.sh-home__act-empty-hint {
  font-size: 22rpx;
  color: var(--ds-muted-foreground);
  display: block;
  text-align: center;
  line-height: 1.4;
}

/* ── Recent Updates ───────────────────────────────────────── */
.sh-home__updates-list {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

/* ── Update Card ──────────────────────────────────────────── */
.sh-home__upd-card {
  position: relative;
  background: var(--ds-card);
  border: 1rpx solid var(--ds-border);
  border-radius: 24rpx;
  overflow: hidden;
  box-shadow:
    0 1rpx 2rpx rgba(0, 0, 0, 0.04),
    0 4rpx 12rpx rgba(0, 0, 0, 0.05);
}

.sh-home__upd-card--pressed {
  opacity: 0.75;
}

/* Very faint type-color wash — top 6rpx strip of solid color */
.sh-home__upd-wash {
  height: 4rpx;
  width: 100%;
}

.sh-home__upd-inner {
  padding: 22rpx 26rpx 22rpx;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.sh-home__upd-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.sh-home__upd-type-chip {
  padding: 5rpx 16rpx;
  border-radius: var(--ds-radius-pill);
}

.sh-home__upd-type-text {
  font-size: 19rpx;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.sh-home__upd-date {
  font-size: 22rpx;
  color: var(--ds-muted-foreground);
}

.sh-home__upd-title {
  font-size: 30rpx;
  font-weight: 700;
  color: var(--ds-foreground);
  line-height: 1.28;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.sh-home__upd-desc {
  font-size: 24rpx;
  color: var(--ds-foreground);
  line-height: 1.55;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.sh-home__upd-desc--muted {
  color: var(--ds-muted-foreground);
}

/* "Read summary →" footer row */
.sh-home__upd-footer {
  display: flex;
  align-items: center;
  gap: 6rpx;
  padding-top: 12rpx;
  border-top: 1rpx solid var(--ds-border);
  margin-top: 2rpx;
}

.sh-home__upd-read-label {
  font-size: 22rpx;
  font-weight: 500;
  color: var(--ds-muted-foreground);
}

/* ── Recent Updates empty ─────────────────────────────────── */
.sh-home__upd-empty {
  background: var(--ds-card);
  border: 1rpx dashed var(--ds-border);
  border-radius: 24rpx;
  padding: 40rpx 32rpx;
  display: flex;
  align-items: center;
  gap: 20rpx;
}

.sh-home__upd-empty-text {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
}

.sh-home__upd-empty-title {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--ds-foreground);
  display: block;
}

.sh-home__upd-empty-hint {
  font-size: 22rpx;
  color: var(--ds-muted-foreground);
  display: block;
  line-height: 1.45;
}

/* ── Shared icon disc (empty states) ──────────────────────── */
.sh-home__empty-disc {
  width: 72rpx;
  height: 72rpx;
  border-radius: 999px;
  background: rgba(0, 82, 255, 0.07);
  border: 1rpx solid rgba(0, 82, 255, 0.14);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
</style>
