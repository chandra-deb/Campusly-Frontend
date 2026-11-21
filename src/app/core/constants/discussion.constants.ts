/** Fixed strings and tunables that the discussion UI must match exactly. */

export const DISCUSSION_DELETE_CONFIRMATION =
    'Permanently delete this group, its membership and all message history? ' +
    'The activity and its registration and attendance records will stay intact. ' +
    'This cannot be undone.';

export const DISCUSSION_MAX_BODY = 4000;
export const DISCUSSION_PAGE_SIZE = 50;
export const DISCUSSION_LIVE_RECONNECT_MS = 3000;
export const DISCUSSION_READ_ACK_MS = 4000;

/** Storage suffix for the highest rendered sequence of a room. */
export const discussionCursorKey = (activityId: number | string) =>
    `cams.discussion.cursor.${activityId}`;

/** Storage suffix for sends that were not acknowledged before a reload. */
export const discussionPendingKey = (activityId: number | string) =>
    `cams.discussion.pending.${activityId}`;
