import type {
    QuestionnaireQuestion,
    TrackQuestionnaireSchema,
} from '@/app/data/models/activity.models';

export interface QuestionnaireValidationIssue {
    questionId: string;
    label: string;
    reason: string;
}

function isBlankString(value: unknown): boolean {
    return typeof value !== 'string' || value.trim().length === 0;
}

function normalizeAnswer(question: QuestionnaireQuestion, value: unknown): unknown {
    if (value === null || value === undefined) {
        return undefined;
    }

    if (question.type === 'multi_choice') {
        const selected = Array.isArray(value)
            ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            : [];
        return selected.length ? selected : undefined;
    }

    if (question.type === 'boolean') {
        return typeof value === 'boolean' ? value : undefined;
    }

    if (question.type === 'number') {
        if (typeof value === 'number' && Number.isFinite(value)) {
            return value;
        }

        if (typeof value === 'string' && value.trim().length) {
            const parsed = Number(value);
            return Number.isFinite(parsed) ? parsed : undefined;
        }

        return undefined;
    }

    if (typeof value === 'string') {
        const trimmed = value.trim();
        return trimmed.length ? trimmed : undefined;
    }

    return undefined;
}

function isRequiredAnswerMissing(question: QuestionnaireQuestion, value: unknown): boolean {
    if (!question.required) {
        return false;
    }

    if (question.type === 'multi_choice') {
        return !Array.isArray(value) || value.length === 0;
    }

    if (question.type === 'boolean') {
        return typeof value !== 'boolean';
    }

    if (question.type === 'number') {
        return typeof value !== 'number' || Number.isNaN(value);
    }

    return isBlankString(value);
}

export function questionnaireHasQuestions(
    schema: TrackQuestionnaireSchema | null | undefined,
): boolean {
    return Boolean(schema?.questions?.length);
}

export function normalizeQuestionnaireAnswers(
    schema: TrackQuestionnaireSchema | null | undefined,
    answers: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
    if (!schema?.questions?.length || !answers) {
        return {};
    }

    const next: Record<string, unknown> = {};
    schema.questions.forEach((question) => {
        const normalized = normalizeAnswer(question, answers[question.id]);
        if (normalized !== undefined) {
            next[question.id] = normalized;
        }
    });

    return next;
}

export function validateQuestionnaireAnswers(
    schema: TrackQuestionnaireSchema | null | undefined,
    answers: Record<string, unknown> | null | undefined,
): QuestionnaireValidationIssue[] {
    if (!schema?.questions?.length) {
        return [];
    }

    const normalized = normalizeQuestionnaireAnswers(schema, answers);
    const issues: QuestionnaireValidationIssue[] = [];

    schema.questions.forEach((question) => {
        const value = normalized[question.id];

        if (isRequiredAnswerMissing(question, value)) {
            issues.push({
                questionId: question.id,
                label: question.label,
                reason: 'This answer is required.',
            });
            return;
        }

        if (value === undefined) {
            return;
        }

        if (typeof value === 'string') {
            if (question.min_length != null && value.length < question.min_length) {
                issues.push({
                    questionId: question.id,
                    label: question.label,
                    reason: `Use at least ${question.min_length} characters.`,
                });
            }

            if (question.max_length != null && value.length > question.max_length) {
                issues.push({
                    questionId: question.id,
                    label: question.label,
                    reason: `Keep this under ${question.max_length} characters.`,
                });
            }
        }

        if (typeof value === 'number') {
            if (question.min_value != null && value < question.min_value) {
                issues.push({
                    questionId: question.id,
                    label: question.label,
                    reason: `Use a value of at least ${question.min_value}.`,
                });
            }

            if (question.max_value != null && value > question.max_value) {
                issues.push({
                    questionId: question.id,
                    label: question.label,
                    reason: `Use a value no greater than ${question.max_value}.`,
                });
            }
        }

        if (
            question.type === 'single_choice'
            && Array.isArray(question.options)
            && typeof value === 'string'
            && !question.options.includes(value)
        ) {
            issues.push({
                questionId: question.id,
                label: question.label,
                reason: 'Select one of the provided options.',
            });
        }

        if (
            question.type === 'multi_choice'
            && Array.isArray(question.options)
            && Array.isArray(value)
            && value.some((item) => !question.options?.includes(item))
        ) {
            issues.push({
                questionId: question.id,
                label: question.label,
                reason: 'One or more selected options are invalid.',
            });
        }
    });

    return issues;
}

export function describeQuestionnaireIssues(issues: QuestionnaireValidationIssue[]): string {
    if (!issues.length) {
        return '';
    }

    if (issues.length === 1) {
        return `${issues[0].label}: ${issues[0].reason}`;
    }

    return `${issues[0].label}: ${issues[0].reason} (+${issues.length - 1} more)`;
}
