/** Wire contracts: snake_case, UTC timestamps, internal integer student IDs. */
export type Timestamp = string;
export type PostStatus = 'DRAFT' | 'PUBLISHED';
export type ReportStatus = 'OPEN' | 'RESOLVED';
export type ReportCategory = 'SPAM' | 'HARASSMENT' | 'INAPPROPRIATE' | 'OTHER';
export type Resolution = 'ACTION_TAKEN' | 'NO_ACTION';
export type TargetType = 'POST' | 'COMMENT' | 'REPORT';
export type AuditAction = 'REVEAL_POST_AUTHOR' | 'HIDE_POST' | 'RESTORE_POST' | 'HIDE_COMMENT' | 'RESTORE_COMMENT' | 'RESOLVE_REPORT';
export interface AuthorSummary { student_id: number; name: string }
export type ActivitySummary = { activity_id: number; title: string; unavailable: false } | { activity_id: null; title: 'Activity unavailable'; unavailable: true };
export interface PostViewer { has_liked: boolean; can_edit: boolean; can_delete: boolean; can_hide_comments: boolean }
export interface PublicPostSummary {
    id: number; title: string; excerpt: string; body_char_count: number; is_anonymous: boolean;
    author: AuthorSummary | null; activities: ActivitySummary[]; published_at: Timestamp; edited_at: Timestamp | null;
    like_count: number; read_count: number; comment_count: number; viewer: PostViewer;
}
export interface PublicPostDetail extends PublicPostSummary { body: string; read_threshold_seconds: number }
export interface OwnerPostDetail {
    id: number; title: string; body: string; body_char_count: number; status: PostStatus; is_anonymous: boolean;
    activity_ids: number[]; activities: ActivitySummary[]; created_at: Timestamp; updated_at: Timestamp;
    published_at: Timestamp | null; edited_at: Timestamp | null; hidden_at: Timestamp | null; hidden_reason: string | null;
    version: number; like_count: number; read_count: number; comment_count: number;
    can_publish: boolean; next_post_available_at: Timestamp;
}
export interface CommentResponse {
    id: number; post_id: number; parent_id: number | null; body: string | null; author: AuthorSummary | null;
    author_label: 'STUDENT' | 'AUTHOR' | 'UNAVAILABLE'; is_post_author: boolean; created_at: Timestamp;
    unavailable: boolean; reply_count: number; viewer: { can_delete: boolean; can_hide: boolean; can_restore: boolean };
}
export interface HiddenCommentResponse extends CommentResponse { author_hidden_at: Timestamp }
export interface CollectionResponse { id: number; name: string; description: string; author: AuthorSummary; visible_post_count: number; created_at: Timestamp; updated_at: Timestamp }
export interface Page<T> { items: T[]; next_cursor: string | null; has_more: boolean }
export interface PageParams { limit?: number; cursor?: string }
export interface MyPostsParams extends PageParams { status?: PostStatus }
export interface ReportListParams extends PageParams { status?: ReportStatus }
export type AuditListParams = PageParams & ({ target_type: TargetType; target_id: number } | { target_type?: never; target_id?: never });
export interface WritingLimits { title_min_chars: number; title_max_chars: number; body_min_chars: number; body_max_chars: number; comment_min_chars: number; comment_max_chars: number; max_activity_links: number }
export interface WritingConfig { enabled: boolean; limits: WritingLimits; read_chars_per_minute: number }
export interface WritingState { server_now: Timestamp; can_publish: boolean; next_post_available_at: Timestamp; limits: WritingLimits }
export interface EligibleActivity { activity_id: number; title: string }
export interface WritingProfile { author: AuthorSummary; published_post_count: number; collection_count: number }
export interface CreatePostRequest { title?: string; body?: string; is_anonymous?: boolean; activity_ids?: number[] }
export interface UpdatePostRequest extends CreatePostRequest { expected_version: number }
export interface PublishPostRequest { expected_version: number }
export interface CreateCommentRequest { body: string; parent_id?: number | null }
export interface CreateCollectionRequest { name: string; description?: string }
export interface UpdateCollectionRequest { name?: string; description?: string }
export interface MembershipRequest { position?: number | null }
export interface ReportRequest { category: ReportCategory; details?: string }
export interface ReasonRequest { reason: string }
export interface ResolveReportRequest extends ReasonRequest { resolution: Resolution }
export interface LikeResponse { post_id: number; has_liked: boolean; like_count: number }
export interface ReadResponse { post_id: number; counted: boolean; read_count: number }
export interface AuthorHideResponse { comment_id: number; author_hidden: boolean; comment_count: number }
export interface MembershipResponse { collection_id: number; post_id: number; position: number | null }
export interface ReportReceipt { report_id: number; status: ReportStatus }
export interface ResolvedReportReceipt extends ReportReceipt { resolution: Resolution }
export interface ReportSummary {
    id: number; category: ReportCategory; details: string; status: ReportStatus;
    target: { type: 'POST' | 'COMMENT'; id: number; post_id: number };
    created_at: Timestamp; resolved_at: Timestamp | null; resolution: Resolution | null; resolution_reason: string | null;
}
export interface PostModeration { hidden_at: Timestamp | null; hidden_by_admin_id: string | null; hidden_reason: string | null; deleted_at: Timestamp | null; can_hide: boolean; can_restore: boolean; can_reveal: boolean }
export interface CommentModeration { deleted_at: Timestamp | null; author_hidden_at: Timestamp | null; admin_hidden_at: Timestamp | null; admin_hidden_by: string | null; admin_hidden_reason: string | null; can_hide: boolean; can_restore: boolean }
export interface PostInspection { content: PublicPostDetail; moderation: PostModeration }
export interface CommentInspection { content: CommentResponse; moderation: CommentModeration }
export interface ReportDetail extends ReportSummary { inspection: PostInspection | CommentInspection; resolved_by_admin_id: string | null }
export interface PostVisibilityResponse { post_id: number; hidden: boolean; hidden_at: Timestamp | null }
export interface CommentVisibilityResponse { comment_id: number; admin_hidden: boolean; comment_count: number }
/** Privileged, dialog-local only. Never attach to public posts or persist. */
export interface RevealedAuthor { student_id: number; user_id: string; name: string }
export interface RevealAuthorResponse { post_id: number; author: RevealedAuthor; audit_id: number; revealed_at: Timestamp }
export interface AuditRow { id: number; admin_id: string; action: AuditAction; target_type: TargetType; target_id: number; reason: string; created_at: Timestamp }
export type AdminPostInspection = PostInspection;
export type AdminCommentInspection = CommentInspection;
export type AuditLogResponse = AuditRow;
export type CreateReportRequest = ReportRequest;
export type CollectionMembershipRequest = MembershipRequest;
export type CollectionMembershipResponse = MembershipResponse;
export type CommentViewer = CommentResponse['viewer'];
export type CommentAuthorProjection = Pick<CommentResponse, 'author' | 'author_label' | 'is_post_author'>;
export type ReportTarget = ReportSummary['target'];
export type ReportResolution = Resolution;
