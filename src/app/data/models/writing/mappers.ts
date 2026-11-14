import type * as W from './contracts';

type Mapper<T> = (value: unknown) => T;
type Shape<T> = { [K in keyof T]-?: Mapper<T[K]> };
/** Fail closed; never include raw payloads/field values in thrown errors. */
export class WritingContractError extends Error {
    constructor() { super('Invalid writing response'); this.name = 'WritingContractError'; }
}
const invalid = (): never => { throw new WritingContractError(); };
const record = (v: unknown): Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : invalid();
const str: Mapper<string> = v => typeof v === 'string' ? v : invalid();
const bool: Mapper<boolean> = v => typeof v === 'boolean' ? v : invalid();
const count: Mapper<number> = v => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : invalid();
const id: Mapper<number> = v => count(v) > 0 ? v as number : invalid();
const timestamp: Mapper<string> = v => typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(v) && Number.isFinite(Date.parse(v)) ? v : invalid();
const nullable = <T>(map: Mapper<T>): Mapper<T | null> => v => v === null ? null : map(v);
const array = <T>(map: Mapper<T>): Mapper<T[]> => v => Array.isArray(v) ? v.map(map) : invalid();
const enumeration = <T extends string>(...values: T[]): Mapper<T> => v => typeof v === 'string' && values.includes(v as T) ? v as T : invalid();
/** Construct only declared keys; no object spread from untrusted responses. */
const shape = <T>(fields: Shape<T>): Mapper<T> => value => {
    const source = record(value);
    const result = {} as T;
    for (const key of Object.keys(fields) as (keyof T)[]) result[key] = fields[key](source[key as string]);
    return result;
};
export const mapAuthorSummary = shape<W.AuthorSummary>({ student_id: id, name: str });
export const mapActivitySummary: Mapper<W.ActivitySummary> = value => {
    const source = record(value);
    if (bool(source.unavailable)) return { activity_id: null, title: 'Activity unavailable', unavailable: true };
    return { activity_id: id(source.activity_id), title: str(source.title), unavailable: false };
};
const mapViewer = shape<W.PostViewer>({ has_liked: bool, can_edit: bool, can_delete: bool, can_hide_comments: bool });
export const mapPublicPostSummary: Mapper<W.PublicPostSummary> = value => {
    const s = record(value);
    const anonymous = bool(s.is_anonymous);
    return {
        id: id(s.id), title: str(s.title), excerpt: str(s.excerpt), body_char_count: count(s.body_char_count), is_anonymous: anonymous,
        author: anonymous ? null : mapAuthorSummary(s.author), activities: anonymous ? [] : array(mapActivitySummary)(s.activities),
        published_at: timestamp(s.published_at), edited_at: nullable(timestamp)(s.edited_at),
        like_count: count(s.like_count), read_count: count(s.read_count), comment_count: count(s.comment_count), viewer: mapViewer(s.viewer),
    };
};
export const mapPublicPostDetail: Mapper<W.PublicPostDetail> = value => {
    const s = record(value);
    return { ...mapPublicPostSummary(value), body: str(s.body), read_threshold_seconds: id(s.read_threshold_seconds) };
};
export const mapOwnerPostDetail = shape<W.OwnerPostDetail>({
    id, title: str, body: str, body_char_count: count, status: enumeration('DRAFT', 'PUBLISHED'), is_anonymous: bool,
    activity_ids: array(id), activities: array(mapActivitySummary), created_at: timestamp, updated_at: timestamp,
    published_at: nullable(timestamp), edited_at: nullable(timestamp), hidden_at: nullable(timestamp), hidden_reason: nullable(str),
    version: id, like_count: count, read_count: count, comment_count: count, can_publish: bool, next_post_available_at: timestamp,
});
const commentViewer = shape<W.CommentResponse['viewer']>({ can_delete: bool, can_hide: bool, can_restore: bool });
export const mapCommentResponse: Mapper<W.CommentResponse> = value => {
    const s = record(value);
    const unavailable = bool(s.unavailable);
    const label = enumeration('STUDENT', 'AUTHOR', 'UNAVAILABLE')(s.author_label);
    return {
        id: id(s.id), post_id: id(s.post_id), parent_id: nullable(id)(s.parent_id),
        body: unavailable ? null : str(s.body), author: unavailable || label !== 'STUDENT' ? null : mapAuthorSummary(s.author),
        author_label: unavailable ? 'UNAVAILABLE' : label, is_post_author: unavailable ? false : bool(s.is_post_author),
        created_at: timestamp(s.created_at), unavailable, reply_count: count(s.reply_count), viewer: commentViewer(s.viewer),
    };
};
export const mapHiddenCommentResponse: Mapper<W.HiddenCommentResponse> = value => ({ ...mapCommentResponse(value), author_hidden_at: timestamp(record(value).author_hidden_at) });
export const mapCollectionResponse = shape<W.CollectionResponse>({ id, name: str, description: str, author: mapAuthorSummary, visible_post_count: count, created_at: timestamp, updated_at: timestamp });
export const mapPage = <T>(map: Mapper<T>): Mapper<W.Page<T>> => value => {
    const s = record(value);
    const result = { items: array(map)(s.items), next_cursor: nullable(str)(s.next_cursor), has_more: bool(s.has_more) };
    if (result.has_more !== (result.next_cursor !== null) || result.next_cursor === '') invalid();
    return result;
};
export const mapWritingLimits = shape<W.WritingLimits>({ title_min_chars: count, title_max_chars: id, body_min_chars: count, body_max_chars: id, comment_min_chars: count, comment_max_chars: id, max_activity_links: count });
export const mapWritingConfig = shape<W.WritingConfig>({ enabled: bool, limits: mapWritingLimits, read_chars_per_minute: id });
export const mapWritingState = shape<W.WritingState>({ server_now: timestamp, can_publish: bool, next_post_available_at: timestamp, limits: mapWritingLimits });
export const mapEligibleActivity = shape<W.EligibleActivity>({ activity_id: id, title: str });
export const mapWritingProfile = shape<W.WritingProfile>({ author: mapAuthorSummary, published_post_count: count, collection_count: count });
export const mapLikeResponse = shape<W.LikeResponse>({ post_id: id, has_liked: bool, like_count: count });
export const mapReadResponse = shape<W.ReadResponse>({ post_id: id, counted: bool, read_count: count });
export const mapAuthorHideResponse = shape<W.AuthorHideResponse>({ comment_id: id, author_hidden: bool, comment_count: count });
export const mapMembershipResponse = shape<W.MembershipResponse>({ collection_id: id, post_id: id, position: nullable(count) });
const reportStatus = enumeration('OPEN', 'RESOLVED');
const resolution = enumeration('ACTION_TAKEN', 'NO_ACTION');
export const mapReportReceipt = shape<W.ReportReceipt>({ report_id: id, status: reportStatus });
export const mapResolvedReportReceipt = shape<W.ResolvedReportReceipt>({ report_id: id, status: reportStatus, resolution });
export const mapReportSummary = shape<W.ReportSummary>({
    id, category: enumeration('SPAM', 'HARASSMENT', 'INAPPROPRIATE', 'OTHER'), details: str, status: reportStatus,
    target: shape<W.ReportSummary['target']>({ type: enumeration('POST', 'COMMENT'), id, post_id: id }),
    created_at: timestamp, resolved_at: nullable(timestamp), resolution: nullable(resolution), resolution_reason: nullable(str),
});
export const mapPostModeration = shape<W.PostModeration>({ hidden_at: nullable(timestamp), hidden_by_admin_id: nullable(str), hidden_reason: nullable(str), deleted_at: nullable(timestamp), can_hide: bool, can_restore: bool, can_reveal: bool });
export const mapCommentModeration = shape<W.CommentModeration>({ deleted_at: nullable(timestamp), author_hidden_at: nullable(timestamp), admin_hidden_at: nullable(timestamp), admin_hidden_by: nullable(str), admin_hidden_reason: nullable(str), can_hide: bool, can_restore: bool });
export const mapPostInspection = shape<W.PostInspection>({ content: mapPublicPostDetail, moderation: mapPostModeration });
export const mapCommentInspection = shape<W.CommentInspection>({ content: mapCommentResponse, moderation: mapCommentModeration });
export const mapReportDetail: Mapper<W.ReportDetail> = value => {
    const s = record(value);
    const summary = mapReportSummary(value);
    return { ...summary, inspection: summary.target.type === 'POST' ? mapPostInspection(s.inspection) : mapCommentInspection(s.inspection), resolved_by_admin_id: nullable(str)(s.resolved_by_admin_id) };
};
export const mapPostVisibilityResponse = shape<W.PostVisibilityResponse>({ post_id: id, hidden: bool, hidden_at: nullable(timestamp) });
export const mapCommentVisibilityResponse = shape<W.CommentVisibilityResponse>({ comment_id: id, admin_hidden: bool, comment_count: count });
export const mapRevealedAuthor = shape<W.RevealedAuthor>({ student_id: id, user_id: str, name: str });
export const mapRevealAuthorResponse = shape<W.RevealAuthorResponse>({ post_id: id, author: mapRevealedAuthor, audit_id: id, revealed_at: timestamp });
export const mapAuditRow = shape<W.AuditRow>({ id, admin_id: str, action: enumeration('REVEAL_POST_AUTHOR', 'HIDE_POST', 'RESTORE_POST', 'HIDE_COMMENT', 'RESTORE_COMMENT', 'RESOLVE_REPORT'), target_type: enumeration('POST', 'COMMENT', 'REPORT'), target_id: id, reason: str, created_at: timestamp });
export const mapAdminPostInspection = mapPostInspection;
export const mapAdminCommentInspection = mapCommentInspection;
export const mapAuditLogResponse = mapAuditRow;
