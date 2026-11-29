import type { ActivityEntryMode } from '@/app/data/models/activity.models';
import type {
    AcademicLevel,
    CreateActivityPayload,
    CreateQuestionPayload,
} from '@/app/data/models/president.models';

export interface CreateActivityFormValues {
    orgId: number;
    title: string;
    description?: string;
    category?: string;
    type: string;
    requiredPlatformForCompetition?: string;
    maxParticipants?: string;
    hasWaitlist: boolean;
    waitlistMax?: string;
    registrationOpen?: string;
    registrationClose?: string;
    priorityDepartments: string[];
    priorityAcademicLevels: AcademicLevel[];
    requiresApproval: boolean;
    questionnaireSchema?: { questions: CreateQuestionPayload[] };
    reviewerEmails: string[];
}

/**
 * Walk-in activities record participation at check-in, so the backend rejects
 * advance-registration settings. Only core activity fields are sent for them.
 */
export function buildCreateActivityPayload(
    form: CreateActivityFormValues,
    entryMode: ActivityEntryMode,
): CreateActivityPayload {
    const base: CreateActivityPayload = {
        org_id: form.orgId,
        title: form.title.trim(),
        type: form.type,
        entry_mode: entryMode,
    };
    const description = form.description?.trim();
    if (description) base.description = description;
    if (form.category) base.category = form.category;

    if (entryMode === 'WALK_IN') return base;

    if (form.requiredPlatformForCompetition) {
        base.required_platform_for_competition = form.requiredPlatformForCompetition;
    }
    if (form.maxParticipants) base.max_participants = Number(form.maxParticipants);
    base.has_waitlist = form.hasWaitlist;
    if (form.hasWaitlist && form.waitlistMax) base.waitlist_max = Number(form.waitlistMax);

    base.registration_open = new Date(form.registrationOpen ?? '').toISOString();
    base.registration_close = new Date(form.registrationClose ?? '').toISOString();
    base.priority_departments = form.priorityDepartments;
    base.priority_academic_levels = form.priorityAcademicLevels;
    base.requires_approval = form.requiresApproval;
    if (form.requiresApproval) {
        if (form.questionnaireSchema) base.questionnaire_schema = form.questionnaireSchema;
        if (form.reviewerEmails.length) base.reviewer_emails = form.reviewerEmails;
    }

    return base;
}
