import { unwrapApiPayload } from '@/app/data/models/activity.models';

export interface PowerCatalogItem {
    id: string;
    category: string;
    label: string;
    description: string;
    implies: string[];
    risk_level: 'low' | 'medium' | 'high';
}

export interface PowerPresetItem {
    id: string;
    label: string;
    description: string;
    direct_powers: string[];
    effective_powers: string[];
}

export interface PowerCatalogResponse {
    powers: PowerCatalogItem[];
    presets: PowerPresetItem[];
}

export interface OrgMemberPowerGrantItem {
    power: string;
    granted_at: string;
    expires_at: string | null;
}

export interface OrgMemberDetail {
    student_id: number;
    university_id: string;
    name: string;
    department: string | null;
    year: number | null;
    display_title: string | null;
    is_also_acting_president: boolean;
    assigned_at: string | null;
    direct_powers: OrgMemberPowerGrantItem[];
    effective_powers: string[];
}

export interface OrgMemberListResponse {
    org_id: number;
    can_manage_members: boolean;
    president: {
        student_id: number;
        university_id: string;
        name: string;
        display_title: string | null;
        assigned_at: string | null;
    } | null;
    acting_presidents: Array<{
        student_id: number;
        university_id: string;
        name: string;
        assigned_by_user_id: string | null;
        assigned_at: string | null;
    }>;
    members: OrgMemberDetail[];
}

export interface OrgPowerAuditEntry {
    id: number;
    student_id: number;
    student_name: string;
    university_id: string;
    power: string;
    granted_by_user_id: string | null;
    granted_by_name: string | null;
    granted_at: string;
    expires_at: string | null;
    revoked_by_user_id: string | null;
    revoked_by_name: string | null;
    revoked_at: string | null;
    revoke_reason: string | null;
}

export interface OrgPowerAuditResponse {
    org_id: number;
    entries: OrgPowerAuditEntry[];
}

export interface OrgMemberAddRequest {
    student_id: number;
    display_title?: string | null;
    preset_id?: string | null;
    powers?: string[] | null;
    expires_at?: string | null;
}

export interface OrgMemberUpdateRequest {
    display_title: string | null;
}

export interface OrgMemberPowerInput {
    power: string;
    expires_at?: string | null;
}

export interface OrgMemberPowersReplaceRequest {
    preset_id?: string | null;
    preset_expires_at?: string | null;
    powers?: OrgMemberPowerInput[] | null;
}

const SHANGHAI_OFFSET_MS = 8 * 3_600_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function asRecord(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
}

function asString(value: unknown, fallback = ''): string {
    return typeof value === 'string' ? value : fallback;
}

function asNullableString(value: unknown): string | null {
    return value == null ? null : String(value);
}

function asNumber(value: unknown, fallback = 0): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function asNullableNumber(value: unknown): number | null {
    if (value == null || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function asStringArray(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function shanghaiParts(iso: string | null | undefined): { month: number; day: number; hour: number; minute: number } | null {
    if (!iso) return null;
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return null;
    const date = new Date(ms + SHANGHAI_OFFSET_MS);
    return {
        month: date.getUTCMonth(),
        day: date.getUTCDate(),
        hour: date.getUTCHours(),
        minute: date.getUTCMinutes(),
    };
}

export function formatShanghaiDateTime(iso: string | null | undefined): string {
    const parts = shanghaiParts(iso);
    if (!parts) return '';
    const hh = `${parts.hour}`.padStart(2, '0');
    const mm = `${parts.minute}`.padStart(2, '0');
    return `${MONTHS[parts.month]} ${parts.day}, ${hh}:${mm}`;
}

export function formatShanghaiMonthDay(iso: string | null | undefined): string {
    const parts = shanghaiParts(iso);
    if (!parts) return '';
    return `${MONTHS[parts.month]} ${parts.day}`;
}

export function expandImpliedPowers(
    directPowers: Iterable<string>,
    catalog: PowerCatalogItem[],
): string[] {
    const byId = new Map(catalog.map((item) => [item.id, item]));
    const resolved = new Set<string>();
    const queue = [...directPowers];
    while (queue.length > 0) {
        const power = queue.shift();
        if (!power || resolved.has(power)) continue;
        const item = byId.get(power);
        if (!item) continue;
        resolved.add(power);
        for (const implied of item.implies ?? []) {
            if (!resolved.has(implied)) queue.push(implied);
        }
    }
    return [...resolved].sort();
}

export function impliedPowersFor(
    directPowers: Iterable<string>,
    catalog: PowerCatalogItem[],
): string[] {
    const direct = new Set(directPowers);
    return expandImpliedPowers(direct, catalog).filter((power) => !direct.has(power));
}

function samePowerSet(first: Iterable<string>, second: Iterable<string>): boolean {
    const a = [...new Set(first)].sort();
    const b = [...new Set(second)].sort();
    return a.length === b.length && a.every((value, index) => value === b[index]);
}

export function findMatchingPreset(
    directPowers: Iterable<string>,
    presets: PowerPresetItem[],
): PowerPresetItem | null {
    for (const preset of presets) {
        if (samePowerSet(directPowers, preset.direct_powers ?? [])) return preset;
    }
    return null;
}

export function memberPresetLabel(
    member: Pick<OrgMemberDetail, 'direct_powers'>,
    presets: PowerPresetItem[],
): string {
    const direct = (member.direct_powers ?? []).map((item) => item.power);
    if (direct.length === 0) return 'Member · No extra powers';
    const matched = findMatchingPreset(direct, presets);
    if (matched) return matched.label;
    return `Custom · ${direct.length} power${direct.length === 1 ? '' : 's'}`;
}

export function memberExpiryLabel(member: Pick<OrgMemberDetail, 'direct_powers'>): string {
    let earliest: string | null = null;
    let earliestMs = Number.POSITIVE_INFINITY;
    for (const grant of member.direct_powers ?? []) {
        if (!grant.expires_at) continue;
        const ms = Date.parse(grant.expires_at);
        if (Number.isFinite(ms) && ms < earliestMs) {
            earliestMs = ms;
            earliest = grant.expires_at;
        }
    }
    if (!earliest) return '';
    const label = formatShanghaiMonthDay(earliest);
    return label ? `Expires ${label}` : '';
}

export function humanizePowerId(power: string): string {
    const words = power.replace(/[._]/g, ' ').trim();
    return words ? words.charAt(0).toUpperCase() + words.slice(1) : power;
}

export function formatAuditEntry(
    entry: OrgPowerAuditEntry,
    catalog: PowerCatalogResponse,
): {
    action: 'granted' | 'revoked';
    actorName: string;
    studentName: string;
    powerLabel: string;
    timestamp: string;
    expiresLabel: string;
    text: string;
} {
    const powerLabel =
        catalog.powers.find((item) => item.id === entry.power)?.label ?? humanizePowerId(entry.power);
    const timestampIso = entry.revoked_at ?? entry.granted_at;
    const timestamp = formatShanghaiDateTime(timestampIso);
    const studentName = entry.student_name || 'Unknown member';
    const expiresLabel = entry.expires_at && !entry.revoked_at
        ? formatShanghaiMonthDay(entry.expires_at)
        : '';
    if (entry.revoked_at) {
        const actorName = entry.revoked_by_name || 'Someone';
        const reason = entry.revoke_reason ? ` (${entry.revoke_reason.replace(/_/g, ' ')})` : '';
        return {
            action: 'revoked',
            actorName,
            studentName,
            powerLabel,
            timestamp,
            expiresLabel: '',
            text: `${actorName} revoked ${powerLabel} from ${studentName}${reason} · ${timestamp}`,
        };
    }
    const actorName = entry.granted_by_name || 'Someone';
    const expiresSuffix = expiresLabel ? ` · Expires ${expiresLabel}` : '';
    return {
        action: 'granted',
        actorName,
        studentName,
        powerLabel,
        timestamp,
        expiresLabel,
        text: `${actorName} granted ${powerLabel} to ${studentName} · ${timestamp}${expiresSuffix}`,
    };
}

function mapPowerCatalogItem(raw: unknown): PowerCatalogItem | null {
    const item = asRecord(raw);
    const id = asString(item.id).trim();
    if (!id) return null;
    const risk = asString(item.risk_level, 'low');
    return {
        id,
        category: asString(item.category, 'general'),
        label: asString(item.label, humanizePowerId(id)),
        description: asString(item.description),
        implies: asStringArray(item.implies),
        risk_level: risk === 'medium' || risk === 'high' ? risk : 'low',
    };
}

function mapPowerPreset(raw: unknown): PowerPresetItem | null {
    const item = asRecord(raw);
    const id = asString(item.id).trim();
    if (!id) return null;
    return {
        id,
        label: asString(item.label, humanizePowerId(id)),
        description: asString(item.description),
        direct_powers: asStringArray(item.direct_powers),
        effective_powers: asStringArray(item.effective_powers),
    };
}

export function mapPowerCatalogResponse(raw: unknown): PowerCatalogResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    const powers = (Array.isArray(source.powers) ? source.powers : [])
        .map(mapPowerCatalogItem)
        .filter((item): item is PowerCatalogItem => Boolean(item));
    const presets = (Array.isArray(source.presets) ? source.presets : [])
        .map(mapPowerPreset)
        .filter((item): item is PowerPresetItem => Boolean(item));
    return { powers, presets };
}

function mapMemberPowerGrant(raw: unknown): OrgMemberPowerGrantItem | null {
    const item = asRecord(raw);
    const power = asString(item.power).trim();
    if (!power) return null;
    return {
        power,
        granted_at: asString(item.granted_at),
        expires_at: asNullableString(item.expires_at),
    };
}

function mapOrgMemberDetail(raw: unknown): OrgMemberDetail {
    const item = asRecord(raw);
    return {
        student_id: asNumber(item.student_id),
        university_id: asString(item.university_id),
        name: asString(item.name),
        department: asNullableString(item.department),
        year: asNullableNumber(item.year),
        display_title: asNullableString(item.display_title),
        is_also_acting_president: item.is_also_acting_president === true,
        assigned_at: asNullableString(item.assigned_at),
        direct_powers: (Array.isArray(item.direct_powers) ? item.direct_powers : [])
            .map(mapMemberPowerGrant)
            .filter((grant): grant is OrgMemberPowerGrantItem => Boolean(grant)),
        effective_powers: asStringArray(item.effective_powers),
    };
}

export function mapOrgMemberDetailResponse(raw: unknown): OrgMemberDetail {
    return mapOrgMemberDetail(unwrapApiPayload<unknown>(raw));
}

export function mapOrgMemberListResponse(raw: unknown): OrgMemberListResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    const presidentRaw = source.president && typeof source.president === 'object'
        ? asRecord(source.president)
        : null;
    const actingPresidents = (Array.isArray(source.acting_presidents) ? source.acting_presidents : [])
        .map((value) => {
            const item = asRecord(value);
            if (!asNumber(item.student_id, 0)) return null;
            return {
                student_id: asNumber(item.student_id),
                university_id: asString(item.university_id),
                name: asString(item.name),
                assigned_by_user_id: asNullableString(item.assigned_by_user_id),
                assigned_at: asNullableString(item.assigned_at),
            };
        })
        .filter((item): item is OrgMemberListResponse['acting_presidents'][number] => Boolean(item));
    return {
        org_id: asNumber(source.org_id),
        can_manage_members: source.can_manage_members === true,
        president: presidentRaw
            ? {
                  student_id: asNumber(presidentRaw.student_id),
                  university_id: asString(presidentRaw.university_id),
                  name: asString(presidentRaw.name),
                  display_title: asNullableString(presidentRaw.display_title),
                  assigned_at: asNullableString(presidentRaw.assigned_at),
              }
            : null,
        acting_presidents: actingPresidents,
        members: (Array.isArray(source.members) ? source.members : []).map(mapOrgMemberDetail),
    };
}

export function mapOrgPowerAuditResponse(raw: unknown): OrgPowerAuditResponse {
    const source = asRecord(unwrapApiPayload<unknown>(raw));
    const entries = (Array.isArray(source.entries) ? source.entries : []).map((value): OrgPowerAuditEntry => {
        const item = asRecord(value);
        return {
            id: asNumber(item.id),
            student_id: asNumber(item.student_id),
            student_name: asString(item.student_name),
            university_id: asString(item.university_id),
            power: asString(item.power),
            granted_by_user_id: asNullableString(item.granted_by_user_id),
            granted_by_name: asNullableString(item.granted_by_name),
            granted_at: asString(item.granted_at),
            expires_at: asNullableString(item.expires_at),
            revoked_by_user_id: asNullableString(item.revoked_by_user_id),
            revoked_by_name: asNullableString(item.revoked_by_name),
            revoked_at: asNullableString(item.revoked_at),
            revoke_reason: asNullableString(item.revoke_reason),
        };
    });
    return { org_id: asNumber(source.org_id), entries };
}
