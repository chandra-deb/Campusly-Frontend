<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app';
import { ref } from 'vue';
import UQRCode from 'uqrcodejs';
import {
    activateAttendanceWindow,
    createAttendanceWindow,
    deactivateAttendanceWindow,
    deleteAttendanceWindow,
    extendAttendanceWindow,
    getSessionWindows,
} from '@/app/data/api/president.api';
import type { AttendanceWindow } from '@/app/data/models/president.models';
import {
    buildStandardAttendanceLink,
    resolveQrBaseUrl,
} from '@/app/core/utils/attendance-links';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import {
    bounceOutOfPresidentArea,
    handlePresidentApiError,
    usePresidentOrg,
} from '../composables/use-president-org';

const QR_SIZE = 260;

const { load } = usePresidentOrg();
const windows = ref<AttendanceWindow[]>([]);
const qrModules = ref<UQRCodeModule[][]>([]);
const qrUrl = ref('');
const enlarged = ref(false);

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

function publicBaseUrl(): string {
    const configured = (import.meta.env.VITE_ATTENDANCE_PUBLIC_BASE_URL as string | undefined) ?? '';
    return resolveQrBaseUrl(
        configured,
        typeof window === 'undefined' ? '' : window.location.origin,
    );
}

function renderQr(window: AttendanceWindow) {
    qrUrl.value = buildStandardAttendanceLink(publicBaseUrl(), window.qr_token);
    try {
        const qr = new UQRCode();
        qr.data = qrUrl.value;
        qr.size = QR_SIZE;
        qr.margin = 2;
        qr.foregroundColor = '#1A1A2E';
        qr.backgroundColor = '#FFFFFF';
        qr.make();
        qrModules.value = qr.modules;
    } catch {
        qrModules.value = [];
        uni.showToast({ title: 'QR failed to render', icon: 'none' });
    }
}

function addWindow() {
    void mutate(async () => {
        await createAttendanceWindow(sessionId, {
            is_live: true,
            duration_minutes: 30,
            attendance_mode: 'STATIC_QR',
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
                <up-button size="small" :plain="true" @click="renderQr(windowItem)">
                    Show QR
                </up-button>
                <up-button size="small" type="error" :plain="true" @click="confirmDelete(windowItem)">
                    Delete
                </up-button>
            </view>
        </view>

        <view v-if="qrModules.length" class="qr-card" @click="enlarged = true">
            <view class="qr-grid">
                <view v-for="(row, rowIndex) in qrModules" :key="rowIndex" class="qr-row">
                    <view
                        v-for="(module, moduleIndex) in row"
                        :key="`${rowIndex}-${moduleIndex}`"
                        class="qr-cell"
                        :class="{ 'qr-cell-dark': module.isBlack }"
                    />
                </view>
            </view>
            <text class="muted">Tap to enlarge · public attendance link</text>
        </view>

        <view v-if="enlarged && qrModules.length" class="qr-overlay" @click="enlarged = false">
            <view class="qr-overlay-card" @click.stop>
                <view class="qr-grid qr-grid-large">
                    <view v-for="(row, rowIndex) in qrModules" :key="rowIndex" class="qr-row">
                        <view
                            v-for="(module, moduleIndex) in row"
                            :key="`${rowIndex}-${moduleIndex}`"
                            class="qr-cell"
                            :class="{ 'qr-cell-dark': module.isBlack }"
                        />
                    </view>
                </view>
                <text class="muted">Tap outside to close</text>
            </view>
        </view>
    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.page { min-height: 100vh; background: $background; padding: 32rpx; display: flex; flex-direction: column; gap: 20rpx; }
.title { font-size: 38rpx; font-weight: 800; }
.links, .actions, .row { display: flex; gap: 12rpx; align-items: center; }
.card, .qr-card { background: #fff; border-radius: $radius-xl; padding: 24rpx; display: flex; flex-direction: column; gap: 14rpx; }
.row { justify-content: space-between; }
.section { font-weight: 700; font-size: 30rpx; }
.tag { color: $primary; }
.muted { color: $text-secondary; font-size: 22rpx; }
.qr-card { align-items: center; }
.qr-grid { display: flex; flex-direction: column; background: #fff; padding: 12rpx; }
.qr-row { display: flex; height: 8rpx; }
.qr-cell { width: 8rpx; height: 8rpx; background: #fff; }
.qr-cell-dark { background: #1a1a2e; }
.qr-overlay { position: fixed; inset: 0; z-index: 10; background: rgba(0, 0, 0, .82); display: flex; align-items: center; justify-content: center; }
.qr-overlay-card { background: #fff; padding: 30rpx; border-radius: 24rpx; display: flex; flex-direction: column; align-items: center; gap: 18rpx; }
.qr-grid-large .qr-row { height: 16rpx; }
.qr-grid-large .qr-cell { width: 16rpx; height: 16rpx; }
</style>
