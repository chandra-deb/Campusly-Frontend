<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import type {
    QuestionnaireQuestion,
    QuestionnaireSchema,
} from '@/app/data/models/activity.models';
import { registerApplication, updateRegistrationQuestionnaire } from '@/app/data/api/activities.api';
import { ApiError } from '@/app/data/api/http.client';
import { extractBlockReason } from '@/app/data/models/student-blocks.models';

const props = defineProps<{
    visible: boolean;
    activityId: number;
    schema: QuestionnaireSchema | null;
    existingAnswers?: Record<string, unknown> | null;
    readOnly: boolean;
}>();

const emit = defineEmits<{
    (e: 'close'): void;
    (e: 'submitted'): void;
    (e: 'blocked', reason: string): void;
}>();

const answers = ref<Record<string, unknown>>({});
const isSubmitting = ref(false);
const submitError = ref('');
const isEditing = ref(false);

const isFormReadOnly = computed(() => props.readOnly && !isEditing.value);

const questions = computed<QuestionnaireQuestion[]>(() => props.schema?.questions ?? []);

function getFieldValidationError(question: QuestionnaireQuestion): string | null {
    const val = answers.value[question.id];
    
    // Check required
    if (question.required) {
        if (val === undefined || val === null || val === '') {
            return 'This field is required';
        }
        if (Array.isArray(val) && val.length === 0) {
            return 'Please select at least one option';
        }
        if (question.type === 'boolean' && val !== 'true' && val !== 'false') {
            return 'Please select an option';
        }
    }
    
    // Skip validation if empty and not required
    if (val === undefined || val === null || val === '' || (Array.isArray(val) && val.length === 0)) {
        return null;
    }

    if (question.type === 'text' && question.max_length) {
        const str = String(val);
        if (str.length > question.max_length) {
            return `Maximum ${question.max_length} characters allowed`;
        }
    }

    if (question.type === 'url') {
        const str = String(val).trim();
        if (!str.startsWith('http://') && !str.startsWith('https://')) {
            return 'URL must start with http:// or https://';
        }
    }

    if (question.type === 'number') {
        const num = Number(val);
        if (!Number.isFinite(num)) {
            return 'Please enter a valid number';
        }
        if (question.min !== undefined && num < question.min) {
            return `Minimum value is ${question.min}`;
        }
        if (question.max !== undefined && num > question.max) {
            return `Maximum value is ${question.max}`;
        }
    }

    if (question.type === 'single_choice') {
        const optionSet = new Set(question.options ?? []);
        if (!optionSet.has(String(val))) {
            return 'Please select a valid option';
        }
    }

    if (question.type === 'multiple_choice') {
        if (!Array.isArray(val)) {
            return 'Please select at least one option';
        }
        const optionSet = new Set(question.options ?? []);
        if (val.some((item) => !optionSet.has(String(item)))) {
            return 'One or more selections are invalid';
        }
    }

    return null;
}

const fieldErrors = computed(() => {
    const errors: Record<string, string | null> = {};
    for (const q of questions.value) {
        errors[q.id] = getFieldValidationError(q);
    }
    return errors;
});

const hasFieldErrors = computed(() => 
    Object.values(fieldErrors.value).some(err => err !== null)
);

const allRequiredFilled = computed(() => {
    return questions.value
        .filter((q) => q.required)
        .every((q) => {
            const val = answers.value[q.id];
            if (val === undefined || val === null || val === '') return false;
            if (Array.isArray(val) && val.length === 0) return false;
            if (q.type === 'boolean' && val !== 'true' && val !== 'false') return false;
            return true;
        });
});

const isValid = computed(() => !hasFieldErrors.value && allRequiredFilled.value);

function getApiErrorMessage(error: unknown): string {
    if (error instanceof ApiError) {
        return error.message || 'Request failed';
    }

    if (error instanceof Error) {
        return error.message;
    }

    return 'Request failed';
}

function initAnswers() {
    if (props.existingAnswers) {
        const loaded: Record<string, unknown> = {};
        for (const q of questions.value) {
            const val = props.existingAnswers[q.id];
            if (q.type === 'boolean') {
                if (typeof val === 'boolean') {
                    loaded[q.id] = String(val);
                } else if (val === 'true' || val === 'false') {
                    loaded[q.id] = val;
                } else {
                    loaded[q.id] = '';
                }
            } else if (q.type === 'multiple_choice') {
                loaded[q.id] = Array.isArray(val) ? val : [];
            } else {
                loaded[q.id] = val ?? '';
            }
        }
        answers.value = loaded;
    } else {
        const defaultAnswers: Record<string, unknown> = {};
        for (const q of questions.value) {
            if (q.type === 'multiple_choice') {
                defaultAnswers[q.id] = [];
            } else if (q.type === 'boolean') {
                defaultAnswers[q.id] = '';
            } else {
                defaultAnswers[q.id] = '';
            }
        }
        answers.value = defaultAnswers;
    }
}

watch(
    () => props.visible,
    (show) => {
        if (show) {
            submitError.value = '';
            isEditing.value = false;
            initAnswers();
        }
    },
);

watch(
    () => props.existingAnswers,
    () => {
        if (props.visible && !isEditing.value) {
            initAnswers();
        }
    },
    { deep: true }
);

function handleClose() {
    if (isSubmitting.value) return;
    emit('close');
}

function prepareSubmitPayload(): Record<string, unknown> {
    const payload: Record<string, unknown> = {};
    for (const q of questions.value) {
        const val = answers.value[q.id];
        if (q.type === 'boolean') {
            payload[q.id] = val === 'true';
        } else if (q.type === 'number' && val !== '') {
            payload[q.id] = Number(val);
        } else if (q.type === 'url' && typeof val === 'string') {
            payload[q.id] = val.trim();
        } else {
            payload[q.id] = val;
        }
    }
    return payload;
}

async function handleSubmit() {
    if (!isValid.value || isSubmitting.value) return;

    isSubmitting.value = true;
    submitError.value = '';

    try {
        const payload = prepareSubmitPayload();
        if (props.readOnly && isEditing.value) {
            await updateRegistrationQuestionnaire(props.activityId, payload);
            uni.showToast({ title: 'Application updated', icon: 'success' });
            isEditing.value = false;
            emit('submitted');
        } else {
            await registerApplication(props.activityId, payload);
            emit('submitted');
            emit('close');
        }
    } catch (error) {
        const blockedReason = extractBlockReason(error);
        if (blockedReason) {
            emit('blocked', blockedReason);
            emit('close');
            return;
        }
        submitError.value = getApiErrorMessage(error);
    } finally {
        isSubmitting.value = false;
    }
}
</script>

<template>
    <up-popup
        :show="visible"
        mode="bottom"
        :safe-area-inset-bottom="true"
        :round="0"
        :closeable="false"
        @close="handleClose"
    >
        <view class="modal-wrap">
            <view class="modal-header">
                <text class="modal-title">{{ isFormReadOnly ? 'Your Application' : (isEditing ? 'Edit Application' : 'Apply') }}</text>
                <text class="modal-close" @click="handleClose">✕</text>
            </view>

            <view v-if="readOnly && !isEditing" class="pending-banner">
                <up-icon name="clock" size="16" :color="'#ffffff'" />
                <text class="pending-text">This is your submitted application</text>
            </view>

            <view class="modal-body-wrapper">
                <scroll-view
                    class="modal-body"
                    scroll-y
                    :scroll-with-animation="true"
                >
                    <view v-if="submitError" class="error-banner">
                        <text class="error-text">{{ submitError }}</text>
                    </view>

                    <view v-if="!isFormReadOnly && hasFieldErrors" class="validation-banner">
                        <up-icon name="warning-circle" size="16" color="#ffffff" />
                        <text class="validation-text">Please fix the errors above to continue</text>
                    </view>

                <view
                    v-for="q in questions"
                    :key="q.id"
                    class="form-group"
                >
                    <text class="form-label">
                        {{ q.label }}
                        <text v-if="q.required && !isFormReadOnly" class="required-star">*</text>
                    </text>

                    <up-input
                        v-if="q.type === 'text'"
                        v-model="answers[q.id]"
                        type="textarea"
                        :maxlength="q.max_length ?? -1"
                        :disabled="isFormReadOnly"
                        :placeholder="isFormReadOnly ? '' : 'Type your answer...'"
                        :auto-height="true"
                        border="surround"
                        @paste.prevent
                    />

                    <view v-if="q.type === 'text'" class="field-info">
                        <text v-if="q.max_length" class="constraint-text">
                            {{ String(answers[q.id] || '').length }}/{{ q.max_length }} characters
                        </text>
                        <text v-if="fieldErrors[q.id]" class="error-text">{{ fieldErrors[q.id] }}</text>
                    </view>

                    <up-radio-group
                        v-else-if="q.type === 'single_choice'"
                        v-model="answers[q.id]"
                        :disabled="isFormReadOnly"
                    >
                        <up-radio
                            v-for="opt in q.options || []"
                            :key="opt"
                            :name="opt"
                            :label="opt"
                            :custom-style="{ marginBottom: '12rpx' }"
                        />
                    </up-radio-group>

                    <view v-if="q.type === 'single_choice' && fieldErrors[q.id]" class="field-info">
                        <text class="error-text">{{ fieldErrors[q.id] }}</text>
                    </view>

                    <up-checkbox-group
                        v-else-if="q.type === 'multiple_choice'"
                        v-model="answers[q.id]"
                        :disabled="isFormReadOnly"
                    >
                        <up-checkbox
                            v-for="opt in q.options || []"
                            :key="opt"
                            :name="opt"
                            :label="opt"
                            shape="square"
                            :custom-style="{ marginBottom: '12rpx' }"
                        />
                    </up-checkbox-group>

                    <view v-if="q.type === 'multiple_choice' && fieldErrors[q.id]" class="field-info">
                        <text class="error-text">{{ fieldErrors[q.id] }}</text>
                    </view>

                    <up-radio-group
                        v-else-if="q.type === 'boolean'"
                        v-model="answers[q.id]"
                        :disabled="isFormReadOnly"
                    >
                        <up-radio name="true" label="Yes" :custom-style="{ marginRight: '32rpx' }" />
                        <up-radio name="false" label="No" />
                    </up-radio-group>

                    <view v-if="q.type === 'boolean' && fieldErrors[q.id]" class="field-info">
                        <text class="error-text">{{ fieldErrors[q.id] }}</text>
                    </view>

                    <up-input
                        v-else-if="q.type === 'url'"
                        v-model="answers[q.id]"
                        type="text"
                        :disabled="isFormReadOnly"
                        placeholder="https://..."
                        border="surround"
                        @paste.prevent
                    />

                    <view v-if="q.type === 'url'" class="field-info">
                        <text v-if="fieldErrors[q.id]" class="error-text">{{ fieldErrors[q.id] }}</text>
                        <text v-else class="constraint-text">Must start with http:// or https://</text>
                    </view>

                    <up-input
                        v-else-if="q.type === 'number'"
                        v-model="answers[q.id]"
                        type="number"
                        :disabled="isFormReadOnly"
                        :min="q.min"
                        :max="q.max"
                        placeholder="Enter a number"
                        border="surround"
                        @paste.prevent
                    />

                    <view v-if="q.type === 'number'" class="field-info">
                        <text v-if="fieldErrors[q.id]" class="error-text">{{ fieldErrors[q.id] }}</text>
                        <text v-else-if="q.min !== undefined || q.max !== undefined" class="constraint-text">
                            <text v-if="q.min !== undefined && q.max !== undefined">{{ q.min }}–{{ q.max }}</text>
                            <text v-else-if="q.min !== undefined">Min: {{ q.min }}</text>
                            <text v-else-if="q.max !== undefined">Max: {{ q.max }}</text>
                        </text>
                    </view>
                </view>
            </scroll-view>
            </view>

            <view class="modal-footer">
                <template v-if="!isFormReadOnly">
                    <view class="footer-actions">
                        <up-button
                            v-if="isEditing"
                            @click="isEditing = false; initAnswers()"
                            :custom-style="{ flex: 1, height: '88rpx', borderRadius: '20rpx', minWidth: '0' }"
                        >
                            Cancel
                        </up-button>
                        <up-button
                            :disabled="!isValid || isSubmitting"
                            :loading="isSubmitting"
                            :loading-text="isSubmitting ? 'Saving...' : (isEditing ? 'Save Changes' : 'Submit Application')"
                            type="primary"
                            :custom-style="{ flex: 2, height: '88rpx', borderRadius: '20rpx', minWidth: '0' }"
                            @click="handleSubmit"
                        >
                            {{ isEditing ? 'Save Changes' : 'Submit Application' }}
                        </up-button>
                    </view>
                </template>
                <template v-else>
                    <view class="footer-actions">
                        <up-button
                            type="primary"
                            plain
                            :custom-style="{ flex: 1, height: '88rpx', borderRadius: '20rpx', minWidth: '0' }"
                            @click="isEditing = true"
                        >
                            Edit
                        </up-button>
                        <up-button
                            type="default"
                            :custom-style="{ flex: 1, height: '88rpx', borderRadius: '20rpx', minWidth: '0' }"
                            @click="handleClose"
                        >
                            Close
                        </up-button>
                    </view>
                </template>
            </view>
        </view>
    </up-popup>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';

.modal-wrap {
    display: flex;
    flex-direction: column;
    width: 100vw;
    height: 100vh;
    background: $surface;
    box-sizing: border-box;
    overflow: hidden;
}

.modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: $spacing-md;
    border-bottom: 1px solid $divider;
    background: $surface;
}

.modal-title {
    font-size: 18px;
    font-weight: 700;
    color: $text-primary;
}

.modal-close {
    font-size: 20px;
    color: $text-hint;
    padding: 4px;
}

.pending-banner {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    padding: $spacing-sm $spacing-md;
    background: $warning;
}

.pending-text {
    font-size: 13px;
    color: $text-on-primary;
}

.error-banner {
    padding: $spacing-sm $spacing-md;
    background: rgba($error, 0.08);
    border-radius: 8px;
    margin-bottom: $spacing-sm;
    border: 1px solid rgba($error, 0.2);
}

.validation-banner {
    display: flex;
    align-items: center;
    gap: $spacing-sm;
    padding: $spacing-sm $spacing-md;
    background: rgba($warning, 0.12);
    border-radius: 8px;
    margin-bottom: $spacing-md;
    border: 1px solid rgba($warning, 0.3);
}

.validation-text {
    font-size: 13px;
    color: $warning;
    font-weight: 600;
}

.error-text {
    font-size: 13px;
    color: $error;
}

.constraint-text {
    font-size: 12px;
    color: $text-hint;
}

.field-info {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8rpx 0;
    font-size: 12px;
    min-height: 20px;
}

.modal-body {
    flex: 1;
    padding: $spacing-md;
    background: $background;
    overflow-y: auto;
    overflow-x: hidden;
    min-height: 0;
}

.modal-body-wrapper {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
}

.form-group {
    margin-bottom: $spacing-lg;
}

.form-label {
    display: block;
    font-size: 14px;
    font-weight: 600;
    color: $text-primary;
    margin-bottom: 8px;
}

.required-star {
    color: $error;
}

.modal-footer {
    position: sticky;
    bottom: 0;
    left: 0;
    right: 0;
    padding: $spacing-sm $spacing-md calc($spacing-sm + env(safe-area-inset-bottom));
    border-top: 1px solid $divider;
    background: $surface;
    box-sizing: border-box;
    z-index: 10;

    .footer-actions {
        display: flex;
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
        width: 100%;
        gap: $spacing-sm;
    }

    :deep(.u-button) {
        min-width: 0;
        flex-shrink: 1;
    }
}

.modal-footer :deep(.u-button--primary) {
    background: $button-gradient !important;
    border-color: transparent !important;
    color: $text-on-primary !important;
}

.modal-footer :deep(.u-button--default) {
    background: $surface-container-low !important;
    border-color: $border !important;
    color: $text-primary !important;
}
</style>
