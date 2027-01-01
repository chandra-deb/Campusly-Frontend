import type { ProposalValidationErrorItem, V2Action } from '../../models/chat.models';

const V2_ACTION_TYPES: ReadonlySet<string> = new Set([
    'create_activity_bundle',
    'update_activity',
    'publish_activity',
    'add_session',
    'update_session',
    'delete_session',
    'create_attendance_window',
    'extend_attendance_window',
    'activate_attendance_window',
    'deactivate_attendance_window',
    'assign_session_volunteers',
    'remove_session_volunteer',
    'post_group_notice',
    'answer_group_escalation',
    'resolve_group_conflict',
    'dismiss_group_escalation',
    'add_group_knowledge',
    'update_group_knowledge',
    'remove_group_knowledge',
    'add_org_member',
    'update_org_member_powers',
    'update_org_member_title',
    'remove_org_member',
    'assign_acting_president',
    'revoke_acting_president',
    'add_org_group_leader',
    'submit_president_request',
    'schedule_action',
    'reschedule_scheduled_action',
    'cancel_scheduled_action',
    'resume_scheduled_action',
]);

const ACTIVITY_TYPES: ReadonlySet<string> = new Set([
    'GENERAL',
    'COMPETITION',
    'WORKSHOP',
    'SEMINAR',
    'VOLUNTEER',
]);
const ENTRY_MODES: ReadonlySet<string> = new Set(['REGISTERED', 'WALK_IN']);
const REGISTRATION_MODES: ReadonlySet<string> = new Set(['INDIVIDUAL', 'TEAM']);
const PLATFORM_TYPES: ReadonlySet<string> = new Set([
    'HACKERRANK',
    'LEETCODE',
    'CODEFORCES',
    'CODECHEF',
    'CUSTOM',
]);
const ATTENDANCE_MODES: ReadonlySet<string> = new Set(['STATIC_QR', 'VOLUNTEER']);
const RELATIVE_ANCHORS: ReadonlySet<string> = new Set([
    'activity_start',
    'activity_end',
    'session_start',
    'session_end',
    'registration_open',
    'registration_close',
]);
const STALE_POLICIES: ReadonlySet<string> = new Set(['pause_on_change', 'auto_shift_only']);
const SCHEDULABLE_ACTION_TYPES: ReadonlySet<string> = new Set([
    'post_group_notice',
    'publish_activity',
    'update_activity',
    'add_session',
    'update_session',
    'create_attendance_window',
    'extend_attendance_window',
    'activate_attendance_window',
    'deactivate_attendance_window',
    'assign_session_volunteers',
    'remove_session_volunteer',
    'add_group_knowledge',
    'update_group_knowledge',
    'remove_group_knowledge',
]);
const MEMBER_REQUEST_INNER_TYPES: ReadonlySet<string> = new Set([
    'publish_activity',
    'grant_org_member_powers',
    'add_org_group_leader',
    'post_group_notice',
    'schedule_action',
]);
const STEP_REF_PATTERN = /^[a-z0-9_-]{1,32}$/;

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function makeDraftValidationError(
    actionIndex: number,
    field: string | null,
    fieldPath: string,
    code: string,
    message: string,
): ProposalValidationErrorItem {
    return {
        action_index: actionIndex,
        field,
        field_path: fieldPath,
        code,
        message,
    };
}

export function canonicalizeForCompare(value: unknown): string {
    if (value === null || value === undefined) return 'null';
    if (typeof value !== 'object') return JSON.stringify(value) ?? 'null';
    if (Array.isArray(value)) {
        return `[${value.map((item) => canonicalizeForCompare(item)).join(',')}]`;
    }
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
        .filter((key) => record[key] !== undefined)
        .sort();
    const parts: string[] = [];
    for (const key of keys) {
        parts.push(`${JSON.stringify(key)}:${canonicalizeForCompare(record[key])}`);
    }
    return `{${parts.join(',')}}`;
}

function pushEditedPath(out: string[], path: string): void {
    if (path && !out.includes(path)) out.push(path);
}

function isScalarList(values: readonly unknown[]): boolean {
    for (const item of values) {
        if (Array.isArray(item) || isPlainRecord(item)) return false;
    }
    return true;
}

function extractStableItemKeys(items: readonly unknown[]): string[] | null {
    if (items.length === 0) return null;
    for (const item of items) {
        if (!isPlainRecord(item)) return null;
    }
    const candidates: Array<{ field: string; lower: boolean }> = [
        { field: 'step_ref', lower: false },
        { field: 'scheduled_action_id', lower: false },
        { field: 'role_label', lower: true },
        { field: 'session_date', lower: false },
    ];
    for (const { field, lower } of candidates) {
        const keys: string[] = [];
        const seen = new Set<string>();
        let valid = true;
        for (const item of items) {
            const raw = (item as Record<string, unknown>)[field];
            if (typeof raw !== 'string' || !raw.trim()) {
                valid = false;
                break;
            }
            const key = lower ? raw.trim().toLowerCase() : raw.trim();
            if (seen.has(key)) {
                valid = false;
                break;
            }
            seen.add(key);
            keys.push(key);
        }
        if (valid) return keys;
    }
    return null;
}

function collectObjectListDiffs(
    baseline: readonly unknown[],
    candidate: readonly unknown[],
    path: string,
    out: string[],
): void {
    const baseKeys = extractStableItemKeys(baseline);
    const currKeys = extractStableItemKeys(candidate);
    if (baseKeys && currKeys) {
        const sameOrder =
            baseKeys.length === currKeys.length &&
            baseKeys.every((key, index) => currKeys[index] === key);
        if (sameOrder) {
            for (let index = 0; index < candidate.length; index += 1) {
                collectEditedPaths(baseline[index], candidate[index], `${path}[${index}]`, out);
            }
            return;
        }
        const baseByKey = new Map<string, unknown>();
        for (let index = 0; index < baseKeys.length; index += 1) {
            baseByKey.set(baseKeys[index], baseline[index]);
        }
        const currKeySet = new Set(currKeys);
        const baseKeySet = new Set(baseKeys);
        const removedAny = baseKeys.some((key) => !currKeySet.has(key));
        const sharedBase = baseKeys.filter((key) => currKeySet.has(key));
        const sharedCurr = currKeys.filter((key) => baseKeySet.has(key));
        const reordered =
            sharedBase.length !== sharedCurr.length ||
            sharedBase.some((key, index) => sharedCurr[index] !== key);
        if (removedAny || reordered) {
            pushEditedPath(out, path);
        }
        for (let index = 0; index < currKeys.length; index += 1) {
            const key = currKeys[index];
            if (!baseByKey.has(key)) {
                pushEditedPath(out, `${path}[${index}]`);
            } else {
                collectEditedPaths(baseByKey.get(key), candidate[index], `${path}[${index}]`, out);
            }
        }
        return;
    }

    if (baseline.length !== candidate.length) {
        pushEditedPath(out, path);
        return;
    }
    for (let index = 0; index < candidate.length; index += 1) {
        collectEditedPaths(baseline[index], candidate[index], `${path}[${index}]`, out);
    }
}

const TECHNICAL_EDIT_DIFF_KEYS: ReadonlySet<string> = new Set([
    'expected_version',
    'expected_facts_version',
    'expected_edit_rev',
    'expected_resolved_run_at',
]);

/**
 * Collect deterministic `user_edited_paths` by diffing patched actions against
 * the AI baseline. Mirrors `campusly-ai-engine/src/campusly_ai/proposals/diff.py`.
 */
export function collectEditedPaths(
    baseline: unknown,
    candidate: unknown,
    path = 'actions',
    out: string[] = [],
): string[] {
    if (canonicalizeForCompare(baseline) === canonicalizeForCompare(candidate)) {
        return out;
    }
    if (Array.isArray(baseline) && Array.isArray(candidate)) {
        if (isScalarList(baseline) && isScalarList(candidate)) {
            pushEditedPath(out, path);
            return out;
        }
        collectObjectListDiffs(baseline, candidate, path, out);
        return out;
    }
    if (isPlainRecord(baseline) && isPlainRecord(candidate)) {
        const keySet = new Set<string>([...Object.keys(baseline), ...Object.keys(candidate)]);
        const keys = Array.from(keySet).sort();
        for (const key of keys) {
            if (TECHNICAL_EDIT_DIFF_KEYS.has(key)) continue;
            const nextPath = path ? `${path}.${key}` : key;
            const hasBaseline = Object.prototype.hasOwnProperty.call(baseline, key);
            const hasCandidate = Object.prototype.hasOwnProperty.call(candidate, key);
            if (!hasBaseline || !hasCandidate) {
                pushEditedPath(out, nextPath);
                continue;
            }
            const bVal = baseline[key];
            const cVal = candidate[key];
            if (canonicalizeForCompare(bVal) === canonicalizeForCompare(cVal)) {
                continue;
            }
            if (
                (isPlainRecord(bVal) || Array.isArray(bVal)) &&
                (isPlainRecord(cVal) || Array.isArray(cVal))
            ) {
                collectEditedPaths(bVal, cVal, nextPath, out);
            } else {
                pushEditedPath(out, nextPath);
            }
        }
        return out;
    }
    pushEditedPath(out, path);
    return out;
}

export function checkDraftActionTypeLock(
    currentActions: readonly unknown[],
    candidateActions: readonly unknown[],
): ProposalValidationErrorItem | null {
    const currentTypes = currentActions.map((action) =>
        isPlainRecord(action) && typeof action.type === 'string' ? action.type : null,
    );
    if (currentTypes.length === 0) return null;
    const candidateTypes = candidateActions.map((action) =>
        isPlainRecord(action) && typeof action.type === 'string' ? action.type : null,
    );

    if (currentTypes.every((type) => type === 'schedule_action')) {
        if (
            candidateTypes.length === 0 ||
            !candidateTypes.every((type) => type === 'schedule_action')
        ) {
            return makeDraftValidationError(
                0,
                'type',
                'actions[0].type',
                'action_type_change_unsupported',
                'Direct edits can add, remove, or edit schedule steps but cannot switch action types.',
            );
        }
        return null;
    }

    const same =
        currentTypes.length === candidateTypes.length &&
        currentTypes.every((type, index) => candidateTypes[index] === type);
    if (!same) {
        return makeDraftValidationError(
            0,
            'type',
            'actions[0].type',
            'action_type_change_unsupported',
            'Direct edits cannot switch top-level action types.',
        );
    }
    return null;
}

type PushError = (suffix: string, code: string, message: string, field?: string | null) => void;

function validateSessionSpec(
    raw: unknown,
    suffix: string,
    push: PushError,
): void {
    if (!isPlainRecord(raw)) {
        push(suffix, 'model_type', 'session must be an object');
        return;
    }
    checkString(raw, 'session_date', `${suffix}.session_date`, push, { required: true });
    checkString(raw, 'start_time', `${suffix}.start_time`, push, { required: true });
    checkString(raw, 'end_time', `${suffix}.end_time`, push, { required: true });
    if (raw.location !== undefined && raw.location !== null && typeof raw.location !== 'string') {
        push(`${suffix}.location`, 'string_type', 'location must be a string');
    }
    const startMs = typeof raw.start_time === 'string' ? Date.parse(raw.start_time) : Number.NaN;
    const endMs = typeof raw.end_time === 'string' ? Date.parse(raw.end_time) : Number.NaN;
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs <= startMs) {
        push(`${suffix}.end_time`, 'value_error', 'session end_time must be after start_time');
    }
}

function checkString(
    record: Record<string, unknown>,
    key: string,
    suffix: string,
    push: PushError,
    options: {
        required?: boolean;
        nullable?: boolean;
        minLength?: number;
        maxLength?: number;
        pattern?: RegExp;
        patternMessage?: string;
    } = {},
): void {
    const value = record[key];
    if (value === undefined || value === null) {
        if (options.nullable) return;
        if (options.required ?? true) {
            push(suffix, 'missing', `Field '${suffix}' is required`);
        }
        return;
    }
    if (typeof value !== 'string') {
        push(suffix, 'string_type', 'Input should be a valid string');
        return;
    }
    const trimmed = value.trim();
    const minLength = options.minLength ?? 1;
    if (trimmed.length < minLength) {
        push(
            suffix,
            'string_too_short',
            minLength > 1
                ? `Field '${suffix}' must be at least ${minLength} characters`
                : `Field '${suffix}' must not be blank`,
        );
        return;
    }
    if (options.maxLength !== undefined && trimmed.length > options.maxLength) {
        push(suffix, 'string_too_long', `Field '${suffix}' must be at most ${options.maxLength} characters`);
        return;
    }
    if (options.pattern && !options.pattern.test(trimmed)) {
        push(suffix, 'string_pattern_mismatch', options.patternMessage ?? `Field '${suffix}' has an invalid format`);
    }
}

function checkEnum(
    record: Record<string, unknown>,
    key: string,
    suffix: string,
    allowed: ReadonlySet<string>,
    push: PushError,
    options: { required?: boolean; nullable?: boolean } = {},
): void {
    const value = record[key];
    if (value === undefined || value === null) {
        if (options.nullable) return;
        if (options.required ?? true) {
            push(suffix, 'missing', `Field '${suffix}' is required`);
        }
        return;
    }
    if (typeof value !== 'string' || !allowed.has(value)) {
        push(suffix, 'enum', `Input should be one of ${Array.from(allowed).join(', ')}`);
    }
}

function checkInt(
    record: Record<string, unknown>,
    key: string,
    suffix: string,
    push: PushError,
    options: {
        required?: boolean;
        nullable?: boolean;
        gt?: number;
        ge?: number;
        le?: number;
    } = {},
): number | null {
    const value = record[key];
    if (value === undefined || value === null) {
        if (options.nullable) return null;
        if (options.required ?? true) {
            push(suffix, 'missing', `Field '${suffix}' is required`);
        }
        return null;
    }
    if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
        push(suffix, 'int_type', 'Input should be a valid integer');
        return null;
    }
    if (options.gt !== undefined && value <= options.gt) {
        push(suffix, 'greater_than', `Input should be greater than ${options.gt}`);
        return null;
    }
    if (options.ge !== undefined && value < options.ge) {
        push(suffix, 'greater_than_equal', `Input should be greater than or equal to ${options.ge}`);
        return null;
    }
    if (options.le !== undefined && value > options.le) {
        push(suffix, 'less_than_equal', `Input should be less than or equal to ${options.le}`);
        return null;
    }
    return value;
}

function checkPositiveInt(
    record: Record<string, unknown>,
    key: string,
    suffix: string,
    push: PushError,
    options: { required?: boolean; nullable?: boolean; le?: number } = {},
): void {
    checkInt(record, key, suffix, push, {
        required: options.required,
        nullable: options.nullable,
        gt: 0,
        le: options.le,
    });
}

function checkBoolean(
    record: Record<string, unknown>,
    key: string,
    suffix: string,
    push: PushError,
    options: { required?: boolean } = {},
): void {
    const value = record[key];
    if (value === undefined || value === null) {
        if (options.required ?? false) {
            push(suffix, 'missing', `Field '${suffix}' is required`);
        }
        return;
    }
    if (typeof value !== 'boolean') {
        push(suffix, 'bool_parsing', 'Input should be a valid boolean');
    }
}

function validateUuidList(
    record: Record<string, unknown>,
    key: string,
    suffix: string,
    push: PushError,
    options: { minLength?: number; maxLength?: number } = {},
): void {
    const value = record[key];
    if (!Array.isArray(value)) {
        push(suffix, 'missing', `Field '${suffix}' is required`);
        return;
    }
    const minLen = options.minLength ?? 1;
    const maxLen = options.maxLength ?? 10;
    if (value.length < minLen) {
        push(suffix, 'too_short', `List should have at least ${minLen} item${minLen === 1 ? '' : 's'}`);
        return;
    }
    if (value.length > maxLen) {
        push(suffix, 'too_long', `List should have at most ${maxLen} items`);
        return;
    }
    const seen = new Set<string>();
    value.forEach((item, index) => {
        if (typeof item !== 'string' || !item.trim()) {
            push(`${suffix}[${index}]`, 'string_type', 'UUID string expected');
            return;
        }
        const trimmed = item.trim();
        if (seen.has(trimmed)) {
            push(`${suffix}[${index}]`, 'value_error', `Duplicate UUID ${trimmed}`);
        }
        seen.add(trimmed);
    });
}

function validateLaunchNotice(
    raw: unknown,
    suffix: string,
    createGroup: unknown,
    powers: ReadonlySet<string>,
    push: PushError,
): void {
    if (!isPlainRecord(raw)) {
        push(suffix, 'model_type', 'post_publish_notice must be an object');
        return;
    }
    validateUuidList(raw, 'conversation_ids', `${suffix}.conversation_ids`, push, {
        minLength: 1,
        maxLength: 25,
    });
    checkString(raw, 'text', `${suffix}.text`, push, { required: true, maxLength: 2000 });
    if (raw.title !== undefined && raw.title !== null && typeof raw.title !== 'string') {
        push(`${suffix}.title`, 'string_type', 'Input should be a valid string');
    }
    const hasKnowledgeWithoutToggle =
        (raw.knowledge_topic !== undefined && raw.knowledge_topic !== null) ||
        (raw.knowledge_statement !== undefined && raw.knowledge_statement !== null);
    if (raw.save_as_knowledge !== true && hasKnowledgeWithoutToggle) {
        push(
            `${suffix}.knowledge_statement`,
            'value_error',
            'knowledge_topic and knowledge_statement must be omitted or null when save_as_knowledge is false',
        );
    }
    if (raw.include_created_group === true && createGroup === false) {
        push(
            `${suffix}.include_created_group`,
            'value_error',
            'post_publish_notice.include_created_group requires create_group=true',
        );
    }
    if (!powers.has('group_notice.send')) {
        push(suffix, 'missing_power', "Missing required power 'group_notice.send'.");
    }
}

function validateCommonPostGroupNotice(
    raw: Record<string, unknown>,
    suffix: string,
    powers: ReadonlySet<string>,
    push: PushError,
    options: { minTargets?: number; maxTargets?: number; inner?: boolean } = {},
): void {
    const prefix = suffix ? `${suffix}.` : '';
    const cids = raw.conversation_ids;
    const minLen = options.minTargets ?? 1;
    const maxLen = options.maxTargets ?? 25;
    const includeParent = options.inner === true && raw.include_parent_created_group === true;
    if (!Array.isArray(cids)) {
        push(`${prefix}conversation_ids`, 'missing', 'conversation_ids is required');
    } else {
        const totalTargets = cids.length + (includeParent ? 1 : 0);
        if (totalTargets < minLen) {
            push(
                `${prefix}conversation_ids`,
                'too_short',
                `Notice targets must contain at least ${minLen} item`,
            );
        }
        if (totalTargets > maxLen) {
            push(
                `${prefix}conversation_ids`,
                'too_long',
                `Notice targets must contain at most ${maxLen} items`,
            );
        }
        cids.forEach((item, index) => {
            if (typeof item !== 'string' || !item.trim()) {
                push(
                    `${prefix}conversation_ids[${index}]`,
                    'string_type',
                    'UUID string expected',
                );
            }
        });
    }
    checkString(raw, 'text', `${prefix}text`, push, { required: true, maxLength: 2000 });
    if (raw.save_as_knowledge !== true) {
        const hasKnowledge =
            (raw.knowledge_topic !== undefined && raw.knowledge_topic !== null) ||
            (raw.knowledge_statement !== undefined && raw.knowledge_statement !== null) ||
            (raw.knowledge_activity_id !== undefined && raw.knowledge_activity_id !== null);
        if (hasKnowledge) {
            push(
                `${prefix}knowledge_statement`,
                'value_error',
                'knowledge fields must be omitted or null when save_as_knowledge is false',
            );
        }
    }
    if (raw.linked_activity_id !== undefined && raw.linked_activity_id !== null) {
        checkPositiveInt(raw, 'linked_activity_id', `${prefix}linked_activity_id`, push);
        if (raw.expected_facts_version === undefined || raw.expected_facts_version === null) {
            push(
                `${prefix}expected_facts_version`,
                'value_error',
                'expected_facts_version is required when linked_activity_id is set',
            );
        }
    } else if (raw.expected_facts_version !== undefined && raw.expected_facts_version !== null) {
        push(
            `${prefix}expected_facts_version`,
            'value_error',
            'expected_facts_version must be omitted when linked_activity_id is null',
        );
    }
    if (raw.expected_facts_version !== undefined && raw.expected_facts_version !== null) {
        if (
            typeof raw.expected_facts_version !== 'string' ||
            !raw.expected_facts_version.trim()
        ) {
            push(
                `${prefix}expected_facts_version`,
                'string_type',
                'expected_facts_version must be a non-empty string',
            );
        }
    }
    if (!powers.has('group_notice.send')) {
        if (options.inner) {
            push('action.type', 'missing_power', "Missing required power 'group_notice.send'.");
        } else {
            push('type', 'missing_power', "Missing required power 'group_notice.send'.");
        }
    }
}

function validateUpdateActivityPatch(
    patch: unknown,
    suffix: string,
    push: PushError,
): void {
    if (!isPlainRecord(patch)) {
        push(suffix, 'model_type', 'patch must be an object');
        return;
    }
    if (Object.keys(patch).length === 0) {
        push(suffix, 'value_error', 'At least one editable field must be provided');
        return;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'title')) {
        const value = patch.title;
        if (value === null || typeof value !== 'string' || value.trim().length < 3) {
            push(`${suffix}.title`, 'value_error', "'title' must be between 3 and 255 characters");
        }
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'max_participants')) {
        checkInt(patch, 'max_participants', `${suffix}.max_participants`, push, {
            required: false,
            nullable: true,
            gt: 0,
        });
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'waitlist_max')) {
        checkInt(patch, 'waitlist_max', `${suffix}.waitlist_max`, push, {
            required: false,
            nullable: true,
            gt: 0,
        });
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'type')) {
        if (patch.type === null) {
            push(`${suffix}.type`, 'value_error', "'type' cannot be null");
        } else {
            checkEnum(patch, 'type', `${suffix}.type`, ACTIVITY_TYPES, push, {
                required: false,
                nullable: false,
            });
        }
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'entry_mode')) {
        if (patch.entry_mode === null) {
            push(`${suffix}.entry_mode`, 'value_error', "'entry_mode' cannot be null");
        } else {
            checkEnum(patch, 'entry_mode', `${suffix}.entry_mode`, ENTRY_MODES, push, {
                required: false,
                nullable: false,
            });
        }
    }
    for (const boolKey of ['has_waitlist', 'requires_approval'] as const) {
        if (!Object.prototype.hasOwnProperty.call(patch, boolKey)) continue;
        if (patch[boolKey] === null) {
            push(`${suffix}.${boolKey}`, 'value_error', `'${boolKey}' cannot be null`);
        } else if (typeof patch[boolKey] !== 'boolean') {
            push(`${suffix}.${boolKey}`, 'bool_parsing', 'Input should be a valid boolean');
        }
    }
    if (
        Object.prototype.hasOwnProperty.call(patch, 'role_label') &&
        patch.role_label !== null
    ) {
        if (typeof patch.role_label !== 'string' || !patch.role_label.trim()) {
            push(`${suffix}.role_label`, 'value_error', "'role_label' must be between 1 and 60 non-blank characters");
        }
    }
    for (const nullableStringKey of ['description', 'category', 'registration_open', 'registration_close'] as const) {
        if (
            Object.prototype.hasOwnProperty.call(patch, nullableStringKey) &&
            patch[nullableStringKey] !== null &&
            typeof patch[nullableStringKey] !== 'string'
        ) {
            push(`${suffix}.${nullableStringKey}`, 'string_type', 'Input should be a valid string');
        }
    }
    for (const listKey of ['priority_departments', 'priority_academic_levels', 'reviewer_emails'] as const) {
        if (
            Object.prototype.hasOwnProperty.call(patch, listKey) &&
            patch[listKey] !== null &&
            !Array.isArray(patch[listKey])
        ) {
            push(`${suffix}.${listKey}`, 'list_type', 'Input should be a valid list');
        }
    }
    if (
        Object.prototype.hasOwnProperty.call(patch, 'required_platform_for_competition') &&
        patch.required_platform_for_competition !== null
    ) {
        checkEnum(patch, 'required_platform_for_competition', `${suffix}.required_platform_for_competition`, PLATFORM_TYPES, push, {
            required: false,
            nullable: false,
        });
    }
}

function validateScheduleTrigger(
    raw: unknown,
    suffix: string,
    push: PushError,
): void {
    if (!isPlainRecord(raw)) {
        push(suffix, 'model_type', 'trigger must be an object');
        return;
    }
    const type = raw.type;
    if (type === 'at_time') {
        checkString(raw, 'run_at', `${suffix}.run_at`, push, { required: true });
        return;
    }
    if (type === 'relative_to_event') {
        checkPositiveInt(raw, 'activity_id', `${suffix}.activity_id`, push, { required: true });
        checkEnum(raw, 'anchor', `${suffix}.anchor`, RELATIVE_ANCHORS, push, { required: true });
        checkInt(raw, 'offset_minutes', `${suffix}.offset_minutes`, push, {
            required: true,
            ge: -43200,
            le: 43200,
        });
        if (raw.expected_resolved_run_at !== undefined && raw.expected_resolved_run_at !== null) {
            checkString(raw, 'expected_resolved_run_at', `${suffix}.expected_resolved_run_at`, push, {
                required: false,
            });
        }
        const anchor = typeof raw.anchor === 'string' ? raw.anchor : '';
        if (anchor === 'session_start' || anchor === 'session_end') {
            checkPositiveInt(raw, 'session_id', `${suffix}.session_id`, push, { required: true });
        } else if (raw.session_id !== undefined && raw.session_id !== null) {
            push(
                `${suffix}.session_id`,
                'value_error',
                "session_id must be omitted unless anchor is 'session_start' or 'session_end'",
            );
        }
        return;
    }
    if (type === 'after_schedule') {
        checkString(raw, 'depends_on_ref', `${suffix}.depends_on_ref`, push, {
            required: true,
            pattern: STEP_REF_PATTERN,
            patternMessage: 'depends_on_ref must match ^[a-z0-9_-]{1,32}$',
        });
        if (raw.delay_minutes !== undefined && raw.delay_minutes !== null) {
            checkInt(raw, 'delay_minutes', `${suffix}.delay_minutes`, push, {
                required: false,
                ge: 0,
                le: 10080,
            });
        }
        return;
    }
    push(`${suffix}.type`, 'literal_error', "trigger.type must be 'at_time', 'relative_to_event', or 'after_schedule'");
}

function validateSchedulableInnerAction(
    action: Record<string, unknown>,
    actionType: string,
    suffix: string,
    powers: ReadonlySet<string>,
    push: PushError,
): void {
    const at = (key: string) => `${suffix}.${key}`;
    switch (actionType) {
        case 'post_group_notice':
            validateCommonPostGroupNotice(action, suffix, powers, push, {
                minTargets: 1,
                maxTargets: 10,
                inner: true,
            });
            return;
        case 'publish_activity':
            checkPositiveInt(action, 'activity_id', at('activity_id'), push, { required: true });
            checkString(action, 'expected_version', at('expected_version'), push, { required: true });
            return;
        case 'update_activity':
            checkPositiveInt(action, 'activity_id', at('activity_id'), push, { required: true });
            checkString(action, 'expected_version', at('expected_version'), push, { required: true });
            validateUpdateActivityPatch(action.patch, at('patch'), push);
            return;
        case 'add_session':
            checkPositiveInt(action, 'activity_id', at('activity_id'), push, { required: true });
            checkString(action, 'expected_version', at('expected_version'), push, { required: true });
            validateSessionSpec(action.session, at('session'), push);
            return;
        case 'update_session':
            checkPositiveInt(action, 'activity_id', at('activity_id'), push, { required: true });
            checkPositiveInt(action, 'session_id', at('session_id'), push, { required: true });
            checkString(action, 'expected_version', at('expected_version'), push, { required: true });
            validateSessionSpec(action.session, at('session'), push);
            return;
        case 'create_attendance_window':
            checkPositiveInt(action, 'activity_id', at('activity_id'), push, { required: true });
            checkPositiveInt(action, 'session_id', at('session_id'), push, { required: true });
            checkEnum(action, 'attendance_mode', at('attendance_mode'), ATTENDANCE_MODES, push, {
                required: true,
            });
            checkBoolean(action, 'is_live', at('is_live'), push, { required: true });
            return;
        case 'extend_attendance_window':
            checkPositiveInt(action, 'activity_id', at('activity_id'), push, { required: true });
            checkPositiveInt(action, 'window_id', at('window_id'), push, { required: true });
            checkInt(action, 'additional_minutes', at('additional_minutes'), push, {
                required: true,
                ge: 1,
                le: 120,
            });
            return;
        case 'activate_attendance_window':
        case 'deactivate_attendance_window':
            checkPositiveInt(action, 'activity_id', at('activity_id'), push, { required: true });
            checkPositiveInt(action, 'window_id', at('window_id'), push, { required: true });
            return;
        case 'assign_session_volunteers':
            checkPositiveInt(action, 'activity_id', at('activity_id'), push, { required: true });
            checkPositiveInt(action, 'session_id', at('session_id'), push, { required: true });
            validateStudentIdList(action.student_ids, at('student_ids'), push);
            return;
        case 'remove_session_volunteer':
            checkPositiveInt(action, 'activity_id', at('activity_id'), push, { required: true });
            checkPositiveInt(action, 'session_id', at('session_id'), push, { required: true });
            checkPositiveInt(action, 'student_id', at('student_id'), push, { required: true });
            return;
        case 'add_group_knowledge':
            validateUuidList(action, 'group_ids', at('group_ids'), push, {
                minLength: 1,
                maxLength: 10,
            });
            checkString(action, 'topic', at('topic'), push, { required: true, maxLength: 120 });
            checkString(action, 'statement', at('statement'), push, { required: true, maxLength: 1000 });
            return;
        case 'update_group_knowledge':
            checkString(action, 'group_id', at('group_id'), push, { required: true });
            checkPositiveInt(action, 'item_id', at('item_id'), push, { required: true });
            return;
        case 'remove_group_knowledge':
            checkString(action, 'group_id', at('group_id'), push, { required: true });
            checkPositiveInt(action, 'item_id', at('item_id'), push, { required: true });
            return;
        default:
            return;
    }
}

function validateStudentIdList(raw: unknown, suffix: string, push: PushError): void {
    if (!Array.isArray(raw)) {
        push(suffix, 'missing', 'student_ids is required');
        return;
    }
    if (raw.length < 1) {
        push(suffix, 'too_short', 'List should have at least 1 item');
        return;
    }
    if (raw.length > 50) {
        push(suffix, 'too_long', 'List should have at most 50 items');
        return;
    }
    const seen = new Set<number>();
    raw.forEach((item, index) => {
        if (typeof item !== 'number' || !Number.isSafeInteger(item) || item < 1) {
            push(`${suffix}[${index}]`, 'value_error', 'student_ids must contain positive integers');
            return;
        }
        if (seen.has(item)) {
            push(`${suffix}[${index}]`, 'value_error', `Duplicate student_id ${item}`);
        }
        seen.add(item);
    });
}

function validateScheduleAction(
    action: Record<string, unknown>,
    index: number,
    powers: ReadonlySet<string>,
    push: PushError,
): void {
    checkString(action, 'title', 'title', push, { required: true, maxLength: 160 });
    if (action.step_ref !== undefined && action.step_ref !== null) {
        checkString(action, 'step_ref', 'step_ref', push, {
            required: false,
            pattern: STEP_REF_PATTERN,
            patternMessage: 'step_ref must match ^[a-z0-9_-]{1,32}$',
        });
    }
    if (action.stale_policy !== undefined && action.stale_policy !== null) {
        checkEnum(action, 'stale_policy', 'stale_policy', STALE_POLICIES, push, {
            required: false,
            nullable: false,
        });
    }
    validateScheduleTrigger(action.trigger, 'trigger', push);
    const inner = action.action;
    if (!isPlainRecord(inner)) {
        push('action', 'model_type', 'action must be an object');
    } else {
        const innerType = inner.type;
        if (typeof innerType !== 'string' || !SCHEDULABLE_ACTION_TYPES.has(innerType)) {
            push('action.type', 'literal_error', 'Unsupported schedulable action type');
        } else {
            validateSchedulableInnerAction(inner, innerType, 'action', powers, push);
        }
    }
}

function validateDraftAction(
    action: unknown,
    index: number,
    powers: ReadonlySet<string>,
    errors: ProposalValidationErrorItem[],
): void {
    const push: PushError = (suffix, code, message, field) => {
        errors.push({
            action_index: index,
            field: field === undefined ? suffix || null : field,
            field_path: suffix ? `actions[${index}].${suffix}` : `actions[${index}]`,
            code,
            message,
        });
    };
    if (!isPlainRecord(action)) {
        push('', 'model_attributes_type', 'Action must be an object', null);
        return;
    }
    const type = action.type;
    if (typeof type !== 'string' || !V2_ACTION_TYPES.has(type)) {
        push(
            '',
            typeof type === 'string' ? 'union_tag_invalid' : 'union_tag_not_found',
            typeof type === 'string'
                ? `Unknown action type '${type}'`
                : 'Action type is required',
            null,
        );
        return;
    }

    switch (type) {
        case 'create_activity_bundle': {
            if (typeof action.title !== 'string') {
                checkString(action, 'title', 'title', push, { required: true, minLength: 3 });
            } else if (action.title.trim().length < 3) {
                push('title', 'value_error', 'title must be at least 3 non-whitespace characters');
            }
            checkEnum(action, 'activity_type', 'activity_type', ACTIVITY_TYPES, push, {
                required: true,
            });
            if (action.entry_mode !== undefined) {
                checkEnum(action, 'entry_mode', 'entry_mode', ENTRY_MODES, push, {
                    required: false,
                    nullable: false,
                });
            }
            if (action.registration_mode !== undefined) {
                checkEnum(action, 'registration_mode', 'registration_mode', REGISTRATION_MODES, push, {
                    required: false,
                    nullable: false,
                });
            }
            checkPositiveInt(action, 'max_participants', 'max_participants', push, {
                required: false,
                nullable: true,
            });
            checkBoolean(action, 'has_waitlist', 'has_waitlist', push);
            const registrationMode =
                action.registration_mode === 'TEAM' ? 'TEAM' : 'INDIVIDUAL';
            if (action.waitlist_max !== undefined && action.waitlist_max !== null) {
                checkPositiveInt(action, 'waitlist_max', 'waitlist_max', push, {
                    required: false,
                    nullable: true,
                });
                if (action.has_waitlist !== true) {
                    push('waitlist_max', 'value_error', 'Enable waitlist before setting waitlist_max');
                }
            }
            if (registrationMode === 'TEAM') {
                if (action.entry_mode !== 'REGISTERED') {
                    push(
                        'entry_mode',
                        'value_error',
                        "TEAM registration_mode requires entry_mode='REGISTERED'",
                    );
                }
                checkPositiveInt(action, 'team_size_min', 'team_size_min', push, {
                    required: true,
                    nullable: false,
                });
                checkPositiveInt(action, 'team_size_max', 'team_size_max', push, {
                    required: true,
                    nullable: false,
                });
                const minSize = action.team_size_min;
                const maxSize = action.team_size_max;
                if (
                    typeof minSize === 'number' &&
                    typeof maxSize === 'number' &&
                    minSize > maxSize
                ) {
                    push('team_size_max', 'value_error', 'team_size_min cannot exceed team_size_max');
                }
                checkPositiveInt(action, 'max_teams', 'max_teams', push, {
                    required: false,
                    nullable: true,
                });
                checkPositiveInt(action, 'max_waitlisted_teams', 'max_waitlisted_teams', push, {
                    required: false,
                    nullable: true,
                });
            }
            if (action.priority_departments !== undefined) {
                if (!Array.isArray(action.priority_departments)) {
                    push('priority_departments', 'list_type', 'Input should be a valid list');
                }
            }
            if (action.priority_academic_levels !== undefined) {
                if (!Array.isArray(action.priority_academic_levels)) {
                    push('priority_academic_levels', 'list_type', 'Input should be a valid list');
                }
            }
            if (action.required_platform_for_competition !== undefined && action.required_platform_for_competition !== null) {
                checkEnum(
                    action,
                    'required_platform_for_competition',
                    'required_platform_for_competition',
                    PLATFORM_TYPES,
                    push,
                    { nullable: false },
                );
            }
            if (action.sessions !== undefined) {
                if (!Array.isArray(action.sessions)) {
                    push('sessions', 'list_type', 'Input should be a valid list');
                } else {
                    if (action.sessions.length > 20) {
                        push('sessions', 'too_long', 'List should have at most 20 items');
                    }
                    (action.sessions as unknown[]).forEach((session, idx) => {
                        validateSessionSpec(session, `sessions[${idx}]`, push);
                    });
                }
            }
            const roleLabel =
                typeof action.role_label === 'string' && action.role_label.trim()
                    ? action.role_label.trim()
                    : 'Participant';
            const seenRoleLabels = new Set<string>([roleLabel.toLowerCase()]);
            let walkInCount = action.entry_mode === 'WALK_IN' ? 1 : 0;
            if (action.related_roles !== undefined) {
                if (!Array.isArray(action.related_roles)) {
                    push('related_roles', 'list_type', 'Input should be a valid list');
                } else {
                    if (action.related_roles.length > 8) {
                        push('related_roles', 'too_long', 'List should have at most 8 items');
                    }
                    (action.related_roles as unknown[]).forEach((role, idx) => {
                        const roleSuffix = `related_roles[${idx}]`;
                        if (!isPlainRecord(role)) {
                            push(roleSuffix, 'model_type', 'Role must be an object');
                            return;
                        }
                        checkString(role, 'role_label', `${roleSuffix}.role_label`, push, {
                            required: true,
                        });
                        if (typeof role.role_label === 'string' && role.role_label.trim()) {
                            const low = role.role_label.trim().toLowerCase();
                            if (seenRoleLabels.has(low)) {
                                push(
                                    `${roleSuffix}.role_label`,
                                    'value_error',
                                    `Duplicate role_label '${role.role_label.trim()}' across host and related_roles`,
                                );
                            }
                            seenRoleLabels.add(low);
                        }
                        if (role.entry_mode !== undefined) {
                            checkEnum(role, 'entry_mode', `${roleSuffix}.entry_mode`, ENTRY_MODES, push, {
                                nullable: true,
                            });
                        }
                        if (role.entry_mode === 'WALK_IN') {
                            walkInCount += 1;
                            if (walkInCount > 1) {
                                push(
                                    `${roleSuffix}.entry_mode`,
                                    'value_error',
                                    'At most one WALK_IN role is allowed across host and related_roles',
                                );
                            }
                        }
                        if (role.registration_mode !== undefined) {
                            checkEnum(role, 'registration_mode', `${roleSuffix}.registration_mode`, REGISTRATION_MODES, push, {
                                nullable: true,
                            });
                        }
                        checkPositiveInt(role, 'max_participants', `${roleSuffix}.max_participants`, push, {
                            required: false,
                            nullable: true,
                        });
                        checkBoolean(role, 'has_waitlist', `${roleSuffix}.has_waitlist`, push);
                        if (role.waitlist_max !== undefined && role.waitlist_max !== null) {
                            checkPositiveInt(role, 'waitlist_max', `${roleSuffix}.waitlist_max`, push, {
                                required: false,
                                nullable: true,
                            });
                            if (role.has_waitlist !== true) {
                                push(
                                    `${roleSuffix}.waitlist_max`,
                                    'value_error',
                                    'Enable waitlist before setting waitlist_max',
                                );
                            }
                        }
                        for (const intKey of [
                            'team_size_min',
                            'team_size_max',
                            'max_teams',
                            'max_waitlisted_teams',
                            'team_grace_seconds',
                        ] as const) {
                            checkPositiveInt(role, intKey, `${roleSuffix}.${intKey}`, push, {
                                required: false,
                                nullable: true,
                            });
                        }
                    });
                }
            }
            if (
                action.post_publish_notice !== undefined &&
                action.post_publish_notice !== null
            ) {
                validateLaunchNotice(
                    action.post_publish_notice,
                    'post_publish_notice',
                    action.create_group,
                    powers,
                    push,
                );
            }
            return;
        }
        case 'update_activity':
            checkPositiveInt(action, 'activity_id', 'activity_id', push, { required: true });
            checkString(action, 'expected_version', 'expected_version', push, { required: true });
            validateUpdateActivityPatch(action.patch, 'patch', push);
            return;
        case 'publish_activity':
            checkPositiveInt(action, 'activity_id', 'activity_id', push, { required: true });
            checkString(action, 'expected_version', 'expected_version', push, { required: true });
            checkBoolean(action, 'create_group', 'create_group', push);
            checkBoolean(action, 'publish_children', 'publish_children', push);
            if (
                action.post_publish_notice !== undefined &&
                action.post_publish_notice !== null
            ) {
                validateLaunchNotice(
                    action.post_publish_notice,
                    'post_publish_notice',
                    action.create_group,
                    powers,
                    push,
                );
            }
            return;
        case 'add_session':
            checkPositiveInt(action, 'activity_id', 'activity_id', push, { required: true });
            checkString(action, 'expected_version', 'expected_version', push, { required: true });
            validateSessionSpec(action.session, 'session', push);
            return;
        case 'update_session':
            checkPositiveInt(action, 'activity_id', 'activity_id', push, { required: true });
            checkPositiveInt(action, 'session_id', 'session_id', push, { required: true });
            checkString(action, 'expected_version', 'expected_version', push, { required: true });
            validateSessionSpec(action.session, 'session', push);
            return;
        case 'delete_session':
            checkPositiveInt(action, 'activity_id', 'activity_id', push, { required: true });
            checkPositiveInt(action, 'session_id', 'session_id', push, { required: true });
            checkString(action, 'expected_version', 'expected_version', push, { required: true });
            return;
        case 'create_attendance_window': {
            checkPositiveInt(action, 'activity_id', 'activity_id', push, { required: true });
            checkPositiveInt(action, 'session_id', 'session_id', push, { required: true });
            checkEnum(action, 'attendance_mode', 'attendance_mode', ATTENDANCE_MODES, push, {
                required: true,
            });
            checkBoolean(action, 'is_live', 'is_live', push, { required: true });
            if (action.is_live === true) {
                checkInt(action, 'duration_minutes', 'duration_minutes', push, {
                    required: true,
                    ge: 1,
                    le: 60,
                });
                if (action.opens_at !== undefined && action.opens_at !== null) {
                    push('opens_at', 'value_error', 'opens_at/closes_at must be omitted when is_live=true');
                }
                if (action.closes_at !== undefined && action.closes_at !== null) {
                    push('closes_at', 'value_error', 'opens_at/closes_at must be omitted when is_live=true');
                }
            } else if (action.is_live === false) {
                checkString(action, 'opens_at', 'opens_at', push, { required: true });
                checkString(action, 'closes_at', 'closes_at', push, { required: true });
                if (action.duration_minutes !== undefined && action.duration_minutes !== null) {
                    push('duration_minutes', 'value_error', 'duration_minutes must be omitted when is_live=false');
                }
                const opensMs =
                    typeof action.opens_at === 'string' ? Date.parse(action.opens_at) : Number.NaN;
                const closesMs =
                    typeof action.closes_at === 'string' ? Date.parse(action.closes_at) : Number.NaN;
                if (Number.isFinite(opensMs) && Number.isFinite(closesMs) && closesMs <= opensMs) {
                    push('closes_at', 'value_error', 'closes_at must be after opens_at');
                }
            }
            return;
        }
        case 'extend_attendance_window':
            checkPositiveInt(action, 'activity_id', 'activity_id', push, { required: true });
            checkPositiveInt(action, 'window_id', 'window_id', push, { required: true });
            checkInt(action, 'additional_minutes', 'additional_minutes', push, {
                required: true,
                ge: 1,
                le: 120,
            });
            return;
        case 'activate_attendance_window':
        case 'deactivate_attendance_window':
            checkPositiveInt(action, 'activity_id', 'activity_id', push, { required: true });
            checkPositiveInt(action, 'window_id', 'window_id', push, { required: true });
            return;
        case 'assign_session_volunteers':
            checkPositiveInt(action, 'activity_id', 'activity_id', push, { required: true });
            checkPositiveInt(action, 'session_id', 'session_id', push, { required: true });
            validateStudentIdList(action.student_ids, 'student_ids', push);
            return;
        case 'remove_session_volunteer':
            checkPositiveInt(action, 'activity_id', 'activity_id', push, { required: true });
            checkPositiveInt(action, 'session_id', 'session_id', push, { required: true });
            checkPositiveInt(action, 'student_id', 'student_id', push, { required: true });
            return;
        case 'post_group_notice':
            validateCommonPostGroupNotice(action, '', powers, push, {
                minTargets: 1,
                maxTargets: 25,
            });
            return;
        case 'answer_group_escalation':
            checkString(action, 'group_id', 'group_id', push, { required: true });
            checkPositiveInt(action, 'escalation_id', 'escalation_id', push, { required: true });
            checkString(action, 'reply_text', 'reply_text', push, { required: true, maxLength: 2000 });
            checkBoolean(action, 'post_reply_to_group', 'post_reply_to_group', push);
            checkBoolean(action, 'save_to_knowledge', 'save_to_knowledge', push);
            if (action.save_to_knowledge !== true) {
                const hasKnowledge =
                    (action.knowledge_topic !== undefined && action.knowledge_topic !== null) ||
                    (action.knowledge_statement !== undefined && action.knowledge_statement !== null) ||
                    (action.knowledge_activity_id !== undefined && action.knowledge_activity_id !== null);
                if (hasKnowledge) {
                    push(
                        'knowledge_statement',
                        'value_error',
                        'knowledge fields must be omitted or null when save_to_knowledge is false',
                    );
                }
            }
            if (!powers.has('group_assistant.manage')) {
                push('reply_text', 'missing_power', "Missing required power 'group_assistant.manage'.");
            }
            return;
        case 'resolve_group_conflict':
            checkString(action, 'group_id', 'group_id', push, { required: true });
            checkPositiveInt(action, 'conflict_id', 'conflict_id', push, { required: true });
            checkEnum(
                action,
                'resolution_action',
                'resolution_action',
                new Set(['choose_item', 'confirm_core']),
                push,
                { required: true },
            );
            if (action.resolution_action === 'choose_item') {
                checkPositiveInt(action, 'winning_item_id', 'winning_item_id', push, { required: true });
            } else if (action.resolution_action === 'confirm_core') {
                if (action.winning_item_id !== undefined && action.winning_item_id !== null) {
                    push(
                        'winning_item_id',
                        'value_error',
                        "winning_item_id must be omitted when resolution_action='confirm_core'",
                    );
                }
            }
            checkBoolean(action, 'post_clarification_to_group', 'post_clarification_to_group', push);
            if (action.post_clarification_to_group === true) {
                checkString(action, 'clarification_text', 'clarification_text', push, {
                    required: true,
                    maxLength: 2000,
                });
            } else if (action.clarification_text !== undefined && action.clarification_text !== null) {
                push(
                    'clarification_text',
                    'value_error',
                    'clarification_text must be omitted or null when post_clarification_to_group is false',
                );
            }
            return;
        case 'dismiss_group_escalation':
            checkString(action, 'group_id', 'group_id', push, { required: true });
            checkPositiveInt(action, 'escalation_id', 'escalation_id', push, { required: true });
            return;
        case 'add_group_knowledge':
            validateUuidList(action, 'group_ids', 'group_ids', push, {
                minLength: 1,
                maxLength: 10,
            });
            checkString(action, 'topic', 'topic', push, { required: true, maxLength: 120 });
            checkString(action, 'statement', 'statement', push, { required: true, maxLength: 1000 });
            if (action.status !== undefined) {
                checkEnum(action, 'status', 'status', new Set(['answer', 'pending']), push, {
                    nullable: true,
                });
            }
            if (action.activity_id !== undefined && action.activity_id !== null) {
                checkPositiveInt(action, 'activity_id', 'activity_id', push, {
                    required: false,
                    nullable: true,
                });
            }
            return;
        case 'update_group_knowledge': {
            checkString(action, 'group_id', 'group_id', push, { required: true });
            checkPositiveInt(action, 'item_id', 'item_id', push, { required: true });
            const mutable = ['topic', 'statement', 'status', 'activity_id'];
            if (!mutable.some((key) => Object.prototype.hasOwnProperty.call(action, key))) {
                push(
                    '',
                    'value_error',
                    'At least one of topic, statement, status, or activity_id is required',
                );
            }
            if (Object.prototype.hasOwnProperty.call(action, 'topic')) {
                if (action.topic === null) {
                    push('topic', 'value_error', "'topic' cannot be null");
                } else {
                    checkString(action, 'topic', 'topic', push, { required: false, maxLength: 120 });
                }
            }
            if (Object.prototype.hasOwnProperty.call(action, 'statement')) {
                if (action.statement === null) {
                    push('statement', 'value_error', "'statement' cannot be null");
                } else {
                    checkString(action, 'statement', 'statement', push, {
                        required: false,
                        maxLength: 1000,
                    });
                }
            }
            if (Object.prototype.hasOwnProperty.call(action, 'status')) {
                if (action.status === null) {
                    push('status', 'value_error', "'status' cannot be null");
                } else {
                    checkEnum(action, 'status', 'status', new Set(['answer', 'pending']), push, {
                        required: false,
                        nullable: false,
                    });
                }
            }
            return;
        }
        case 'remove_group_knowledge':
            checkString(action, 'group_id', 'group_id', push, { required: true });
            checkPositiveInt(action, 'item_id', 'item_id', push, { required: true });
            return;
        case 'add_org_member':
            checkPositiveInt(action, 'student_id', 'student_id', push, { required: true });
            if (action.display_title !== undefined && action.display_title !== null && typeof action.display_title !== 'string') {
                push('display_title', 'string_type', 'Input should be a valid string');
            }
            if (action.preset_id !== undefined && action.preset_id !== null && typeof action.preset_id !== 'string') {
                push('preset_id', 'string_type', 'Input should be a valid string');
            }
            if (action.powers !== undefined && action.powers !== null && !Array.isArray(action.powers)) {
                push('powers', 'list_type', 'Input should be a valid list');
            }
            if (
                action.preset_id !== undefined &&
                action.preset_id !== null &&
                action.powers !== undefined &&
                action.powers !== null
            ) {
                push('preset_id', 'value_error', "Cannot provide both 'preset_id' and 'powers'");
            }
            if (action.expires_at !== undefined && action.expires_at !== null && typeof action.expires_at !== 'string') {
                push('expires_at', 'datetime_parsing', 'Input should be a valid datetime');
            }
            return;
        case 'update_org_member_powers': {
            checkPositiveInt(action, 'student_id', 'student_id', push, { required: true });
            const mode = action.mode === undefined || action.mode === null ? 'replace' : action.mode;
            checkEnum(action, 'mode', 'mode', new Set(['replace', 'add', 'revoke']), push, {
                required: false,
                nullable: true,
            });
            if (action.preset_id !== undefined && action.preset_id !== null && typeof action.preset_id !== 'string') {
                push('preset_id', 'string_type', 'Input should be a valid string');
            }
            if (action.powers !== undefined && action.powers !== null && !Array.isArray(action.powers)) {
                push('powers', 'list_type', 'Input should be a valid list');
            }
            const hasPreset = action.preset_id !== undefined && action.preset_id !== null;
            const hasPowers = action.powers !== undefined && action.powers !== null;
            if (mode === 'replace' || mode === 'add') {
                if (hasPreset === hasPowers) {
                    push('preset_id', 'value_error', `mode='${mode}' requires exactly one of 'preset_id' or 'powers'`);
                }
                if (mode === 'add' && hasPowers && Array.isArray(action.powers) && action.powers.length < 1) {
                    push('powers', 'value_error', "mode='add' with 'powers' requires at least 1 power");
                }
            } else if (mode === 'revoke') {
                if (!hasPowers || !Array.isArray(action.powers) || action.powers.length < 1) {
                    push('powers', 'value_error', "mode='revoke' requires non-empty 'powers'");
                }
                if (hasPreset) {
                    push('preset_id', 'value_error', "mode='revoke' cannot specify 'preset_id'");
                }
                if (action.expires_at !== undefined && action.expires_at !== null) {
                    push('expires_at', 'value_error', "mode='revoke' cannot specify 'expires_at'");
                }
            }
            return;
        }
        case 'update_org_member_title':
            checkPositiveInt(action, 'student_id', 'student_id', push, { required: true });
            if (!Object.prototype.hasOwnProperty.call(action, 'display_title')) {
                push('display_title', 'missing', "Field 'display_title' is required");
            } else if (action.display_title !== null && typeof action.display_title !== 'string') {
                push('display_title', 'string_type', 'Input should be a valid string');
            } else if (typeof action.display_title === 'string' && action.display_title.trim().length > 64) {
                push('display_title', 'string_too_long', "'display_title' must be at most 64 characters");
            }
            return;
        case 'remove_org_member':
        case 'assign_acting_president':
        case 'revoke_acting_president':
            checkPositiveInt(action, 'student_id', 'student_id', push, { required: true });
            return;
        case 'add_org_group_leader':
            checkPositiveInt(action, 'student_id', 'student_id', push, { required: true });
            validateUuidList(action, 'conversation_ids', 'conversation_ids', push, {
                minLength: 1,
                maxLength: 10,
            });
            return;
        case 'submit_president_request': {
            checkString(action, 'reason', 'reason', push, { required: true, maxLength: 500 });
            const requested = action.requested_action;
            if (!isPlainRecord(requested)) {
                push('requested_action', 'missing', 'requested_action is required');
                return;
            }
            const innerType = requested.type;
            if (typeof innerType !== 'string' || !MEMBER_REQUEST_INNER_TYPES.has(innerType)) {
                push('requested_action.type', 'literal_error', 'Unsupported member request action type');
                return;
            }
            if (innerType === 'publish_activity') {
                checkPositiveInt(requested, 'activity_id', 'requested_action.activity_id', push, {
                    required: true,
                });
                checkString(requested, 'expected_version', 'requested_action.expected_version', push, {
                    required: true,
                });
            } else if (innerType === 'grant_org_member_powers') {
                const hasPreset = requested.preset_id !== undefined && requested.preset_id !== null;
                const hasPowers = requested.powers !== undefined && requested.powers !== null;
                if (hasPreset === hasPowers) {
                    push(
                        'requested_action.preset_id',
                        'value_error',
                        "Provide exactly one of 'preset_id' or 'powers'",
                    );
                }
            } else if (innerType === 'add_org_group_leader') {
                validateUuidList(requested, 'conversation_ids', 'requested_action.conversation_ids', push, {
                    minLength: 1,
                    maxLength: 10,
                });
            } else if (innerType === 'post_group_notice') {
                const cids = requested.conversation_ids;
                if (!Array.isArray(cids) || cids.length === 0) {
                    push(
                        'requested_action.conversation_ids',
                        'too_short',
                        'conversation_ids must contain at least 1 item',
                    );
                }
                checkString(requested, 'text', 'requested_action.text', push, {
                    required: true,
                    maxLength: 2000,
                });
            } else if (innerType === 'schedule_action') {
                checkString(requested, 'title', 'requested_action.title', push, {
                    required: true,
                    maxLength: 160,
                });
                validateScheduleTrigger(requested.trigger, 'requested_action.trigger', push);
                if (!isPlainRecord(requested.action)) {
                    push('requested_action.action', 'model_type', 'action must be an object');
                } else {
                    const scheduledInnerType = requested.action.type;
                    if (
                        typeof scheduledInnerType !== 'string' ||
                        !['publish_activity', 'post_group_notice'].includes(scheduledInnerType)
                    ) {
                        push(
                            'requested_action.action.type',
                            'literal_error',
                            'Unsupported scheduled request action type',
                        );
                    }
                }
            }
            return;
        }
        case 'schedule_action':
            validateScheduleAction(action, index, powers, push);
            return;
        case 'reschedule_scheduled_action':
        case 'resume_scheduled_action':
            checkString(action, 'scheduled_action_id', 'scheduled_action_id', push, { required: true });
            checkPositiveInt(action, 'expected_edit_rev', 'expected_edit_rev', push, { required: true });
            if (action.trigger !== undefined && action.trigger !== null) {
                validateScheduleTrigger(action.trigger, 'trigger', push);
            }
            if (type === 'reschedule_scheduled_action' && action.delay_minutes !== undefined && action.delay_minutes !== null) {
                checkInt(action, 'delay_minutes', 'delay_minutes', push, {
                    required: false,
                    ge: 0,
                    le: 10080,
                });
            }
            if (
                action.updated_notice_title !== undefined &&
                action.updated_notice_title !== null &&
                typeof action.updated_notice_title !== 'string'
            ) {
                push('updated_notice_title', 'string_type', 'Input should be a valid string');
            }
            if (action.updated_notice_text !== undefined && action.updated_notice_text !== null) {
                checkString(action, 'updated_notice_text', 'updated_notice_text', push, {
                    required: false,
                    maxLength: 2000,
                });
            }
            return;
        case 'cancel_scheduled_action':
            checkString(action, 'scheduled_action_id', 'scheduled_action_id', push, { required: true });
            checkPositiveInt(action, 'expected_edit_rev', 'expected_edit_rev', push, { required: true });
            return;
        default:
            return;
    }
}

export function validateDraftActions(
    actions: readonly unknown[],
    powers: ReadonlySet<string>,
): ProposalValidationErrorItem[] {
    const errors: ProposalValidationErrorItem[] = [];
    actions.forEach((action, index) => {
        validateDraftAction(action, index, powers, errors);
    });
    return errors;
}

export function cloneDraftActions(actions: V2Action[]): V2Action[] {
    return JSON.parse(JSON.stringify(actions)) as V2Action[];
}
