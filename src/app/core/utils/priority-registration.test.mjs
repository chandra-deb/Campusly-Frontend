import test from 'node:test';
import assert from 'node:assert/strict';
import { priorityAllocationPhase, registrationResultState } from './priority-registration.ts';
import {
    mapActivityDetailWithStatus,
    mapActivityRegistrationsResponse,
    mapMyRegistrationsResponse,
    mapRegistrationResultResponse,
    mapStudentRegistrationStatus,
} from '../../data/models/activity.models.ts';

const scheduled = '2026-12-10T00:01:00Z';

test('accepted priority applications stay pending, with no promised seat or position', () => {
    const receipt = mapRegistrationResultResponse({
        status: 'PENDING_PRIORITY', ticket_number: 42, waitlist_position: null,
        final_position_at: scheduled, allocation_finalized: false,
        priority_finalized_at: null, is_student_level_priority: true,
    });
    assert.equal(registrationResultState(receipt), 'PENDING_PRIORITY');
    assert.equal(receipt.waitlist_position, null);
    assert.equal(receipt.ticket_number, 42);
    assert.equal(receipt.is_student_level_priority, true);
    assert.equal(receipt.priority_finalized_at, null);
});

test('scheduled time never confirms allocation, even with persistence complete', () => {
    const status = mapStudentRegistrationStatus({
        user_state: 'PENDING_PRIORITY', is_pending: false,
        final_position_at: scheduled, allocation_finalized: false,
        actions: { can_withdraw: true },
    });
    assert.equal(status.user_state, 'PENDING_PRIORITY');
    assert.equal(status.is_pending, false);
    assert.equal(status.actions.can_withdraw, true);
    assert.equal(priorityAllocationPhase(status, Date.parse(scheduled) - 1), 'scheduled');
    assert.equal(priorityAllocationPhase(status, Date.parse(scheduled)), 'awaiting');
    assert.equal(priorityAllocationPhase(status, Date.parse(scheduled) + 86400000), 'awaiting');
    assert.equal(priorityAllocationPhase({ ...status, allocation_finalized: true }), 'finalized');
});

test('final outcomes and ordinary waitlist compatibility survive mapping', () => {
    for (const state of ['REGISTERED', 'WAITLISTED', 'NOT_SELECTED', 'PREVIOUSLY_WITHDRAWN', 'REJECTED']) {
        const status = mapStudentRegistrationStatus({ user_state: state, allocation_finalized: true, priority_finalized_at: scheduled });
        assert.equal(status.user_state, state);
        assert.equal(status.priority_finalized_at, scheduled);
    }
    assert.equal(registrationResultState(mapRegistrationResultResponse({ status: 'WAITLIST' })), 'WAITLISTED');
    assert.equal(registrationResultState(mapRegistrationResultResponse({ status: 'REGISTERED' })), 'REGISTERED');
    assert.equal(registrationResultState(mapRegistrationResultResponse({ status: 'NOT_SELECTED' })), 'NOT_SELECTED');
});

test('academic-level-only, combined, and ordinary activity configuration survives the API boundary', () => {
    for (const [departments, levels, mode] of [
        [[], ['MASTER', 'PHD'], 'ACADEMIC_LEVEL'],
        [['AI'], ['BACHELOR'], 'COMBINED'],
        [['CST'], [], 'MAJOR'],
        [[], [], 'NONE'],
    ]) {
        const detail = mapActivityDetailWithStatus({
            priority_departments: departments, priority_academic_levels: levels, priority_mode: mode,
            registration_status: { user_state: 'NOT_REGISTERED', activity_state: 'REGISTRATION_NOT_STARTED' },
        });
        assert.deepEqual(detail.priority_academic_levels, levels);
        assert.deepEqual(detail.priority_departments, departments);
        assert.equal(detail.priority_mode, mode);
        assert.equal(detail.registration_status.activity_state, 'REGISTRATION_NOT_STARTED');
    }
});

test('student and president lists keep pending counts separate from confirmed participants', () => {
    const registrations = [{ id: 1, status: 'REGISTERED' }, { id: 2, status: 'PENDING_PRIORITY' }, { id: 3, status: 'NOT_SELECTED' }];
    const student = mapMyRegistrationsResponse({ registrations, total_registered: 1, total_pending_priority: 1 });
    assert.equal(student.total_registered, 1);
    assert.equal(student.total_pending_priority, 1);
    assert.deepEqual(student.registrations.map(r => r.status), ['REGISTERED', 'PENDING_PRIORITY', 'NOT_SELECTED']);
    const president = mapActivityRegistrationsResponse({ registrations, registered_count: 1, pending_priority_count: 1, final_position_at: scheduled, allocation_finalized: true });
    assert.equal(president.registered_count, 1);
    assert.equal(president.pending_priority_count, 1);
    assert.equal(president.allocation_finalized, true);
    assert.equal(president.final_position_at, scheduled);
    assert.equal(mapMyRegistrationsResponse(null).total_pending_priority, 0);
});
