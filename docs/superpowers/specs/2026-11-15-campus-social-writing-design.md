# Campusly social writing redesign

Status: design consolidated from approved discussion; awaiting review of this written spec.

## 1. Intent and success criteria

Make writing feel like participating in campus life, not submitting an essay or publishing a blog. Student expression is the primary motivation; a deeper writing identity and activity reflections are supporting experiences.

Success means students can discover campus posts on the existing landing page, write a title-free post without navigating a document-style editor, publish without first saving a draft or visiting a preview, and understand identity and activity-link choices before posting. Reading, commenting, drafting, and managing posts must feel like parts of one feature.

The visual direction is compact Chinese-super-app styling consistent with Campusly: white cards on `#F5F5F5`, existing typography and icons, rounded surfaces, and the `#E63946` → `#FF8C42` gradient for primary actions and accents. Facebook informs the interaction model, not branding. Do not introduce a new logo, large editorial headlines, spacious slogan banners, or a global rebrand.

## 2. Scope and boundaries

### Included

- Transform `src/modules/student/pages/activity-list.vue`, the current default landing page, into feed-first discovery with a compact campus-wide upcoming-activity strip.
- Provide full activity browsing and an explicit past-activity archive without changing existing activity detail/registration flows.
- Restyle and align writing feed, post detail/conversation, composer, My Writing, writing profiles, collections, and activity-reflection components.
- Remove post titles from the frontend experience and coordinate the required writing API contract change.
- Preserve existing writing permissions, moderation, privacy, eligibility, versioning, and publication-recovery behavior.

### Excluded

- Redesigning Progress, account/Profile, Manage, president/volunteer tools, or unrelated activity flows.
- Adding bottom tabs or changing the default landing route. Retain current tab labels, destinations, and conditional Manage visibility.
- Photos, video, rich text, sharing, reactions beyond the existing like, bookmarks, follows, recommendations, streaks, or gamification.
- Changing daily publication frequency, body-length limits, comment limits, or collection eligibility rules. Shorter posts are a future product direction, not permission to bypass current server rules.
- Autosave, browser persistence of private text, or a new atomic publication endpoint.

Writing profile means the public author-writing page, not the existing account/Profile tab.

## 3. Approved visual references

Local brainstorming files record the evolution, not production assets:

- `campusly-home-v2.html`: approved Campusly colors and density.
- `social-writing-v3.html`: supersedes editorial reader/editor mockups with title-free social posts and composer entry.
- `post-actions-v4.html`: supersedes duplicate statistics/action rows with one icon-count row.
- `composer-top-options-v5.html`: groups identity and activity linking at the top.

These live under `.superpowers/brainstorm/685311-1794684974/content/` and may be ignored by git. This written spec is authoritative, including later decisions: direct Post, no required preview, and optional draft saving only on exit. Sample content, schematic logos, and placeholder server limits are not requirements.

## 4. Landing-page experience

Order from top to bottom:

1. Compact existing Campusly branding and a secondary My Writing entry.
2. Composer entry with avatar and “What’s on your mind?” prompt. It opens the dedicated composer; it is not a second inline editor.
3. “Coming up” horizontal activity strip with “All activities.”
4. Latest campus posts in a vertical, cursor-paginated feed.
5. Existing fixed bottom tab bar, unchanged.

Use tight card gaps and compact metadata while preserving readable body text and touch targets. No large greeting or promotional carousel. Horizontal cards expose part of the next card to signal scrolling; no auto-rotation. Collapse the strip when no qualifying activities exist.

### Activity preview policy

- Campus-wide discovery only; no registration-based personalization.
- Show the nearest six qualifying activities, sorted by start time ascending. “All activities” exposes the complete browsable list.
- Qualifying means published, with a valid future `start_date`, and no `end_date` already in the past. Completed/cancelled activities are excluded.
- Do not substitute registration dates for event dates. Display event date and a concise truthful registration-state indicator based on known data; do not imply registration is open solely because the activity is published.
- Currently ongoing and undated activities are not in the strictly upcoming preview. They remain discoverable in full browsing.
- Activity strip refreshes independently of the feed; a strip failure must not hide working posts. Show a compact retry state rather than claiming there are no activities.
- This six-card cap is a proposed implementation default, not a backend result limit. Compute it from the complete upcoming result set.

### Full browsing and archive

“All activities” opens a dedicated activity-browse page with the familiar existing activity cards and type filters. Default view is Upcoming; secondary choices are Ongoing, Past, and Dates TBA. These are page-level filters, not bottom tabs.

- Past: explicitly completed, or valid end time elapsed; if no end time exists, a published activity with an elapsed start time is classified as past.
- Ongoing: published with valid start and end, start elapsed and end not elapsed.
- Upcoming: published with valid future start and no elapsed end.
- Dates TBA: published with missing/invalid start, a supplied but invalid end, or end before start; never claim these are upcoming.
- Cancelled/draft activities do not appear in student discovery.
- Classification precedence: exclude draft/cancelled first, then classify explicit completion as Past, then invalid/missing dates as Dates TBA, then evaluate valid published dates. Treat a missing end as an instantaneous event at its start. At the exact start/end boundary, use start ≤ now and end ≤ now as elapsed.

Sort Upcoming/Ongoing ascending by start, Past descending by end (or start fallback), and Dates TBA stably by ID. Use one shared classifier for strip and browsing. Time-zone offsets in API timestamps must be honored; display in the student's local time. Re-evaluate at page entry/refresh and schedule a refresh at the nearest loaded start/end boundary while visible.

Browsing must retrieve the relevant published/completed datasets with pagination as supported by the activity API; the existing first-100 published fetch is not a complete archive or a reliable global upcoming sort. API pagination/filter support must be verified before claiming complete results. An unavailable complete archive is a release dependency, not an excuse to silently show partial history.

Fresh reflections about past events remain eligible for the writing feed: these are current posts, not promotion of past activities.

## 5. Post cards and conversation

### Shared social-post card

- Author avatar/initials, display identity, timestamp, overflow menu.
- Body text directly below the author; no title field, title heading, or generated title.
- Preserve plain-text paragraphs. Bound long feed previews to approximately five lines and show “See more” only when truncated.
- “See more” opens the full post/conversation route, retaining the same social layout; it does not open an editorial article template.
- If list APIs return an excerpt, use it without treating it as a full body. Detect truncation using server character counts/excerpt information. Do not fabricate text beyond the response.
- Eligible linked activities appear as compact chips. Unavailable activities have a non-clickable fallback.
- One action row: heart + like count, comment bubble + comment count, eye + read count. No duplicate count line and no visible “Like,” “Comment,” or “views” labels.
- Heart and comment controls are interactive; views are informational. Liked heart is red/filled, with accessible pressed state. Keep sufficiently large tap targets and accessible names even without visible labels.
- Counts are server-backed, including zeros. Do not increment views on card impressions; preserve existing qualifying-read timing.

Tapping comments opens the full conversation with the comment section in view. Tapping an author opens the writing profile, except anonymous posts, which have no author-profile link.

### Full post/conversation

Keep the same author/body/activity/action vocabulary, show the full plain-text body, then threaded comments, replies, pagination, and comment composer. Do not add a document header or mandatory title. Hide irrelevant global bottom navigation on writing-detail/composer routes while preserving back navigation and feed scroll restoration.

Owner edit/delete, reporting, and comment management live in contextual menus, governed by existing server viewer permissions. Confirm destructive actions. Preserve anonymous-author comment restrictions, deleted/hidden comment behavior, hidden-comment management, and reporting categories. Do not expose private author information in public components.

## 6. Composer and publication

### Layout

- Dedicated composer opened from Home, My Writing, or an activity-reflection entry.
- Compact top bar: Close, Create post (or Edit post), and prominent Post (or Save changes).
- One top author/settings block: avatar, display identity, honest draft/save status, identity selector, and optional activity linking.
- Compact settings chips; selected activities become removable chips in this same block. Respect the server activity-link limit and existing eligibility picker.
- One plain-text writing area with “What’s on your mind?” placeholder. No title and no bottom settings panel.
- Show character counts and friendly validation only as useful; do not lead with technical UTC/server messages.
- Mobile keyboard must not obscure the writing or Post action. Support small screens, safe areas, keyboard navigation, and browser zoom.

### Identity and privacy

- Default to the student's name, consistent with current behavior.
- Choosing Anonymous updates the top avatar/name to a neutral anonymous identity. Explain in the picker that anonymity hides the name from readers, not administrators.
- Activity-linked posts must be named. From anonymous mode, selecting an activity requires explicit consent to switch to named; cancelling changes neither identity nor links.
- If links already exist, attempting Anonymous explains that links must be removed first. Do not silently remove links or switch identity.
- Keep identity and activity links immutable after publication, visibly locked when editing a published post. A small persistent explanation near the top controls states that these choices are fixed after posting.

### Direct Post

Post publishes directly, with no required preview, general confirmation, or user-performed draft save. Validate current body constraints, posting availability, identity, and links before sending publication requests. Only privacy-sensitive identity transitions require consent.

The current API creates/updates a private resource before publishing with `expected_version`. The UI may perform this internal persistence automatically under the single Post action; that is not a draft-save prerequisite imposed on the student. Do not create a separate resource on each retry. Prevent repeated taps while pending.

On success, navigate to the published post/conversation, with concise confirmation. The originating feed refreshes on return and keeps position where practical. On a normal recoverable failure, preserve the text and explain what can be retried. If creation/publication outcome is uncertain, reconcile the same resource or direct the student to My Writing; never blindly create/publish a second post.

Existing UTC-day limits remain server-authoritative, but display the next available time in local time with friendly language. Students may continue composing or save a draft when publication is unavailable.

### Optional drafts and closing

- No persistent Save draft button and no mandatory preview.
- Closing dirty unpublished writing opens a custom three-choice sheet: Save draft / Discard / Keep writing.
- Save draft persists privately, then exits only on confirmed success. Failed/uncertain saving keeps the page and offers safe recovery.
- Discard abandons unsaved local changes. If an existing saved draft exists, it is not deleted by discarding local edits; deletion remains an explicit My Writing action.
- Closing an unchanged post/draft needs no prompt. Prevent navigation while a mutation is in progress, with a brief explanation.
- Published editing offers Save changes directly. Closing dirty published edits offers Discard changes / Keep editing, not Save draft.
- Browser/tab close uses the browser's supported unsaved-change warning; do not promise a three-choice sheet or network draft save during unload.
- No autosave claim or local-storage persistence. Logout/account change clears sensitive in-memory writing and invalidates in-flight results.

## 7. Supporting writing surfaces

- My Writing uses compact Drafts / Published tabs and body previews rather than title-based cards. Draft entries open the composer; published entries open the post, with Edit in contextual actions.
- Collections remain secondary within My Writing. Collection names/descriptions remain; removing post titles does not remove collection names or activity titles.
- Writing profiles, collection detail, standalone writing feed, and activity-reflection lists reuse the same social-post card and action row.
- Collection membership controls use body excerpts plus dates to identify posts; preserve existing named/visible/published eligibility and ordering.
- Empty states invite participation without “substantial essay” language. Do not advertise short posts below the current server minimum as publishable.
- Shared headers, buttons, skeletons, errors, menus, and controls follow existing design tokens. Styling changes are local to writing and the landing/browse surfaces; do not globally restyle unrelated pages.

## 8. Component and data boundaries

- Landing page orchestrates independent activity-preview and writing-feed state; it must not absorb editor, activity classifier, or mutation logic.
- Extract activity classification/ordering into tested utilities and use a focused activity-strip component. Full browsing owns its filters/pagination separately from the landing route.
- Evolve existing `post-card.vue`, author/text components, feed/detail composables, and comment components instead of creating competing implementations.
- Reuse a focused post-action row across cards and detail. It emits like/comment intent; existing mutation/data layers reconcile results and invalidate affected lists. Keep ownership of pending/error states explicit.
- Composer owns the top metadata block, body area, and leave sheet; the editor composable owns server persistence/versioning, validation, availability, and recovery. Remove the preview-required publication gate without weakening those safeguards.
- Keep public post projections separate from owner/private models. Respect writing-state generation checks and session-reset hooks across new integrations.
- Continue using established routes and API modules. Register the new activity-browse route without redirecting unrelated flows or changing bottom navigation.
- Preserve current public-read access and student-only mutation eligibility. Show composer/My Writing only to eligible students, and do not expose account details through public author components. If writing is disabled, retain usable activity discovery and suppress writing-entry controls with a compact unavailable state; a failed config request must not masquerade as an empty feed.

## 9. Backend contract and release dependencies

The inspected repository contains the frontend writing client, not a verified backend implementation. Backend work is a required coordinated dependency, not represented as completed by this spec.

### Title removal

- Create/update/publication must accept title-free posts and impose no title minimum.
- Config/state must no longer require title limits for the client to work.
- Public/owner detail and list mappers must accept responses without titles; frontend requests omit title.
- Excerpts derive from body; full post retrieval returns body. Existing posts with legacy titles remain readable through their bodies, without displaying or synthesizing titles.
- Migrate or make database title requirements compatible as needed on the backend. A backend contract test must demonstrate title-free create → publish → list → detail → edit, plus title-free draft save/load.
- Collection membership and moderation tooling must identify title-free posts by ID/body preview without losing permissions or exposing anonymous identities. Collection/activity titles are unaffected.

Deploy a backend compatible with title-free requests before enabling the title-free frontend. Do not make the feature appear functional by sending dummy titles or skipping validation against an incompatible server.

### Activity completeness

Verify pagination and completed-activity discovery support in the existing API. If missing, backend support for complete upcoming discovery/archive is required before shipping the corresponding browsing behavior. Date classification cannot use registration dates as a substitute for missing event dates.

## 10. Loading, errors, accessibility, and safety

- Initial feed skeletons, independent activity skeletons, concise empty states, pull-to-refresh, cursor load-more, and inline retries.
- Keep existing content during refresh; pagination failure must not erase already loaded posts. Avoid duplicate items and concurrent overlapping pagination requests.
- Like failures restore authoritative counts/state and show a compact retryable message; do not require the whole feed to reload.
- Deleted, hidden, unavailable, forbidden, and disabled-writing responses have safe fallbacks. Session/permission loss may clear private text as required for safety; ordinary network errors must not discard it.
- Preserve stale-write protection. Explain reload consequences before discarding local edits. Recovery cannot grant publication slots locally.
- Preserve qualifying-read timers and only count reads through the existing detail visibility/threshold logic.
- Icon-only controls retain accessible labels and focus indicators; buttons have minimum 44×44 CSS-pixel targets where interactive. Do not communicate state by color alone.
- Announce save/post/errors to assistive technology. Sheets manage focus and return it to the invoking control. Body wrapping handles long unbroken text.

## 11. Verification and acceptance

### Automated coverage

- Upcoming/ongoing/past/TBA classification, explicit statuses, missing/invalid/inconsistent dates, time zones, sorting, preview cap, and visible-time boundary updates.
- Independent Home data loading, partial failure, refresh, cursor pagination, and session changes.
- Title-free fixtures/contracts/mappers/validation across every writing surface; collection/activity names unaffected.
- Post action counts, pending states, like rollback, accessible labels, and non-interactive views.
- Direct Post from new writing and existing drafts; no preview gate or manual save requirement. Double-tap protection, stale versions, creation/publication uncertainty, same-resource recovery.
- Exit sheet Save/Discard/Keep writing, failed saves, saved-draft preservation, published-edit exit behavior, and session cleanup.
- Named/anonymous behavior, explicit identity-switch consent, link eligibility/max count, published metadata locks, reporting, moderation, comments, and anonymous-author restrictions.
- No regression in existing routes or role-dependent tab visibility.

### Visual/manual checks

- Mobile widths 320, 375, and 430 CSS pixels; desktop centered/constrained writing layout; keyboard-open composer; zoom and long text.
- Compact Campusly visual consistency across Home, post/conversation, composer, My Writing, profiles, collections, and reflections.
- Full title-free create/post/edit/comment/draft journey against the compatible backend.
- Upcoming-only Home strip and explicit archive entry with complete paginated datasets.
- Screen-reader names, keyboard focus, safe areas, and tab/browser navigation warnings.

Run the repository tests, type-check, and H5 build. Record pre-existing failures separately; do not claim success without outputs. Backend-dependent acceptance must be reported as blocked until exercised against a compatible backend.

## 12. Approval and handoff

This spec records the agreed product direction and explicit defaults needed to implement it. Approval of the conversation authorized writing this document, not production changes. Next: user reviews this written spec, requests corrections or approves it; only then create the implementation plan and select its execution method.
