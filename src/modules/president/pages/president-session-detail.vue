<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app';
import { ref } from 'vue';
import {
    activateAttendanceWindow,
    createAttendanceWindow,
    deactivateAttendanceWindow,
    deleteAttendanceWindow,
    extendAttendanceWindow,
    getSessionWindows,
} from '@/app/data/api/president.api';
import type { AttendanceWindow } from '@/app/data/models/president.models';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import {
    bounceOutOfPresidentArea,
    handlePresidentApiError,
    usePresidentOrg,
} from '../composables/use-president-org';

const { load } = usePresidentOrg();
const windows = ref<AttendanceWindow[]>([]);

let sessionId = 0;
let activityId = 0;

async function refresh() {
    try {
        windows.value = await getSessionWindows(sessionId);
    } catch (error) {
        if (!handlePresidentApiError(error)) {
            uni.showToast({ title: 'Failed to load windows', icon: 'none' });
        }
    }
}

async function mutate(action: () => Promise<void>) {
    try {
        await action();
        await refresh();
    } catch (error) {
        if (!handlePresidentApiError(error)) {
            uni.showToast({ title: 'Action failed', icon: 'none' });
        }
    }
}

function addWindow() {
    void mutate(async () => {
        await createAttendanceWindow(sessionId, {
            is_live: true,
            duration_minutes: 30,
            attendance_mode: 'VOLUNTEER',
        });
    });
}

function extendWindow(window: AttendanceWindow) {
    uni.showModal({
        title: 'Extend window',
        editable: true,
        placeholderText: 'Additional minutes (1-120)',
        content: '30',
        success: (result) => {
            if (!result.confirm) return;
            const minutes = Number(result.content);
            if (!Number.isFinite(minutes) || minutes < 1 || minutes > 120) {
                uni.showToast({ title: 'Enter 1-120 minutes', icon: 'none' });
                return;
            }
            void mutate(() => extendAttendanceWindow(window.id, minutes));
        },
    });
}

function confirmDelete(window: AttendanceWindow) {
    uni.showModal({
        title: 'Delete window?',
        content: 'This cannot be undone.',
        success: (result) => {
            if (result.confirm) {
                void mutate(() => deleteAttendanceWindow(window.id));
            }
        },
    });
}

function goRoster() {
    uni.navigateTo({
        url: `${toPageUrl(APP_ROUTES.PRESIDENT_ROSTER)}?activityId=${activityId}`,
    });
}

function goStats() {
    uni.navigateTo({
        url: `${toPageUrl(APP_ROUTES.PRESIDENT_SESSION_STATS)}?activityId=${activityId}&sessionId=${sessionId}`,
    });
}

function goShift() {
    uni.navigateTo({ url: `${toPageUrl(APP_ROUTES.VOLUNTEER_SHIFT)}?sessionId=${sessionId}` });
}

onLoad(async (query) => {
    sessionId = Number(query?.sessionId);
    activityId = Number(query?.activityId);
    if (!await load()) {
        bounceOutOfPresidentArea();
        return;
    }
    await refresh();
});
</script>

<template>
    <view class="page">
        <text class="title">Session {{ sessionId }}</text>

        <view class="links">
            <up-button type="primary" @click="addWindow">Add window</up-button>
            <up-button :plain="true" @click="goRoster">Roster</up-button>
            <up-button :plain="true" @click="goStats">Stats</up-button>
        </view>

        <up-empty v-if="!windows.length" mode="list" text="No attendance windows" />

        <view v-for="windowItem in windows" :key="windowItem.id" class="card">
            <view class="row">
                <text class="section">Window {{ windowItem.window_number }}</text>
                <text class="tag">{{ windowItem.is_active ? 'Active' : 'Inactive' }}</text>
            </view>
            <text class="muted">
                {{ windowItem.opens_at }} → {{ windowItem.closes_at || 'Open ended' }}
            </text>
            <view class="actions">
                <up-button
                    size="small"
                    type="primary"
                    @click="mutate(() => windowItem.is_active
                        ? deactivateAttendanceWindow(windowItem.id)
                        : activateAttendanceWindow(windowItem.id))"
                >
                    {{ windowItem.is_active ? 'Deactivate' : 'Activate' }}
                </up-button>
                <up-button size="small" :plain="true" @click="extendWindow(windowItem)">
                    Extend
                </up-button>
                <up-button size="small" :plain="true" @click="goShift">
                    Show QR
                </up-button>
                <up-button size="small" type="error" :plain="true" @click="confirmDelete(windowItem)">
                    Delete
                </up-button>
            </view>
        </view>

    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.page { min-height: 100vh; background: $background; padding: 32rpx; display: flex; flex-direction: column; gap: 20rpx; }
.title { font-size: 38rpx; font-weight: 800; }
.links, .actions, .row { display: flex; gap: 12rpx; align-items: center; }
.card { background: #fff; border-radius: $radius-xl; padding: 24rpx; display: flex; flex-direction: column; gap: 14rpx; }
.row { justify-content: space-between; }
.section { font-weight: 700; font-size: 30rpx; }
.tag { color: $primary; }
.muted { color: $text-secondary; font-size: 22rpx; }
</style>
