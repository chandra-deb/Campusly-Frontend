<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app';
import { ApiError } from '@/app/data/api/http.client';
import {
    closeSpecialCheckWindow,
    getSpecialCheckWindow,
    getSpecialChecks,
    openSpecialCheckWindow,
} from '@/app/data/api/special-checks.api';
import {
    extractSpecialCheckMessage,
    windowPhase,
    type SpecialCheckWindow,
    type SpecialChecksList,
    type SpecialCheckWindowPhase,
} from '@/app/data/models/special-check.models';

const activityId = ref<number | null>(null);
const specialCheckWindow = ref<SpecialCheckWindow | null>(null);
const checks = ref<SpecialChecksList | null>(null);
const isLoading = ref(true);
const errorMessage = ref('');
const isActioning = ref(false);
let loadSequence = 0;
let disposed = false;

/**
 * Window lifecycle phase: 'never' (backend id 0 sentinel) | 'open' | 'closed'.
 * Derived from the most recent window (or the never-opened synthetic state).
 */
const phase = computed((): SpecialCheckWindowPhase => (specialCheckWindow.value ? windowPhase(specialCheckWindow.value) : 'never'));

const marks = computed(() => checks.value?.checks ?? []);
const activityTitle = computed(() => checks.value?.activityTitle || 'Special Check');
const totalMarked = computed(() => specialCheckWindow.value?.totalMarked ?? marks.value.length);

const pillLabel = computed(() =>
    phase.value === 'open' ? 'Open' : phase.value === 'closed' ? 'Closed' : 'Never opened',
);
const pillClass = computed((): string => {
    if (phase.value === 'open') {
        return 'window-pill window-pill-open';
    }
    if (phase.value === 'closed') {
        return 'window-pill window-pill-closed';
    }
    return 'window-pill window-pill-never';
});

function parseNumberParam(query: Record<string, unknown>, key: string): number | null {
    const value = query[key];
    let raw: string | number | undefined;
    if (typeof value === 'string') {
        raw = value;
    } else if (typeof value === 'number') {
        raw = value;
    } else if (Array.isArray(value) && typeof value[0] === 'string') {
        raw = value[0];
    }
    if (raw === undefined) {
        return null;
    }
    const parsed = Number.parseInt(String(raw), 10);
    return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Loads the window state + marks list in parallel. Shared by `onLoad`,
 * `onPullDownRefresh` and every open/close action refresh — no auto-polling.
 */
async function loadAll(): Promise<void> {
    if (disposed) return;
    const sequence = ++loadSequence;
    if (!activityId.value) {
        errorMessage.value = 'Missing activity id.';
        isLoading.value = false;
        return;
    }
    isLoading.value = true;
    errorMessage.value = '';
    try {
        const [currentWindow, list] = await Promise.all([
            getSpecialCheckWindow(activityId.value),
            getSpecialChecks(activityId.value),
        ]);
        if (disposed || sequence !== loadSequence) return;
        specialCheckWindow.value = currentWindow;
        checks.value = list;
    } catch (error) {
        if (disposed || sequence !== loadSequence) return;
        errorMessage.value =
            error instanceof ApiError
                ? extractSpecialCheckMessage(error.data)
                : error instanceof Error
                  ? error.message
                  : 'Unable to load Special Check right now.';
    } finally {
        if (!disposed && sequence === loadSequence) isLoading.value = false;
    }
}

function handlePullDownRefresh(): void {
    void loadAll().finally(() => {
        uni.stopPullDownRefresh();
    });
}

async function openWindow(): Promise<void> {
    if (disposed || isActioning.value) {
        return;
    }
    isActioning.value = true;
    try {
        await openSpecialCheckWindow(activityId.value ?? 0);
        if (disposed) return;
        await loadAll();
    } catch (error) {
        if (disposed) return;
        if (error instanceof ApiError && error.statusCode === 409) {
            // A window is already open for this activity — just refresh state.
            uni.showToast({ title: 'A special check window is already open', icon: 'none' });
            await loadAll();
            return;
        }
        errorMessage.value =
            error instanceof ApiError
                ? extractSpecialCheckMessage(error.data)
                : error instanceof Error
                  ? error.message
                  : 'Unable to open Special Check right now.';
    } finally {
        if (!disposed) isActioning.value = false;
    }
}

function requestClose(): void {
    if (disposed || isActioning.value) {
        return;
    }
    uni.showModal({
        title: 'Close Special Check?',
        content: 'This invalidates all student QR codes immediately. Marks are kept.',
        success: (result) => {
            if (result.confirm) {
                void confirmClose();
            }
        },
    });
}

async function confirmClose(): Promise<void> {
    if (disposed || isActioning.value) {
        return;
    }
    isActioning.value = true;
    try {
        await closeSpecialCheckWindow(activityId.value ?? 0);
        if (disposed) return;
        await loadAll();
    } catch (error) {
        if (disposed) return;
        if (error instanceof ApiError && error.statusCode === 400) {
            // Nothing to close — refresh state and surface the server message.
            await loadAll();
            uni.showToast({ title: extractSpecialCheckMessage(error.data), icon: 'none' });
            return;
        }
        errorMessage.value =
            error instanceof ApiError
                ? extractSpecialCheckMessage(error.data)
                : error instanceof Error
                  ? error.message
                  : 'Unable to close Special Check right now.';
    } finally {
        if (!disposed) isActioning.value = false;
    }
}

function formatMarkedAt(value: string): string {
    if (!value) {
        return '';
    }
    const parsed = Date.parse(value);
    if (!Number.isFinite(parsed)) {
        return value;
    }
    const date = new Date(parsed);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function markInitials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) {
        return '?';
    }
    if (parts.length > 1) {
        return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
}

onLoad(async (query = {}) => {
    activityId.value = parseNumberParam(query as Record<string, unknown>, 'activityId');
    if (!activityId.value) {
        errorMessage.value = 'Missing activity id.';
        isLoading.value = false;
        return;
    }
    await loadAll();
});

onPullDownRefresh(handlePullDownRefresh);
onUnmounted(() => {
    disposed = true;
    loadSequence += 1;
});
</script>

<template>
    <view class="president-special-checks-page">
        <!-- LOADING -->
        <view v-if="isLoading" class="state-card loading-card">
            <view class="loading-row">
                <view class="spinner" />
                <text class="loading-text">Checking Special Check…</text>
            </view>
        </view>

        <!-- ERROR -->
        <view v-else-if="errorMessage && !specialCheckWindow" class="state-card error-card">
            <text class="state-title">Special Check Unavailable</text>
            <text class="error-box-text">{{ errorMessage }}</text>
            <up-button type="primary" size="small" @click="loadAll()">Try again</up-button>
        </view>

        <!-- READY -->
        <template v-else>
            <view class="content-wrap">
                <view class="page-header">
                    <view class="page-header-copy">
                        <text class="page-title">Special Check</text>
                        <text class="page-subtitle">{{ activityTitle }}</text>
                    </view>
                </view>

                <view v-if="errorMessage" class="error-box">
                    <text class="error-box-text">{{ errorMessage }}</text>
                </view>

                <!-- WINDOW STATUS CARD -->
                <view class="window-card">
                    <view class="window-card-head">
                        <text class="window-card-title">Window status</text>
                    </view>
                    <view class="window-pill" :class="pillClass">
                        <text class="window-pill-text">{{ pillLabel }}</text>
                    </view>
                    <view class="window-rows">
                        <view v-if="phase !== 'never'" class="window-row">
                            <text class="window-label">Opened at</text>
                            <text class="window-value">{{ formatMarkedAt(specialCheckWindow?.openedAt ?? '') }}</text>
                        </view>
                        <view v-if="phase !== 'never'" class="window-row">
                            <text class="window-label">Opened by</text>
                            <text class="window-value">{{ specialCheckWindow?.openedByUserId || '—' }}</text>
                        </view>
                        <view v-if="phase !== 'never'" class="window-row">
                            <text class="window-label">Closed at</text>
                            <text class="window-value">{{ specialCheckWindow?.closedAt ? formatMarkedAt(specialCheckWindow.closedAt) : '—' }}</text>
                        </view>
                        <view class="window-row">
                            <text class="window-label">Marked</text>
                            <text class="window-value">{{ totalMarked }}</text>
                        </view>
                    </view>
                    <text class="window-explainer">An organizer-only flag for this activity</text>
                    <view class="window-actions">
                        <up-button
                            v-if="phase === 'open'"
                            type="error"
                            size="large"
                            :disabled="isActioning"
                            @click="requestClose"
                        >
                            Close Special Check
                        </up-button>
                        <up-button
                            v-else
                            type="primary"
                            size="large"
                            :disabled="isActioning"
                            @click="openWindow"
                        >
                            Open Special Check
                        </up-button>
                    </view>
                </view>

                <!-- MARKS LIST -->
                <view class="marks-card">
                    <text class="section-title">Marked students ({{ marks.length }})</text>
                    <view v-if="marks.length" class="marks-list">
                        <view v-for="check in marks" :key="check.specialCheckId" class="mark-row">
                            <view class="mark-avatar">{{ markInitials(check.name) }}</view>
                            <view class="mark-copy">
                                <view class="mark-name-row">
                                    <text class="mark-name">{{ check.name }}</text>
                                    <text v-if="!check.isValid" class="mark-invalid-tag">invalid</text>
                                </view>
                                <text class="mark-meta">{{ check.universityId }}</text>
                                <text class="mark-meta">{{ check.department }} · Year {{ check.year }}</text>
                                <text class="mark-meta">
                                    Marked {{ formatMarkedAt(check.markedAt) }} by {{ check.markedByName || 'Unknown' }}
                                </text>
                            </view>
                            <view class="mark-method" :class="{ 'mark-method-qr': check.method === 'QR_SCAN' }">
                                {{ check.method }}
                            </view>
                        </view>
                    </view>
                    <view v-else class="marks-empty">
                        <text class="marks-empty-title">No students marked yet</text>
                        <text class="marks-empty-subtitle">Open the Special Check window to start flagging students.</text>
                    </view>
                </view>
            </view>
        </template>
    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.president-special-checks-page {
    min-height: 100vh;
    background: $background;
    padding: $spacing-lg $container-margin calc($spacing-lg + env(safe-area-inset-bottom));
    box-sizing: border-box;
}

.content-wrap {
    display: flex;
    flex-direction: column;
    gap: $spacing-sm;
}

.page-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: $spacing-sm;
}

.page-header-copy {
    min-width: 0;
}

.page-title {
    display: block;
    font-size: $h2-size;
    font-weight: $h2-weight;
    color: $text-primary;
}

.page-subtitle {
    display: block;
    margin-top: 2px;
    font-size: $body-md-size;
    color: $text-secondary;
}

.state-card {
    background: $card;
    border-radius: $radius-lg;
    padding: $spacing-lg;
    box-shadow: $shadow-ambient;
    display: flex;
    flex-direction: column;
    gap: $spacing-sm;
}

.loading-row {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    padding: $spacing-md 0;
}

.spinner {
    width: 28px;
    height: 28px;
    border: 3px solid rgba(0, 0, 0, 0.12);
    border-top-color: $primary;
    border-radius: 50%;
    animation: special-check-spin 1s linear infinite;
}

.loading-text {
    font-size: $body-md-size;
    color: $text-secondary;
}

.error-card {
    background: $card;
    border-radius: $radius-lg;
    padding: $spacing-lg;
    box-shadow: $shadow-ambient;
    display: flex;
    flex-direction: column;
    gap: $spacing-sm;
}

.state-title {
    display: block;
    font-size: $h3-size;
    font-weight: $h3-weight;
    color: $text-primary;
}

.error-box {
    background: #fef2f2;
    border-radius: $radius-md;
    padding: $spacing-md;
}

.error-box-text {
    display: block;
    font-size: $body-md-size;
    color: #b91c1c;
    line-height: 1.5;
}

.window-card {
    background: $surface;
    border-radius: $radius-lg;
    padding: $spacing-lg;
    box-shadow: $shadow-ambient;
    display: flex;
    flex-direction: column;
    gap: $spacing-sm;
}

.window-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.window-card-title {
    display: block;
    font-size: $h3-size;
    font-weight: $h3-weight;
    color: $text-primary;
}

.window-pill {
    align-self: flex-start;
    background: #f2f2f2;
    border-radius: $radius-full;
    padding: 6rpx 20rpx;
}

.window-pill-open {
    background: rgba(76, 175, 80, 0.12);
}

.window-pill-open .window-pill-text {
    color: $success;
}

.window-pill-closed {
    background: #f2f2f2;
}

.window-pill-closed .window-pill-text {
    color: $text-secondary;
}

.window-pill-never {
    background: rgba($primary, 0.08);
}

.window-pill-never .window-pill-text {
    color: $primary-dark;
}

.window-pill-text {
    display: block;
    font-size: $label-bold-size;
    font-weight: $label-bold-weight;
    color: $text-primary;
}

.window-rows {
    display: flex;
    flex-direction: column;
}

.window-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: $spacing-sm;
    padding: $spacing-xs 0;
    border-bottom: 1px solid $divider;
}

.window-row:last-child {
    border-bottom: none;
}

.window-label {
    display: block;
    font-size: $body-md-size;
    color: $text-secondary;
}

.window-value {
    display: block;
    font-size: $body-md-size;
    font-weight: 600;
    color: $text-primary;
}

.window-explainer {
    display: block;
    font-size: $label-sm-size;
    color: $text-hint;
    text-align: center;
}

.window-actions {
    padding-top: $spacing-sm;
}

.window-actions :deep(up-button) {
    display: block;
    width: 100%;
}

.marks-card {
    background: $surface;
    border-radius: $radius-lg;
    padding: $spacing-lg;
    box-shadow: $shadow-ambient;
    display: flex;
    flex-direction: column;
    gap: $spacing-sm;
}

.section-title {
    display: block;
    font-size: $h3-size;
    font-weight: $h3-weight;
    color: $text-primary;
    line-height: $h3-line;
}

.marks-list {
    display: flex;
    flex-direction: column;
}

.mark-row {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    padding: $spacing-sm 0;
    border-bottom: 1px solid $divider;
}

.mark-row:last-child {
    border-bottom: none;
}

.mark-avatar {
    width: 48rpx;
    height: 48rpx;
    border-radius: $radius-full;
    background: rgba($primary, 0.1);
    color: $primary;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    font-size: $body-md-size;
    font-weight: $h3-weight;
}

.mark-copy {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2rpx;
}

.mark-name-row {
    display: flex;
    align-items: center;
    gap: $spacing-xs;
}

.mark-name {
    flex: 1;
    min-width: 0;
    display: block;
    font-size: $body-md-size;
    font-weight: 600;
    color: $text-primary;
}

.mark-invalid-tag {
    flex-shrink: 0;
    font-size: $label-sm-size;
    font-weight: $label-bold-weight;
    color: $warning;
    background: rgba($warning, 0.1);
    border-radius: $radius-full;
    padding: 2rpx 10rpx;
}

.mark-meta {
    display: block;
    font-size: $label-sm-size;
    color: $text-secondary;
}

.mark-method {
    flex-shrink: 0;
    align-self: flex-start;
    background: rgba($primary, 0.08);
    border-radius: $radius-full;
    padding: 4rpx 12rpx;
    font-size: $label-sm-size;
    font-weight: $label-bold-weight;
    color: $primary-dark;
}

.mark-method-qr {
    background: rgba(76, 175, 80, 0.12);
    color: #16834a;
}

.marks-empty {
    text-align: center;
    padding: $spacing-sm 0;
    display: flex;
    flex-direction: column;
    gap: 4rpx;
}

.marks-empty-title {
    display: block;
    font-size: $body-md-size;
    font-weight: 600;
    color: $text-primary;
}

.marks-empty-subtitle {
    display: block;
    font-size: $label-sm-size;
    color: $text-hint;
}

@keyframes special-check-spin {
    to {
        transform: rotate(360deg);
    }
}
</style>
