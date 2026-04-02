<script setup lang="ts">
import { computed, ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import {
  getActivities,
  getActivityDetailForStudent,
  getActivityParticipants,
  getMyRegistrations,
} from '@/app/data/api/activities.api';
import type {
  ActivityDetailWithStatus,
  ActivitySummary,
  ActivityType,
  PublicParticipant,
  RegistrationItem,
} from '@/app/data/models/activity.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { useAuthStore } from '@/app/store/auth.store';
import { formatDate } from '@/app/core/utils/formatters';
import homeHeroLogo from '@/static/org-logo.png';

const authStore = useAuthStore();

const isLoading = ref(false);
const errorMessage = ref('');
const nearestRegistration = ref<RegistrationItem | null>(null);
const nearestActivityDetail = ref<ActivityDetailWithStatus | null>(null);
const nearestParticipants = ref<PublicParticipant[]>([]);
const nearestParticipantCount = ref(0);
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

const nearestActivitySummary = computed(() => (
  availableActivities.value.find((activity) => activity.id === nearestRegistration.value?.activity_id) ?? null
));

const nearestHeroType = computed<ActivityType>(() => (
  nearestActivityDetail.value?.type
  ?? nearestActivitySummary.value?.type
  ?? 'GENERAL'
));

const nearestHeroSession = computed(() => {
  const sessions = nearestActivityDetail.value?.sessions ?? [];
  if (!sessions.length) {
    return null;
  }

  const now = Date.now();
  const sortedSessions = [...sessions].sort((a, b) => (
    parseSessionMoment(a.session_date, a.start_time) - parseSessionMoment(b.session_date, b.start_time)
  ));

  return sortedSessions.find((session) => (
    parseSessionMoment(session.session_date, session.end_time) >= now
  )) ?? sortedSessions[0] ?? null;
});

const nearestHeroLocation = computed(() => (
  nearestHeroSession.value?.location?.trim() || 'Location details soon'
));

const nearestHeroTime = computed(() => {
  if (nearestHeroSession.value) {
    return formatHeroTimeRange(nearestHeroSession.value.start_time, nearestHeroSession.value.end_time);
  }

  return formatHeroTimeRange(
    nearestRegistration.value?.activity_start_date,
    nearestRegistration.value?.activity_end_date,
  );
});

const nearestHeroSessionLabel = computed(() => (
  nearestHeroSession.value
    ? `Session ${nearestHeroSession.value.session_number}`
    : 'Session 1'
));

const nearestHeroStatus = computed(() => {
  const now = Date.now();
  const start = Date.parse(nearestRegistration.value?.activity_start_date ?? '');
  const end = Date.parse(nearestRegistration.value?.activity_end_date ?? '');

  if (!Number.isNaN(start) && !Number.isNaN(end) && start <= now && end >= now) {
    return 'On Going';
  }

  if (!Number.isNaN(start) && start > now) {
    return 'Upcoming';
  }

  if (!Number.isNaN(end) && end < now) {
    return 'Completed';
  }

  return 'Registered';
});

const nearestHeroStatusClass = computed(() => {
  switch (nearestHeroStatus.value) {
    case 'On Going':
      return 'sh-home__next-status-chip--ongoing';
    case 'Completed':
      return 'sh-home__next-status-chip--completed';
    default:
      return 'sh-home__next-status-chip--upcoming';
  }
});

const nearestHeroParticipantBubbles = computed(() => {
  const bubbleColors = ['#C0131D', '#6759D7', '#A30E8B', '#2CAB1B'];
  const preview = nearestParticipants.value.slice(0, 4).map((participant, index) => ({
    key: `${participant.student_name}-${index}`,
    label: getNameInitials(participant.student_name),
    bg: bubbleColors[index % bubbleColors.length] ?? bubbleColors[0]!,
  }));

  if (preview.length || nearestParticipantCount.value > 0) {
    return {
      items: preview,
      overflow: Math.max(nearestParticipantCount.value - preview.length, 0),
    };
  }

  const fallbackItems = (nearestRegistration.value?.activity_title ?? '')
    .split(/\s+/)
    .filter((word) => word.length > 2)
    .slice(-4)
    .map((word, index) => ({
      key: `fallback-${word}-${index}`,
      label: word[0]!.toUpperCase(),
      bg: bubbleColors[index % bubbleColors.length] ?? bubbleColors[0]!,
    }));

  return {
    items: fallbackItems,
    overflow: 0,
  };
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
    default: return '#DC2626';
  }
}

function typeBg(type?: ActivityType | string | null): string {
  switch (type) {
    case 'COMPETITION': return 'rgba(220,38,38,0.10)';
    case 'WORKSHOP': return 'rgba(124,58,237,0.10)';
    case 'SEMINAR': return 'rgba(5,150,105,0.10)';
    case 'VOLUNTEER': return 'rgba(217,119,6,0.10)';
    default: return 'rgba(220, 38, 38, 0.10)';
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

function parseSessionMoment(date?: string | null, time?: string | null): number {
  if (!date) {
    return Number.NaN;
  }

  const combined = time ? `${date}T${time}` : date;
  return Date.parse(combined);
}

function formatHeroTimeValue(value?: string | null): string {
  if (!value) {
    return 'TBD';
  }

  const hhmm = value.trim().match(/^(\d{1,2}):(\d{2})/);
  if (hhmm) {
    return `${hhmm[1]!.padStart(2, '0')}:${hhmm[2]}`;
  }

  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    return value;
  }

  return new Date(parsed).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatHeroTimeRange(start?: string | null, end?: string | null): string {
  const startText = formatHeroTimeValue(start);
  const endText = end ? formatHeroTimeValue(end) : '';

  if (startText === 'TBD' && !endText) {
    return 'Time TBD';
  }

  return endText ? `${startText} - ${endText}` : startText;
}

function getNameInitials(name?: string | null): string {
  const words = (name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (!words.length) {
    return '?';
  }

  if (words.length === 1) {
    return words[0]!.slice(0, 2).toUpperCase();
  }

  return `${words[0]![0]}${words[words.length - 1]![0]}`.toUpperCase();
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

async function loadNearestActivityHero(activityId: number) {
  const [detailResult, participantsResult] = await Promise.allSettled([
    getActivityDetailForStudent(activityId),
    getActivityParticipants(activityId),
  ]);

  if (detailResult.status === 'fulfilled') {
    nearestActivityDetail.value = detailResult.value;
  }

  if (participantsResult.status === 'fulfilled') {
    nearestParticipants.value = participantsResult.value.participants;
    nearestParticipantCount.value = participantsResult.value.participant_count;
  }
}

async function loadHomeData() {
  if (isLoading.value) return;
  isLoading.value = true;
  errorMessage.value = '';
  nearestActivityDetail.value = null;
  nearestParticipants.value = [];
  nearestParticipantCount.value = 0;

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

    if (nearestRegistration.value?.activity_id) {
      await loadNearestActivityHero(nearestRegistration.value.activity_id);
    }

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
        <view class="sh-home__next-bg" />

        <view class="sh-home__next-inner">
          <view :class="['sh-home__next-status-chip', nearestHeroStatusClass]">
            <up-icon name="clock" size="14" color="#FFFFFF" />
            <text class="sh-home__next-status-text">{{ nearestHeroStatus }}</text>
          </view>

          <view class="sh-home__next-header">
            <view class="sh-home__next-symbol">
              <image class="sh-home__next-logo" :src="homeHeroLogo" mode="aspectFit" />
            </view>

            <view class="sh-home__next-copy">
              <text class="sh-home__next-title">
                {{ nearestRegistration.activity_title ?? 'Activity' }}
              </text>

              <view class="sh-home__next-meta-row">
                <view class="sh-home__next-meta-pill">
                  <up-icon name="map" size="16" color="rgba(255,255,255,0.88)" />
                  <text class="sh-home__next-meta-text">{{ nearestHeroLocation }}</text>
                </view>
                <view class="sh-home__next-meta-pill">
                  <up-icon name="clock" size="16" color="rgba(255,255,255,0.88)" />
                  <text class="sh-home__next-meta-text">{{ nearestHeroTime }}</text>
                </view>
              </view>
            </view>
          </view>

          <view class="sh-home__next-footer">
            <view class="sh-home__next-session-block">
              <text class="sh-home__next-session-label">{{ nearestHeroSessionLabel }}</text>
            </view>

            <view class="sh-home__next-participants">
              <view
                v-if="nearestHeroParticipantBubbles.overflow"
                class="sh-home__next-bubble sh-home__next-bubble--count"
              >
                <text class="sh-home__next-bubble-text">+{{ nearestHeroParticipantBubbles.overflow }}</text>
              </view>
              <view
                v-for="bubble in nearestHeroParticipantBubbles.items"
                :key="bubble.key"
                class="sh-home__next-bubble"
                :style="`background: ${bubble.bg};`"
              >
                <text class="sh-home__next-bubble-text">{{ bubble.label }}</text>
              </view>
            </view>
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
            <view
              class="sh-home__act-strip"
              :style="`background: ${typeAccent(activity.type)};`"
            />

            <view class="sh-home__act-body">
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

              <view class="sh-home__act-divider" />

              <view class="sh-home__act-footer">
                <view class="sh-home__act-meta">
                  <up-icon name="calendar" size="10" color="var(--ds-muted-foreground)" />
                  <text class="sh-home__act-date">{{ formatDate(activity.start_date) }}</text>
                </view>

                <view v-if="activity.max_participants" class="sh-home__act-meta">
                  <view
                    class="sh-home__act-cap-dot"
                    :style="`background: ${activity.current_participants >= (activity.max_participants ?? 0) ? '#DC2626' : '#22C55E'}`"
                  />
                  <text class="sh-home__act-cap-text">
                    {{ activity.current_participants }}/{{ activity.max_participants }}
                  </text>
                </view>

                <view v-else class="sh-home__act-meta">
                  <view class="sh-home__act-cap-dot sh-home__act-cap-dot--muted" />
                  <text class="sh-home__act-cap-text">Open</text>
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
  background: rgba(220, 38, 38, 0.06);
  border: 1rpx solid rgba(220, 38, 38, 0.16);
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
  border: 1rpx solid rgba(220, 38, 38, 0.22);
  background: rgba(220, 38, 38, 0.05);
}

.sh-home__see-all-text {
  font-size: 23rpx;
  font-weight: 600;
  color: var(--ds-accent);
}

/* ── Next Activity Hero Card ──────────────────────────────── */
.sh-home__next-skeleton {
  height: 336rpx;
  border-radius: 34rpx;
  background: linear-gradient(90deg, var(--ds-muted) 25%, #e8edf5 50%, var(--ds-muted) 75%);
}

.sh-home__next-card {
  position: relative;
  border-radius: 34rpx;
  overflow: hidden;
  min-height: 350rpx;
  box-shadow:
    0 2rpx 4rpx rgba(0, 0, 0, 0.06),
    0 20rpx 56rpx rgba(0, 72, 190, 0.28);
}

.sh-home__next-card--pressed {
  opacity: 0.92;
}

.sh-home__next-bg {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at right top, rgba(125, 163, 255, 0.24) 0%, rgba(125, 163, 255, 0) 42%),
    linear-gradient(115deg, #31409E 0%, #4152D7 54%, #5167FF 100%);
}

.sh-home__next-inner {
  position: relative;
  z-index: 1;
  padding: 34rpx 30rpx 30rpx;
  display: flex;
  flex-direction: column;
  min-height: 350rpx;
  box-sizing: border-box;
}

.sh-home__next-header {
  display: flex;
  align-items: flex-start;
  gap: 22rpx;
  padding-right: 186rpx;
}

.sh-home__next-symbol {
  width: 108rpx;
  height: 108rpx;
  border-radius: 32rpx;
  background: rgba(255, 255, 255, 0.98);
  box-shadow: 0 12rpx 24rpx rgba(19, 31, 102, 0.16);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-top: 4rpx;
}

.sh-home__next-logo {
  width: 68rpx;
  height: 68rpx;
}

.sh-home__next-copy {
  flex: 1;
  min-width: 0;
  padding-top: 6rpx;
}

.sh-home__next-title {
  font-size: 36rpx;
  font-weight: 800;
  font-family: var(--ds-font-body);
  color: #ffffff;
  line-height: 1.02;
  letter-spacing: -0.035em;
  margin-bottom: 12rpx;
  display: block;
}

.sh-home__next-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8rpx 14rpx;
}

.sh-home__next-meta-pill {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  max-width: 100%;
}

.sh-home__next-meta-text {
  font-size: 17rpx;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.76);
  max-width: 220rpx;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sh-home__next-status-chip {
  position: absolute;
  top: 30rpx;
  right: 30rpx;
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  border-radius: var(--ds-radius-pill);
  padding: 8rpx 16rpx;
  border: 2rpx solid rgba(255, 255, 255, 0.14);
  background: rgba(24, 150, 0, 0.96);
  box-shadow: 0 10rpx 22rpx rgba(20, 75, 31, 0.26);
  flex-shrink: 0;
}

.sh-home__next-status-chip--upcoming {
  background: rgba(24, 150, 0, 0.96);
  box-shadow: 0 10rpx 22rpx rgba(20, 75, 31, 0.26);
}

.sh-home__next-status-chip--completed {
  background: rgba(100, 116, 139, 0.84);
  box-shadow: 0 10rpx 22rpx rgba(71, 85, 105, 0.24);
}

.sh-home__next-status-text {
  font-size: 14rpx;
  font-weight: 700;
  color: #FFFFFF;
}

.sh-home__next-footer {
  margin-top: auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24rpx;
}

.sh-home__next-session-block {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.sh-home__next-session-label {
  font-size: 20rpx;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.80);
  display: block;
}

.sh-home__next-participants {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  margin-left: auto;
  padding-left: 32rpx;
  flex-shrink: 0;
}

.sh-home__next-bubble {
  width: 56rpx;
  height: 56rpx;
  border-radius: 50%;
  border: 4rpx solid rgba(255, 255, 255, 0.92);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-left: -12rpx;
  box-shadow: 0 8rpx 18rpx rgba(15, 23, 42, 0.22);
  background: rgba(255, 255, 255, 0.22);
}

.sh-home__next-bubble--count {
  width: 62rpx;
  background: #8B8B8B;
}

.sh-home__next-bubble-text {
  font-size: 13rpx;
  font-weight: 800;
  color: #FFFFFF;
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
  background: rgba(220, 38, 38, 0.07);
  border: 1rpx solid rgba(220, 38, 38, 0.12);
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
  background: rgba(220, 38, 38, 0.06);
  border: 1rpx solid rgba(220, 38, 38, 0.18);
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
  gap: 18rpx;
  padding: 4rpx 28rpx 16rpx;
  box-sizing: border-box;
}

/* ── Activity Card ────────────────────────────────────────── */
.sh-home__act-card {
  flex-shrink: 0;
  width: 276rpx;
  min-height: 306rpx;
  background: #FFFFFF;
  border: 1rpx solid rgba(203, 213, 225, 0.75);
  border-radius: 28rpx;
  overflow: hidden;
  box-shadow:
    0 2rpx 6rpx rgba(15, 23, 42, 0.06),
    0 12rpx 28rpx rgba(15, 23, 42, 0.08);
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
}

.sh-home__act-card--pressed {
  opacity: 0.88;
}

.sh-home__act-strip {
  height: 7rpx;
  width: 100%;
  flex-shrink: 0;
}

.sh-home__act-body {
  padding: 28rpx 24rpx 22rpx;
  display: flex;
  flex-direction: column;
  flex: 1;
}

.sh-home__act-badge {
  width: 66rpx;
  height: 66rpx;
  border-radius: 18rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  margin-bottom: 22rpx;
}

.sh-home__act-badge-text {
  font-size: 28rpx;
  font-weight: 800;
  letter-spacing: 0.01em;
}

.sh-home__act-name {
  font-size: 29rpx;
  font-weight: 700;
  color: #1E293B;
  line-height: 1.22;
  flex: 1;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 108rpx;
  margin-bottom: 18rpx;
}

.sh-home__act-divider {
  height: 1rpx;
  background: rgba(203, 213, 225, 0.9);
  margin-top: auto;
}

.sh-home__act-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
  padding-top: 16rpx;
}

.sh-home__act-meta {
  display: flex;
  align-items: center;
  gap: 6rpx;
  min-width: 0;
}

.sh-home__act-date {
  font-size: 19rpx;
  font-weight: 500;
  color: #64748B;
  white-space: nowrap;
}

.sh-home__act-cap-dot {
  width: 10rpx;
  height: 10rpx;
  border-radius: 50%;
  flex-shrink: 0;
}

.sh-home__act-cap-dot--muted {
  background: #94A3B8;
}

.sh-home__act-cap-text {
  font-size: 19rpx;
  font-weight: 500;
  color: #64748B;
  white-space: nowrap;
}

/* ── Activity skeleton ────────────────────────────────────── */
.sh-home__card-skeleton {
  flex-shrink: 0;
  width: 276rpx;
  height: 306rpx;
  background: linear-gradient(90deg, var(--ds-muted) 25%, #e8edf5 50%, var(--ds-muted) 75%);
  border-radius: 28rpx;
}

/* ── Activity browse empty card ───────────────────────────── */
.sh-home__act-empty {
  flex-shrink: 0;
  width: 276rpx;
  background: var(--ds-card);
  border: 1rpx dashed var(--ds-border);
  border-radius: 28rpx;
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
  background: rgba(220, 38, 38, 0.07);
  border: 1rpx solid rgba(220, 38, 38, 0.14);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
</style>
