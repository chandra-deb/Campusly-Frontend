import type { AcademicLevel, ActivityEntryMode, ActivityRegistrationMode } from '@/app/data/models/activity.models';
import type {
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
    registrationMode?: ActivityRegistrationMode;
    teamSizeMin?: string;
    teamSizeMax?: string;
    maxTeams?: string;
    maxWaitlistedTeams?: string;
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

function positiveInteger(value?: string): number | undefined {
    if (!value || !value.trim()) return undefined;
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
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

    base.registration_open = new Date(form.registrationOpen ?? '').toISOString();
    base.registration_close = new Date(form.registrationClose ?? '').toISOString();

    const isTeam = form.registrationMode === 'TEAM';
    base.registration_mode = isTeam ? 'TEAM' : 'INDIVIDUAL';
    base.has_waitlist = form.hasWaitlist;

    if (isTeam) {
        // CAMS validate_team_settings rejects approval, questionnaires,
        // priority allocation, member invites and individual capacity fields
        // in team mode. The wizard clears them and the payload keeps them off.
        const min = positiveInteger(form.teamSizeMin);
        const max = positiveInteger(form.teamSizeMax);
        if (min !== undefined) base.team_size_min = min;
        if (max !== undefined) base.team_size_max = max;
        const maxTeams = positiveInteger(form.maxTeams);
        if (maxTeams !== undefined) base.max_teams = maxTeams;
        if (form.hasWaitlist) {
            const maxWaitingTeams = positiveInteger(form.maxWaitlistedTeams);
            if (maxWaitingTeams !== undefined) base.max_waitlisted_teams = maxWaitingTeams;
        }
        base.priority_departments = [];
        base.priority_academic_levels = [];
        base.requires_approval = false;
        return base;
    }

    if (form.maxParticipants) base.max_participants = Number(form.maxParticipants);
    if (form.hasWaitlist && form.waitlistMax) base.waitlist_max = Number(form.waitlistMax);
    base.priority_departments = form.priorityDepartments;
    base.priority_academic_levels = form.priorityAcademicLevels;
    base.requires_approval = form.requiresApproval;
    if (form.requiresApproval) {
        if (form.questionnaireSchema) base.questionnaire_schema = form.questionnaireSchema;
        if (form.reviewerEmails.length) base.reviewer_emails = form.reviewerEmails;
    }

    return base;
}
