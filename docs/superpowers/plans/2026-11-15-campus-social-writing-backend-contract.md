# Backend coordination

User confirms post titles have been removed from the backend. Frontend contracts omit post titles and title limits, while retaining body/comment limits, all viewer permissions, expected_version and safe anonymous projections.

Verify on deployment:
- `POST /posts` with body/is_anonymous/activity_ids → private owner resource; `GET /me/posts/:id` loads a title-free draft.
- `PATCH /posts/:id` includes body/expected_version, and draft metadata only before publication.
- `POST /posts/:id/publish` includes expected_version. `GET /posts`, `/posts/:id` and `/me/posts` return body-derived excerpt/full body as appropriate and server counts.
- Title-free create → publish → list → detail → edit and draft save/load must work end to end. Legacy titles are ignored, never synthesized. Collection names and activity titles remain unchanged. Moderation identifies posts by ID/body without exposing anonymous identity.
- Activity discovery uses `GET` activity list with status PUBLISHED/COMPLETED, skip and limit. Exhaustion must be reliable and completed records accessible to students; the frontend contract alone cannot establish this.

Live title-free journey and activity pagination/completed-discovery acceptance: NOT YET EXERCISED. No backend source changes are claimed by this frontend repository.
