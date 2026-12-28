<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { onBackPress, onLoad } from '@dcloudio/uni-app';
import { createActivity, searchStudents } from '@/app/data/api/president.api';
import type {
    CreateQuestionPayload,
    QuestionType,
    StudentSearchResult,
} from '@/app/data/models/president.models';
import {
    bounceOutOfPresidentArea,
    handlePresidentApiError,
    usePresidentOrg,
} from '../composables/use-president-org';
import type { AcademicLevel, ActivityEntryMode } from '@/app/data/models/activity.models';
import { ACADEMIC_LEVEL_LABELS } from '@/app/core/utils/priority-registration';
import { APP_ROUTES, toPageUrl } from '@/app/routes/app-routes';
import { buildCreateActivityPayload } from '../utils/create-activity-payload';
import { getChatRepository } from '@/modules/chat/data/chat.repository';
import { CHAT_DATA_SOURCE } from '@/modules/chat/data/chat.config';

type Step = 0 | 1 | 2 | 3 | 4;

const { org, load } = usePresidentOrg();
const step = ref<Step>(0);
const saving = ref(false);
const createActivityGroup = ref(true);
const dirty = ref(false);
const showQuestionSheet = ref(false);
const showReviewerSheet = ref(false);
const showHelp = ref(false);
const showRegistrationOpenPicker = ref(false);
const showRegistrationClosePicker = ref(false);
const minimumRegistrationDate = Date.now();

const title = ref('');
const description = ref('');
const category = ref('');
const type = ref('GENERAL');
const entryMode = ref<ActivityEntryMode>('REGISTERED');
const isWalkIn = computed(() => entryMode.value === 'WALK_IN');
const competitionPlatform = ref('');
const requiresApproval = ref(false);
const selectedReviewerEmails = ref<string[]>([]);
const questions = ref<CreateQuestionPayload[]>([]);
const teamMode = ref(false);
const teamSizeMin = ref('2');
const teamSizeMax = ref('4');
const maxTeams = ref('');
const maxWaitingTeams = ref('');
const maxParticipants = ref('');
const hasWaitlist = ref(false);
const waitlistMax = ref('');
const priorityDepartments = ref<string[]>([]);
const priorityAcademicLevels = ref<AcademicLevel[]>([]);
const hasPriority = computed(() => priorityDepartments.value.length > 0 || priorityAcademicLevels.value.length > 0);
const academicLevels = Object.entries(ACADEMIC_LEVEL_LABELS) as [AcademicLevel, string][];
const registrationOpen = ref('');
const registrationClose = ref('');
const registrationOpenPickerValue = ref(Date.now());
const registrationClosePickerValue = ref(Date.now());

const newQuestionType = ref<QuestionType>('text');
const newQuestionLabel = ref('');
const newQuestionRequired = ref(true);
const newQuestionOptions = ref<string[]>(['']);
const newQuestionMaxLength = ref('');
const newQuestionMin = ref('');
const newQuestionMax = ref('');
const reviewerQuery = ref('');
const reviewerResults = ref<StudentSearchResult[]>([]);
const reviewerSearching = ref(false);
const reviewerSearchError = ref('');
const reviewerAddedMessage = ref('');
let reviewerSearchTimer: ReturnType<typeof setTimeout> | null = null;

const registeredStepTitles = ['Basic info', 'Application', 'Capacity', 'Schedule', 'Review'];
const walkInStepTitles = ['Basic info', 'Review'];
const stepTitles = computed(() => isWalkIn.value ? walkInStepTitles : registeredStepTitles);
const categories = ['Technology', 'Sports', 'Culture', 'Academic', 'Social', 'Career', 'Volunteer', 'Music', 'Art', 'Other'];
const departments = [
    { value: 'CST', label: 'Computer Science & Technology' },
    { value: 'IET', label: 'Internation Economics and Trade' },
    { value: 'AI', label: 'Artificial Intelligence' },
    { value: 'EIE', label: 'Electronic Information Engineering' },
    { value: 'OTHERS', label: 'Others' },
];
const competitionPlatforms = [{ value: 'HACKERRANK', label: 'HackerRank' }];
const activityTypes = [
    { value: 'GENERAL', label: 'General', icon: '📋', hint: 'Open campus activity' },
    { value: 'WORKSHOP', label: 'Workshop', icon: '🛠️', hint: 'Learn something together' },
    { value: 'COMPETITION', label: 'Competition', icon: '🏆', hint: 'Challenge and compete' },
];
const questionTypes: Array<{ value: QuestionType; label: string }> = [
    { value: 'text', label: 'Short text' },
    { value: 'single_choice', label: 'Single choice' },
    { value: 'multiple_choice', label: 'Multiple choice' },
    { value: 'boolean', label: 'Yes / No' },
    { value: 'url', label: 'Website link' },
    { value: 'number', label: 'Number' },
];

const currentTitle = computed(() => stepTitles.value[step.value]);
const progress = computed(() => ((step.value + 1) / stepTitles.value.length) * 100);
const sourceStep = computed(() => isWalkIn.value && step.value === 1 ? 4 : step.value);
const selectedType = computed(() => activityTypes.find((item) => item.value === type.value));

function markDirty() {
    dirty.value = true;
}

function showValidation(message: string) {
    uni.showToast({ title: message, icon: 'none' });
}

function validateStep(target: Step): boolean {
    if (target === 0) {
        if (title.value.trim().length < 3) {
            showValidation('Enter a title with at least 3 characters');
            return false;
        }
        if (!type.value) {
            showValidation('Choose an activity type');
            return false;
        }
    }

    if (target === 1 && requiresApproval.value) {
        if (!questions.value.length) {
            showValidation('Add at least one application question');
            return false;
        }
    }

    if (target === 2) {
        if (teamMode.value) {
            const min = Number(teamSizeMin.value);
            const max = Number(teamSizeMax.value);
            if (
                !teamSizeMin.value || !teamSizeMax.value
                || !Number.isInteger(min) || !Number.isInteger(max)
                || min < 1 || max < 1 || min > max
            ) {
                showValidation('Set valid team sizes (minimum 1, minimum <= maximum)');
                return false;
            }
            if (maxTeams.value && (!Number.isInteger(Number(maxTeams.value)) || Number(maxTeams.value) <= 0)) {
                showValidation('Maximum confirmed teams must be a positive number');
                return false;
            }
            if (hasWaitlist.value && maxWaitingTeams.value && (!Number.isInteger(Number(maxWaitingTeams.value)) || Number(maxWaitingTeams.value) <= 0)) {
                showValidation('Maximum waitlisted teams must be a positive number');
                return false;
            }
        } else {
            if (maxParticipants.value && Number(maxParticipants.value) <= 0) {
                showValidation('Maximum participants must be greater than 0');
                return false;
            }
            if (hasWaitlist.value && waitlistMax.value && Number(waitlistMax.value) <= 0) {
                showValidation('Waitlist size must be greater than 0');
                return false;
            }
            if (hasPriority.value && requiresApproval.value) {
                showValidation('Turn off manual approval to use priority allocation');
                return false;
            }
        }
    }

    if (target === 3) {
        if (!registrationOpen.value || !registrationClose.value) {
            showValidation('Set both registration dates');
            return false;
        }
        if (new Date(registrationOpen.value) >= new Date(registrationClose.value)) {
            showValidation('Registration open must be before close');
            return false;
        }
    }

    return true;
}

function nextStep() {
    if (!validateStep(sourceStep.value)) return;
    markDirty();
    if (step.value < stepTitles.value.length - 1) step.value = (step.value + 1) as Step;
}

function previousStep() {
    if (step.value > 0) step.value = (step.value - 1) as Step;
}

function goToStep(next: Step) {
    if (next <= step.value) step.value = next;
}

function addQuestion() {
    if (!newQuestionLabel.value.trim()) {
        showValidation('Enter a question');
        return;
    }

    const question: CreateQuestionPayload = {
        id: `question_${Date.now()}`,
        type: newQuestionType.value,
        label: newQuestionLabel.value.trim(),
        required: newQuestionRequired.value,
    };

    if (newQuestionType.value === 'single_choice' || newQuestionType.value === 'multiple_choice') {
        const options = newQuestionOptions.value.map((item) => item.trim()).filter(Boolean);
        if (options.length < 1) {
            showValidation('Add at least one option');
            return;
        }
        question.options = options;
    }
    if (newQuestionType.value === 'text' && newQuestionMaxLength.value) {
        const maxLength = Number(newQuestionMaxLength.value);
        if (!Number.isInteger(maxLength) || maxLength <= 0) {
            showValidation('Maximum length must be a positive number');
            return;
        }
        question.max_length = maxLength;
    }
    if (newQuestionType.value === 'number') {
        if (newQuestionMin.value) question.min = Number(newQuestionMin.value);
        if (newQuestionMax.value) question.max = Number(newQuestionMax.value);
        if (question.min !== undefined && question.max !== undefined && question.min > question.max) {
            showValidation('Minimum cannot be greater than maximum');
            return;
        }
    }

    questions.value.push(question);
    newQuestionLabel.value = '';
    newQuestionOptions.value = [''];
    newQuestionMaxLength.value = '';
    newQuestionMin.value = '';
    newQuestionMax.value = '';
    newQuestionRequired.value = true;
    showQuestionSheet.value = false;
    markDirty();
}

function openQuestionSheet() {
    newQuestionType.value = 'text';
    newQuestionLabel.value = '';
    newQuestionOptions.value = [''];
    newQuestionMaxLength.value = '';
    newQuestionMin.value = '';
    newQuestionMax.value = '';
    newQuestionRequired.value = true;
    showQuestionSheet.value = true;
}

function addQuestionOption() {
    newQuestionOptions.value.push('');
}

function removeQuestionOption(index: number) {
    if (newQuestionOptions.value.length === 1) {
        newQuestionOptions.value[0] = '';
        return;
    }
    newQuestionOptions.value.splice(index, 1);
}

function addReviewer(student: StudentSearchResult) {
    const email = `${student.university_id}@nuist.edu.cn`;
    const alreadySelected = selectedReviewerEmails.value.includes(email);
    if (!alreadySelected) {
        selectedReviewerEmails.value.push(email);
    }
    reviewerQuery.value = '';
    reviewerResults.value = [];
    markDirty();
    reviewerAddedMessage.value = alreadySelected
        ? `${student.name} is already selected`
        : `${student.name} added as a reviewer`;
}

function removeReviewer(email: string) {
    selectedReviewerEmails.value = selectedReviewerEmails.value.filter((item) => item !== email);
    markDirty();
}

async function searchReviewers(query: string) {
    reviewerSearchError.value = '';
    reviewerResults.value = [];
    if (reviewerSearchTimer) clearTimeout(reviewerSearchTimer);
    if (query.trim().length < 2) return;
    reviewerSearchTimer = setTimeout(async () => {
        reviewerSearching.value = true;
        try {
            reviewerResults.value = await searchStudents(query.trim());
        } catch (error) {
            if (!await handlePresidentApiError(error)) reviewerSearchError.value = 'Search failed. Try again.';
        } finally {
            reviewerSearching.value = false;
        }
    }, 350);
}

watch(entryMode, () => {
    step.value = 0;
    if (entryMode.value === 'WALK_IN') {
        teamMode.value = false;
    }
});

watch(teamMode, (enabled) => {
    if (enabled) {
        requiresApproval.value = false;
        questions.value = [];
        selectedReviewerEmails.value = [];
        priorityDepartments.value = [];
        priorityAcademicLevels.value = [];
        maxParticipants.value = '';
        waitlistMax.value = '';
    }
    markDirty();
});

watch(hasWaitlist, (enabled) => {
    if (!enabled) {
        waitlistMax.value = '';
        maxWaitingTeams.value = '';
    }
});

watch(requiresApproval, (enabled) => {
    if (enabled) {
        priorityDepartments.value = [];
        priorityAcademicLevels.value = [];
    }
});

watch(reviewerQuery, (query) => {
    void searchReviewers(query);
});

function removeQuestion(index: number) {
    questions.value.splice(index, 1);
    markDirty();
}

function toggleAcademicLevel(level: AcademicLevel) {
    if (requiresApproval.value) return;
    const index = priorityAcademicLevels.value.indexOf(level);
    if (index >= 0) priorityAcademicLevels.value.splice(index, 1);
    else priorityAcademicLevels.value.push(level);
    markDirty();
}

function togglePriority(departmentValue: string) {
    if (requiresApproval.value) return;
    const index = priorityDepartments.value.indexOf(departmentValue);
    if (index >= 0) priorityDepartments.value.splice(index, 1);
    else priorityDepartments.value.push(departmentValue);
    markDirty();
}

function toggleCompetitionPlatform(platformValue: string) {
    competitionPlatform.value = competitionPlatform.value === platformValue ? '' : platformValue;
    markDirty();
}

function formatDate(value: string): string {
    if (!value) return 'Not set';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString([], {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function openRegistrationPicker(target: 'open' | 'close') {
    const currentValue = target === 'open' ? registrationOpen.value : registrationClose.value;
    const pickerValue = currentValue ? new Date(currentValue).getTime() : Date.now();
    if (target === 'open') {
        registrationOpenPickerValue.value = pickerValue;
        showRegistrationOpenPicker.value = true;
    } else {
        registrationClosePickerValue.value = pickerValue;
        showRegistrationClosePicker.value = true;
    }
}

function confirmRegistrationDate(target: 'open' | 'close') {
    const pickerValue = target === 'open'
        ? registrationOpenPickerValue.value
        : registrationClosePickerValue.value;
    const value = new Date(pickerValue);
    if (Number.isNaN(value.getTime())) return;
    if (target === 'open') registrationOpen.value = value.toISOString();
    else registrationClose.value = value.toISOString();
    if (target === 'open') showRegistrationOpenPicker.value = false;
    else showRegistrationClosePicker.value = false;
    markDirty();
}

async function submit() {
    const stepsToValidate: Step[] = isWalkIn.value ? [0] : [0, 1, 2, 3];
    if (!org.value || stepsToValidate.some((candidate) => !validateStep(candidate))) return;
    saving.value = true;
    try {
        const result = await createActivity(buildCreateActivityPayload({
            orgId: org.value.orgId,
            title: title.value,
            description: description.value,
            category: category.value,
            type: type.value,
            requiredPlatformForCompetition: competitionPlatform.value,
            registrationMode: teamMode.value ? 'TEAM' : 'INDIVIDUAL',
            teamSizeMin: teamSizeMin.value,
            teamSizeMax: teamSizeMax.value,
            maxTeams: maxTeams.value,
            maxWaitlistedTeams: maxWaitingTeams.value,
            maxParticipants: maxParticipants.value,
            hasWaitlist: hasWaitlist.value,
            waitlistMax: waitlistMax.value,
            registrationOpen: registrationOpen.value,
            registrationClose: registrationClose.value,
            priorityDepartments: priorityDepartments.value,
            priorityAcademicLevels: priorityAcademicLevels.value,
            requiresApproval: requiresApproval.value,
            questionnaireSchema: requiresApproval.value ? { questions: questions.value } : undefined,
            reviewerEmails: selectedReviewerEmails.value,
        }, entryMode.value));
        if (createActivityGroup.value && CHAT_DATA_SOURCE === 'mock') {
            try {
                await getChatRepository().createGroupForActivity(
                    result.id,
                    title.value.trim(),
                    [],
                );
            } catch {
                // The activity exists; a missing demo group must not fail creation.
            }
        }
        dirty.value = false;
        uni.showToast({ title: 'Activity created', icon: 'success' });
        uni.redirectTo({
            url: `${toPageUrl(APP_ROUTES.PRESIDENT_ACTIVITY_DETAIL)}?activityId=${result.id}`,
        });
    } catch (error) {
        if (!await handlePresidentApiError(error)) {
            uni.showToast({ title: 'Could not create activity', icon: 'none' });
        }
    } finally {
        saving.value = false;
    }
}

function leavePage() {
    if (!dirty.value) return true;
    uni.showModal({
        title: 'Leave creation?',
        content: 'Your activity details will be lost.',
        success: (result) => {
            if (result.confirm) uni.navigateBack();
        },
    });
    return false;
}

onBackPress(() => leavePage());
onMounted(async () => {
    if (!await load()) bounceOutOfPresidentArea();
});
onLoad(() => undefined);
</script>

<template>
    <view class="wizard-page">
        <view class="wizard-header">
            <view class="header-row">
                <view>
                    <text class="eyebrow">Create activity</text>
                    <text class="header-title">{{ currentTitle }}</text>
                </view>
                <up-button icon="question-circle" :plain="true" shape="circle" @click="showHelp = true" />
            </view>
            <view class="progress-track"><view class="progress-value" :style="{ width: `${progress}%` }" /></view>
            <view class="step-rail">
                <view v-for="(label, index) in stepTitles" :key="label" class="step-node" @click="goToStep(index as Step)">
                    <view class="step-dot" :class="{ active: index <= step, current: index === step }">
                        <text v-if="index < step">✓</text>
                        <text v-else>{{ index + 1 }}</text>
                    </view>
                    <text class="step-label" :class="{ active: index <= step }">{{ label }}</text>
                </view>
            </view>
        </view>

        <scroll-view scroll-y class="wizard-content">
            <view v-if="sourceStep === 0" class="step-content">
                <view class="section-intro">
                    <view class="intro-icon">ℹ️</view>
                    <view><text class="section-title">Basic information</text><text class="section-subtitle">Tell students what this activity is about</text></view>
                </view>
                <view class="form-card">
                    <text class="field-label required">Entry mode</text>
                    <view class="type-grid">
                        <view class="type-card" :class="{ selected: !isWalkIn }" @click="entryMode = 'REGISTERED'; markDirty()">
                            <text class="type-icon">📝</text><text class="type-name">Registration</text><text class="type-hint">Students register in advance</text>
                        </view>
                        <view class="type-card" :class="{ selected: isWalkIn }" @click="entryMode = 'WALK_IN'; markDirty()">
                            <text class="type-icon">📷</text><text class="type-name">Walk-in check-in</text><text class="type-hint">Students scan a volunteer QR; no registration needed</text>
                        </view>
                    </view>
                    <text v-if="isWalkIn" class="field-hint">Walk-in activities record attendance at check-in. Advance registration, capacity, and application settings are not available.</text>
                </view>
                <view class="form-card">
                    <text class="field-label required">Activity title</text>
                    <up-input v-model="title" placeholder="e.g. Annual Hackathon 2026" border="surround" clearable @input="markDirty" />
                    <text class="field-hint">{{ title.length }}/255 characters</text>
                    <text class="field-label">Description <text class="optional">(optional)</text></text>
                    <up-textarea v-model="description" placeholder="Optional — describe what students will do..." count :maxlength="1000" @input="markDirty" />
                    <text class="field-label">Category <text class="optional">(optional)</text></text>
                    <view class="chip-grid">
                        <view v-for="item in categories" :key="item" class="choice-chip" :class="{ selected: category === item }" @click="category = item; markDirty()">{{ item }}</view>
                    </view>
                    <text class="field-label required">Activity type</text>
                    <view class="type-grid">
                        <view v-for="item in activityTypes" :key="item.value" class="type-card" :class="{ selected: type === item.value }" @click="type = item.value; markDirty()">
                            <text class="type-icon">{{ item.icon }}</text><text class="type-name">{{ item.label }}</text><text class="type-hint">{{ item.hint }}</text>
                        </view>
                    </view>
                    <view v-if="type === 'COMPETITION'" class="conditional-box">
                        <text class="field-label">Programming competition platform <text class="optional">(optional)</text></text>
                        <text class="field-hint">Require students to link a matching profile before registration.</text>
                        <view class="chip-grid">
                            <view
                                v-for="platform in competitionPlatforms"
                                :key="platform.value"
                                class="choice-chip"
                                :class="{ selected: competitionPlatform === platform.value }"
                                @click="toggleCompetitionPlatform(platform.value)"
                            >{{ platform.label }}</view>
                        </view>
                    </view>
                </view>
            </view>

            <view v-else-if="sourceStep === 1" class="step-content">
                <view class="section-intro"><view class="intro-icon purple">📝</view><view><text class="section-title">Application process</text><text class="section-subtitle">Choose how students register</text></view></view>
                <view v-if="teamMode" class="info-card instant"><text class="info-icon">👥</text><view><text class="info-title">Team registration</text><text class="info-copy">Teams use immediate leader-managed registration and FIFO. Questionnaires, manual approval and allocation preferences are unavailable.</text></view></view>
                <view v-if="!teamMode" class="toggle-card" :class="{ selected: requiresApproval }">
                    <view class="toggle-icon">✓</view><view class="toggle-copy"><text class="toggle-title">Application-based registration</text><text class="toggle-hint">Students answer questions and wait for approval</text></view>
                    <up-switch v-model="requiresApproval" activeColor="#E63946" @change="markDirty" />
                </view>
                <view v-if="!teamMode && !requiresApproval" class="info-card instant"><text class="info-icon">⚡</text><view><text class="info-title">{{ hasPriority ? 'Priority allocation' : 'Direct registration' }}</text><text class="info-copy">{{ hasPriority ? 'Students apply without a questionnaire. Places are allocated after registration closes.' : 'Students register directly. You can add allocation preferences in the next step.' }}</text></view></view>
                <view v-else-if="!teamMode" class="form-card">
                    <view class="subsection-head"><view><text class="subsection-title">Application questionnaire</text><text class="field-hint">Ask applicants for the information you need</text></view><up-button type="primary" size="small" icon="plus" @click="openQuestionSheet">Add question</up-button></view>
                    <view v-if="!questions.length" class="empty-box"><text class="empty-icon">❓</text><text class="empty-title">No questions yet</text><text class="empty-copy">Add at least one question before continuing.</text></view>
                    <view v-for="(question, index) in questions" :key="question.id" class="question-row"><view class="question-number">{{ index + 1 }}</view><view class="question-copy"><text class="question-label">{{ question.label }}</text><text class="field-hint">{{ question.type }} · {{ question.required ? 'Required' : 'Optional' }}</text></view><up-icon name="trash" color="#E63946" @click="removeQuestion(index)" /></view>
                    <view class="subsection-head reviewer-head"><view><text class="field-label">Reviewers <text class="optional">(optional)</text></text><text class="field-hint">Search students by name or student ID</text></view><up-button size="small" :plain="true" icon="search" @click="showReviewerSheet = true">Find reviewer</up-button></view>
                    <view v-if="selectedReviewerEmails.length" class="reviewer-list"><view v-for="email in selectedReviewerEmails" :key="email" class="reviewer-chip"><text>{{ email }}</text><up-icon name="close" size="14" color="#E63946" @click="removeReviewer(email)" /></view></view>
                </view>
            </view>

            <view v-else-if="sourceStep === 2" class="step-content">
                <view class="section-intro"><view class="intro-icon amber">👥</view><view><text class="section-title">Capacity settings</text><text class="section-subtitle">Set participant limits and priority options</text></view></view>
                <view class="form-card">
                    <view class="toggle-line"><view><text class="toggle-title">Team registration</text><text class="toggle-hint">The leader selects the initial roster; one confirmed team uses one place</text></view><up-switch v-model="teamMode" activeColor="#E63946" /></view>
                    <text v-if="teamMode" class="field-hint">Teams use immediate leader-managed registration and FIFO. Settings freeze when published.</text>
                    <template v-if="teamMode">
                        <text class="field-label">Minimum members (including leader)</text>
                        <up-input v-model="teamSizeMin" type="number" placeholder="e.g. 2" border="surround" @input="markDirty" />
                        <text class="field-label">Maximum members (including leader)</text>
                        <up-input v-model="teamSizeMax" type="number" placeholder="e.g. 4" border="surround" @input="markDirty" />
                        <text class="field-label">Maximum confirmed teams <text class="optional">(optional)</text></text>
                        <up-input v-model="maxTeams" type="number" placeholder="Empty = unlimited teams" border="surround" @input="markDirty" />
                    </template>
                    <template v-else>
                        <text class="field-label">Maximum participants <text class="optional">(optional)</text></text>
                        <up-input v-model="maxParticipants" type="number" placeholder="Leave empty for unlimited" border="surround" @input="markDirty" />
                    </template>
                    <view class="toggle-line"><view><text class="toggle-title">Enable waitlist</text><text class="toggle-hint">Allow students to join waitlist when capacity is full</text></view><up-switch v-model="hasWaitlist" activeColor="#E63946" @change="markDirty" /></view>
                    <view v-if="hasWaitlist && teamMode" class="conditional-box"><text class="field-label">Maximum waitlisted teams <text class="optional">(optional)</text></text><up-input v-model="maxWaitingTeams" type="number" placeholder="Optional — e.g. 5" border="surround" @input="markDirty" /></view>
                    <view v-if="hasWaitlist && !teamMode" class="conditional-box"><text class="field-label">Maximum waitlist size <text class="optional">(optional)</text></text><up-input v-model="waitlistMax" type="number" placeholder="Optional — e.g. 20" border="surround" /></view>
                </view>
                <view v-if="!teamMode" class="form-card">
                    <view class="subsection-head"><view><text class="subsection-title">Priority registration</text><text class="field-hint">Choose preferred majors, academic levels, or both</text></view><text class="optional">Optional</text></view>
                    <text v-if="requiresApproval" class="field-hint">Priority allocation is unavailable with manual questionnaire approval. Turn it off in the Application step to select preferences.</text>
                    <template v-else>
                    <text class="field-label">Preferred majors</text>
                    <view class="chip-grid"><view v-for="department in departments" :key="department.value" class="choice-chip" :class="{ selected: priorityDepartments.includes(department.value) }" @click="togglePriority(department.value)">{{ department.label }}</view></view>
                    <text class="field-label">Preferred academic levels</text>
                    <view class="chip-grid"><view v-for="[level, label] in academicLevels" :key="level" class="choice-chip" :class="{ selected: priorityAcademicLevels.includes(level) }" @click="toggleAcademicLevel(level)">{{ label }}</view></view>
                    </template>
                </view>
            </view>

            <view v-else-if="sourceStep === 3" class="step-content">
                <view class="section-intro"><view class="intro-icon blue">📅</view><view><text class="section-title">Registration schedule</text><text class="section-subtitle">Set when students can register</text></view></view>
                <view class="form-card">
                    <text class="subsection-title">Registration period</text>
                    <view class="date-card" :class="{ filled: registrationOpen }" @click="openRegistrationPicker('open')"><text class="date-icon">🟢</text><view class="date-copy"><text class="field-label">Registration opens</text><text class="date-value">{{ registrationOpen ? formatDate(registrationOpen) : 'Select date and time' }}</text></view><up-icon name="arrow-down" color="#909193" /></view>
                    <view class="timeline-line" />
                    <view class="date-card" :class="{ filled: registrationClose }" @click="openRegistrationPicker('close')"><text class="date-icon">🔴</text><view class="date-copy"><text class="field-label">Registration closes</text><text class="date-value">{{ registrationClose ? formatDate(registrationClose) : 'Select date and time' }}</text></view><up-icon name="arrow-down" color="#909193" /></view>
                </view>
                <view v-if="registrationOpen && registrationClose" class="info-card schedule"><text class="info-icon">🗓️</text><view><text class="info-title">Registration timeline</text><text class="info-copy">{{ formatDate(registrationOpen) }} → {{ formatDate(registrationClose) }}</text></view></view>
            </view>

            <view v-else class="step-content">
                <view class="section-intro"><view class="intro-icon green">✓</view><view><text class="section-title">Review and create</text><text class="section-subtitle">Check your details before creating the draft</text></view></view>
                <view class="summary-card"><view class="summary-head"><text class="summary-title">Basic information</text><text class="edit-link" @click="step = 0">Edit</text></view><text class="summary-main">{{ title || 'Untitled activity' }}</text><text class="summary-copy">{{ selectedType?.icon }} {{ selectedType?.label }} · {{ category || 'No category' }}</text><text v-if="description" class="summary-copy">{{ description }}</text><text class="summary-copy">Organization: {{ org?.orgName }}</text></view>
                <template v-if="!isWalkIn">
                <view class="summary-card"><view class="summary-head"><text class="summary-title">Application process</text><text class="edit-link" @click="step = 1">Edit</text></view><text class="summary-copy">{{ teamMode ? 'Instant team registration' : requiresApproval ? `Application-based · ${questions.length} question(s)` : hasPriority ? 'Application pending allocation' : 'Instant registration' }}</text><text v-if="!teamMode && requiresApproval && selectedReviewerEmails.length" class="summary-copy">{{ selectedReviewerEmails.length }} reviewer(s)</text></view>
                <view class="summary-card"><view class="summary-head"><text class="summary-title">Capacity</text><text class="edit-link" @click="step = 2">Edit</text></view><text class="summary-copy">{{ teamMode ? `${maxTeams || 'Unlimited'} teams · ${teamSizeMin}–${teamSizeMax} members each` : maxParticipants ? `${maxParticipants} participants` : 'Unlimited participants' }} · {{ hasWaitlist ? `Waitlist ${teamMode ? `${maxWaitingTeams || 'Unlimited'} teams` : waitlistMax || 'enabled'}` : 'No waitlist' }}</text></view>
                <view v-if="hasPriority" class="summary-card"><view class="summary-head"><text class="summary-title">Priority preferences</text><text class="edit-link" @click="step = 2">Edit</text></view><text class="summary-copy">Majors: {{ priorityDepartments.join(', ') || 'No preference' }}</text><text class="summary-copy">Academic levels: {{ priorityAcademicLevels.map(level => ACADEMIC_LEVEL_LABELS[level]).join(', ') || 'No preference' }}</text><text class="summary-copy">Allocation scheduled one minute after closing. A place is confirmed only after allocation completes.</text></view>
                <view class="summary-card"><view class="summary-head"><text class="summary-title">Schedule</text><text class="edit-link" @click="step = 3">Edit</text></view><text class="summary-copy">{{ formatDate(registrationOpen) }}</text><text class="summary-copy">to {{ formatDate(registrationClose) }}</text></view>
                </template>
                <view v-else class="summary-card"><view class="summary-head"><text class="summary-title">Entry mode</text><text class="edit-link" @click="step = 0">Edit</text></view><text class="summary-copy">Walk-in check-in · students scan the volunteer QR at the activity</text><text class="summary-copy">No advance registration, capacity, waitlist, or application</text></view>
                <view class="toggle-card" :class="{ selected: createActivityGroup }">
                    <view class="toggle-icon">✦</view>
                    <view class="toggle-copy">
                        <text class="toggle-title">Create a group for this activity</text>
                        <text class="toggle-hint">Students get a group chat and the assistant is on by default.</text>
                    </view>
                    <up-switch v-model="createActivityGroup" activeColor="#E63946" />
                </view>
                <view class="info-card draft-note"><text class="info-icon">ℹ️</text><text class="info-copy">This activity will be created as a draft. Add sessions and publish it from the activity management page.</text></view>
            </view>
        </scroll-view>

        <view class="wizard-footer"><up-button v-if="step > 0" :plain="true" icon="arrow-left" @click="previousStep">Previous</up-button><view v-else class="footer-spacer" /><up-button v-if="step < stepTitles.length - 1" type="primary" icon="arrow-right" icon-pos="right" @click="nextStep">Next</up-button><up-button v-else type="primary" :loading="saving" icon="checkmark" @click="submit">Create activity</up-button></view>

        <up-popup v-model:show="showQuestionSheet" mode="bottom" round="24">
            <view class="question-sheet"><view class="sheet-handle" /><text class="sheet-title">Add question</text><text class="field-label required">Question label</text><up-input v-model="newQuestionLabel" placeholder="e.g. Why do you want to join?" border="surround" /><text class="field-label required">Answer type</text><view class="chip-grid"><view v-for="item in questionTypes" :key="item.value" class="choice-chip" :class="{ selected: newQuestionType === item.value }" @click="newQuestionType = item.value">{{ item.label }}</view></view><view v-if="newQuestionType === 'single_choice' || newQuestionType === 'multiple_choice'"><view class="options-head"><text class="field-label required">Options</text><text class="field-hint">Add each answer option separately</text></view><view v-for="(option, index) in newQuestionOptions" :key="index" class="option-row"><up-input v-model="newQuestionOptions[index]" :placeholder="`Option ${index + 1}`" border="surround" /><up-icon name="close-circle" color="#E63946" size="20" @click="removeQuestionOption(index)" /></view><up-button class="add-option-button" size="small" :plain="true" icon="plus" @click="addQuestionOption">Add option</up-button></view><view v-if="newQuestionType === 'text'"><text class="field-label">Maximum length <text class="optional">(optional)</text></text><up-input v-model="newQuestionMaxLength" type="number" placeholder="Optional — e.g. 500" border="surround" /></view><view v-if="newQuestionType === 'number'" class="number-fields"><view><text class="field-label">Minimum <text class="optional">(optional)</text></text><up-input v-model="newQuestionMin" type="number" placeholder="Optional — no minimum" border="surround" /></view><view><text class="field-label">Maximum <text class="optional">(optional)</text></text><up-input v-model="newQuestionMax" type="number" placeholder="Optional — no maximum" border="surround" /></view></view><view class="toggle-line"><text class="toggle-title">Required question</text><up-switch v-model="newQuestionRequired" activeColor="#E63946" /></view><up-button type="primary" block @click="addQuestion">Add question</up-button></view>
        </up-popup>
        <up-popup v-model:show="showReviewerSheet" mode="bottom" round="24">
            <view class="reviewer-sheet">
                <view class="sheet-handle" />
                <view class="sheet-title-row">
                    <text class="sheet-title">Find a reviewer</text>
                    <up-icon name="close" @click="showReviewerSheet = false" />
                </view>
                <view v-if="reviewerAddedMessage" class="reviewer-feedback">
                    <up-icon name="checkmark-circle" color="#2e7d32" size="18" />
                    <text>{{ reviewerAddedMessage }}</text>
                </view>
                <up-input
                    v-model="reviewerQuery"
                    placeholder="Search by name or student ID..."
                    prefixIcon="search"
                    border="surround"
                    clearable
                />
                <view v-if="reviewerSearching" class="search-state">
                    <up-loading-icon mode="circle" />
                    <text>Searching...</text>
                </view>
                <view v-else-if="reviewerSearchError" class="search-state">
                    <text>{{ reviewerSearchError }}</text>
                </view>
                <view v-else-if="reviewerQuery.length < 2" class="search-state">
                    <text class="search-emoji">🔎</text>
                    <text>Enter at least 2 characters to search students.</text>
                </view>
                <view v-else-if="!reviewerResults.length" class="search-state">
                    <text class="search-emoji">😕</text>
                    <text>No students found.</text>
                </view>
                <scroll-view v-else scroll-y class="reviewer-results">
                    <view
                        v-for="student in reviewerResults"
                        :key="student.student_id"
                        class="reviewer-result"
                        @click="addReviewer(student)"
                    >
                        <view class="student-avatar">{{ student.name.slice(0, 1).toUpperCase() }}</view>
                        <view class="student-copy">
                            <text class="student-name">{{ student.name }}</text>
                            <text class="field-hint">
                                {{ student.university_id }} · {{ student.department || 'Department not set' }}
                                <text v-if="student.year"> · Year {{ student.year }}</text>
                            </text>
                        </view>
                        <up-icon name="plus-circle" color="#E63946" />
                    </view>
                </scroll-view>
            </view>
        </up-popup>
        <up-datetime-picker
            v-model:show="showRegistrationOpenPicker"
            v-model="registrationOpenPickerValue"
            mode="datetime"
            title="Registration opens"
            :min-date="minimumRegistrationDate"
            @confirm="confirmRegistrationDate('open')"
        />
        <up-datetime-picker
            v-model:show="showRegistrationClosePicker"
            v-model="registrationClosePickerValue"
            mode="datetime"
            title="Registration closes"
            :min-date="minimumRegistrationDate"
            @confirm="confirmRegistrationDate('close')"
        />
        <up-popup v-model:show="showHelp" mode="center" round="24"><view class="help-sheet"><text class="sheet-title">Create activity</text><text class="help-copy">Complete each step in order. You can return to previous steps to edit details. The activity starts as a draft; sessions are added after creation.</text><up-button type="primary" block @click="showHelp = false">Got it</up-button></view></up-popup>
    </view>
</template>

<style scoped lang="scss">
@import '@/styles/design-tokens.scss';
.wizard-page { min-height: 100vh; background: $background; display: flex; flex-direction: column; }
.wizard-header { background: #fff; padding: calc(28rpx + var(--app-safe-top, env(safe-area-inset-top, 0px))) 32rpx 20rpx; box-shadow: $shadow-ambient; z-index: 1; }
.header-row, .subsection-head, .summary-head, .toggle-line { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; }
.eyebrow, .field-hint, .optional { color: $text-secondary; font-size: 22rpx; }
.header-title { display: block; color: $text-primary; font-size: 40rpx; font-weight: 800; margin-top: 4rpx; }
.progress-track { height: 8rpx; background: #f0f0f0; border-radius: 99rpx; margin: 24rpx 0 18rpx; overflow: hidden; }
.progress-value { height: 100%; background: $primary-gradient; border-radius: inherit; transition: width .25s ease; }
.step-rail { display: flex; justify-content: space-between; }
.step-node { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 8rpx; }
.step-dot { width: 52rpx; height: 52rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: #fff; border: 3rpx solid #ddd; color: $text-secondary; font-size: 22rpx; }
.step-dot.active { border-color: transparent; background: $primary-gradient; color: #fff; box-shadow: 0 6rpx 16rpx rgba(230,57,70,.2); }
.step-dot.current { width: 60rpx; height: 60rpx; margin-top: -4rpx; }
.step-label { color: $text-secondary; font-size: 20rpx; text-align: center; white-space: nowrap; }
.step-label.active { color: $primary; font-weight: 700; }
.wizard-content { flex: 1; height: 0; }
.step-content { padding: 32rpx; }
.section-intro { display: flex; align-items: center; gap: 18rpx; margin-bottom: 28rpx; }
.intro-icon { width: 76rpx; height: 76rpx; border-radius: 22rpx; display: flex; align-items: center; justify-content: center; background: $primary-gradient; font-size: 36rpx; box-shadow: 0 10rpx 20rpx rgba(230,57,70,.18); }
.intro-icon.purple { background: linear-gradient(135deg, #7c4dff, #651fff); }.intro-icon.amber { background: linear-gradient(135deg, #ffb300, #f57c00); }.intro-icon.blue { background: linear-gradient(135deg, #2196f3, #1565c0); }.intro-icon.green { background: linear-gradient(135deg, #43a047, #1b5e20); }
.section-title { display: block; font-size: 34rpx; font-weight: 800; color: $text-primary; }.section-subtitle { display: block; color: $text-secondary; font-size: 23rpx; margin-top: 6rpx; }
.form-card, .summary-card { background: #fff; border-radius: 12rpx; padding: 28rpx; margin-bottom: 22rpx; box-shadow: $shadow-ambient; }
.field-label { display: block; color: $text-primary; font-size: 25rpx; font-weight: 700; margin: 20rpx 0 10rpx; }.field-label.required::after { content: ' *'; color: $primary; }.field-hint { display: block; margin: 8rpx 0 4rpx 12rpx; }
.chip-grid { display: flex; flex-wrap: wrap; gap: 14rpx; }.choice-chip { padding: 14rpx 22rpx; border-radius: 99rpx; background: #f4f4f5; color: $text-secondary; font-size: 23rpx; border: 2rpx solid transparent; }.choice-chip.selected { color: #fff; background: $primary-gradient; box-shadow: 0 6rpx 12rpx rgba(230,57,70,.18); }
.type-grid { display: flex; gap: 14rpx; }.type-card { flex: 1; min-height: 172rpx; padding: 20rpx 14rpx; border: 2rpx solid #eee; border-radius: 22rpx; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 8rpx; }.type-card.selected { border-color: $primary; background: linear-gradient(135deg, #fff4f3, #fff); box-shadow: 0 8rpx 20rpx rgba(230,57,70,.14); }.type-icon { font-size: 42rpx; }.type-name { font-weight: 800; font-size: 24rpx; }.type-hint { color: $text-secondary; font-size: 19rpx; line-height: 1.3; }
.conditional-box { padding: 18rpx; margin-top: 20rpx; background: #fff8f0; border-radius: 18rpx; border: 2rpx solid #ffe0bd; }
.toggle-card, .toggle-line { background: #fff; border-radius: 12rpx; padding: 24rpx; box-shadow: $shadow-ambient; }.toggle-card { display: flex; align-items: center; gap: 18rpx; margin-bottom: 22rpx; border: 2rpx solid transparent; }.toggle-card.selected { border-color: $primary; background: linear-gradient(135deg, #fff5f3, #fff); }.toggle-icon { width: 54rpx; height: 54rpx; border-radius: 16rpx; display: flex; align-items: center; justify-content: center; background: $primary-gradient; color: #fff; }.toggle-copy { flex: 1; }.toggle-title { display: block; font-weight: 700; font-size: 25rpx; }.toggle-hint { display: block; color: $text-secondary; font-size: 21rpx; margin-top: 6rpx; }
.info-card { display: flex; gap: 16rpx; align-items: flex-start; padding: 22rpx; border-radius: 20rpx; margin: 20rpx 0; }.info-card.instant { background: #fff9e8; border: 2rpx solid #ffe6a2; }.info-card.priority { background: #fff9e8; border: 2rpx solid #ffe6a2; margin-bottom: 0; }.info-card.schedule { background: #eef7ff; border: 2rpx solid #cfe7ff; }.draft-note { background: #eef7ff; border: 2rpx solid #cfe7ff; }.info-icon { font-size: 32rpx; }.info-title { display: block; font-weight: 700; }.info-copy { color: $text-secondary; font-size: 22rpx; line-height: 1.5; }
.subsection-title { display: block; font-weight: 800; font-size: 28rpx; }.empty-box { text-align: center; padding: 42rpx 20rpx; border: 2rpx dashed #ddd; border-radius: 18rpx; margin: 22rpx 0; }.empty-icon { display: block; font-size: 46rpx; }.empty-title { display: block; font-weight: 700; margin-top: 10rpx; }.empty-copy { color: $text-secondary; font-size: 22rpx; }.question-row { display: flex; align-items: center; gap: 16rpx; padding: 18rpx 0; border-bottom: 1rpx solid #eee; }.question-number { width: 42rpx; height: 42rpx; border-radius: 50%; background: #fce4e3; color: $primary; display: flex; align-items: center; justify-content: center; font-weight: 700; }.question-copy { flex: 1; }.question-label { display: block; font-size: 24rpx; font-weight: 700; }
.date-card { display: flex; gap: 16rpx; align-items: center; border: 2rpx solid #eee; border-radius: 20rpx; padding: 18rpx; margin-top: 18rpx; }.date-card.filled { border-color: #2196f3; background: #f4faff; }.date-icon { font-size: 30rpx; }.date-copy { flex: 1; }.date-copy .field-label { margin: 0; }.timeline-line { height: 24rpx; border-left: 3rpx dashed #bbb; margin-left: 34rpx; }
.summary-card { padding: 24rpx; }.summary-title { font-size: 26rpx; font-weight: 800; }.edit-link { color: $primary; font-size: 23rpx; font-weight: 700; }.summary-main { display: block; font-size: 32rpx; font-weight: 800; margin: 22rpx 0 10rpx; }.summary-copy { display: block; color: $text-secondary; font-size: 23rpx; line-height: 1.55; margin-top: 6rpx; }
.wizard-footer { display: flex; gap: 18rpx; padding: 20rpx 32rpx calc(20rpx + env(safe-area-inset-bottom)); background: #fff; box-shadow: 0 -8rpx 20rpx rgba(0,0,0,.06); }.wizard-footer > * { flex: 1; }.footer-spacer { flex: 1; }
.question-sheet, .help-sheet { background: #fff; padding: 28rpx 32rpx calc(34rpx + env(safe-area-inset-bottom)); }.sheet-handle { width: 70rpx; height: 8rpx; border-radius: 99rpx; background: #ddd; margin: 0 auto 22rpx; }.sheet-title { display: block; font-size: 34rpx; font-weight: 800; margin-bottom: 18rpx; }.help-copy { display: block; color: $text-secondary; font-size: 25rpx; line-height: 1.7; margin: 10rpx 0 26rpx; }
.options-head { margin-top: 20rpx; }.options-head .field-label { margin-top: 0; }.option-row { display: flex; align-items: center; gap: 12rpx; margin-top: 12rpx; }.option-row up-input { flex: 1; }.add-option-button { margin-top: 14rpx; }.number-fields { display: flex; gap: 16rpx; }.number-fields > view { flex: 1; }.reviewer-head { align-items: flex-end; margin-top: 18rpx; }.reviewer-list { display: flex; flex-wrap: wrap; gap: 12rpx; margin: 12rpx 0; }.reviewer-chip { display: flex; align-items: center; gap: 10rpx; padding: 12rpx 16rpx; border-radius: 99rpx; background: #fff0ef; color: $primary; font-size: 21rpx; }.reviewer-sheet { min-height: 60vh; max-height: 78vh; background: #fff; padding: 28rpx 32rpx calc(34rpx + env(safe-area-inset-bottom)); }.sheet-title-row { display: flex; align-items: center; justify-content: space-between; }.reviewer-feedback { display: flex; align-items: center; gap: 8rpx; margin: 12rpx 0; padding: 12rpx 16rpx; border-radius: 14rpx; background: #edf7ee; color: #2e7d32; font-size: 22rpx; }.search-state { min-height: 360rpx; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16rpx; color: $text-secondary; text-align: center; }.search-emoji { font-size: 56rpx; }.reviewer-results { height: 520rpx; margin-top: 18rpx; }.reviewer-result { display: flex; align-items: center; gap: 16rpx; padding: 20rpx 4rpx; border-bottom: 1rpx solid #eee; }.student-avatar { width: 68rpx; height: 68rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: $primary-gradient; color: #fff; font-size: 30rpx; font-weight: 800; }.student-copy { flex: 1; }.student-name { display: block; font-weight: 800; font-size: 26rpx; }
</style>
