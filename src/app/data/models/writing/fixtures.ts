/** Explicit development/test factory. Nothing is loaded by production API calls. */
import { mapCommentResponse, mapOwnerPostDetail, mapPublicPostSummary } from './mappers';

export function createWritingFixtures() {
    const timestamp = '2026-11-15T00:30:00Z';
    return {
        anonymousPost: mapPublicPostSummary({
            id: 101, title: 'A campus reflection', excerpt: 'Thoughtful writing.', body_char_count: 500, is_anonymous: true,
            author: null, activities: [], published_at: timestamp, edited_at: null, like_count: 2, read_count: 3, comment_count: 1,
            viewer: { has_liked: false, can_edit: false, can_delete: false, can_hide_comments: false },
        }),
        authorReply: mapCommentResponse({
            id: 202, post_id: 101, parent_id: 201, body: 'Thank you for reading and sharing your thoughtful perspective.',
            author: null, author_label: 'AUTHOR', is_post_author: true, created_at: '2026-11-15T00:40:00Z', unavailable: false, reply_count: 0,
            viewer: { can_delete: false, can_hide: false, can_restore: false },
        }),
        tombstone: mapCommentResponse({
            id: 201, post_id: 101, parent_id: null, body: null, author: null, author_label: 'UNAVAILABLE', is_post_author: false,
            created_at: '2026-11-15T00:35:00Z', unavailable: true, reply_count: 1, viewer: { can_delete: false, can_hide: false, can_restore: false },
        }),
        ownerDraft: mapOwnerPostDetail({
            id: 102, title: '', body: '', body_char_count: 0, status: 'DRAFT', is_anonymous: true, activity_ids: [], activities: [],
            created_at: timestamp, updated_at: timestamp, published_at: null, edited_at: null, hidden_at: null, hidden_reason: null,
            version: 1, like_count: 0, read_count: 0, comment_count: 0, can_publish: true, next_post_available_at: timestamp,
        }),
    };
}
