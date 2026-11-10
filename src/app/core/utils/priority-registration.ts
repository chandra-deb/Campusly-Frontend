import type { RegistrationResultResponse, StudentRegistrationStatus, UserRegistrationState } from '../../data/models/activity.models';

export const ACADEMIC_LEVEL_LABELS = {
    BACHELOR: "Bachelor's",
    MASTER: "Master's",
    PHD: 'PhD',
} as const;

export function registrationResultState(result: RegistrationResultResponse): UserRegistrationState {
    switch (result.status) {
        case 'REGISTERED': return 'REGISTERED';
        case 'PENDING_PRIORITY': return 'PENDING_PRIORITY';
        case 'WAITLIST':
        case 'WAITLISTED': return 'WAITLISTED';
        case 'NOT_SELECTED': return 'NOT_SELECTED';
        default: return 'NOT_REGISTERED';
    }
}

export function priorityAllocationPhase(
    status: Pick<StudentRegistrationStatus, 'allocation_finalized' | 'final_position_at'>,
    now = Date.now(),
): 'finalized' | 'scheduled' | 'awaiting' {
    if (status.allocation_finalized) return 'finalized';
    const scheduledAt = Date.parse(status.final_position_at ?? '');
    return Number.isFinite(scheduledAt) && now < scheduledAt ? 'scheduled' : 'awaiting';
}
