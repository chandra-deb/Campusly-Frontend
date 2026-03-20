# Student Core Migration Final Plan

Prepared by GitHub Copilot agent (model: GPT-5.3-Codex)

## Objective

Port the student-side core of the Flutter camps app to Vue 3 + uni-app using uView Plus for UI components, while preserving the Flutter app's business architecture and backend contract behavior.

## Guiding Principles

1. Keep Flutter architecture mental model for easier migration.
2. Implement with Vue-native patterns instead of doing a literal GetX clone.
3. Migrate in vertical feature slices with behavior parity checks.
4. Use shared-first design for H5 and WeChat, with adapters only for true platform differences.

## Locked Architecture Decisions

1. Keep layered structure:
   - Core shared layer
   - Data layer
   - Feature modules (student-first)
2. Keep module-first domain boundaries based on Flutter structure.
3. Use mapping:
   - GetX Controller -> composables + store abstraction (reactive now, Pinia optional later)
   - Binding -> app bootstrap wiring
   - Middleware -> navigation/auth guards
   - Widgets -> Vue components (uView Plus first)
4. Keep API contract parity with backend and Flutter models.

## Current Progress (2026-03-20)

### Completed

1. Phase 1 core skeleton created under app/core, app/data, app/routes, app/store, and modules.
2. Central HTTP client implemented with:
   - automatic Bearer token injection
   - 401 handling
   - refresh-token request and single retry
3. Token/session lifecycle implemented:
   - token persistence in storage
   - in-memory cache
   - logout on refresh failure
4. Auth middleware/guard foundation implemented via uni navigation interceptors.
5. App launch auth bootstrap implemented:
   - restore tokens from storage
   - call /auth/me for server-side session validation
   - clear session when validation fails
6. Basic login and protected-page flow wired for parity scaffolding.

### In Progress

1. Phase 0 parity artifacts (formal matrix/checklist) are still pending documentation.
2. Error normalization strategy is partially implemented and needs feature-level standardization.

### Next Up

1. Start Phase 2 student activities slice (list/detail/participants/registration states).
2. Add repository/composable boundaries for activities APIs.
3. Define and track slice-level parity checklist for loading/empty/error/retry/success states.

## Phase Tracker

| Phase | Status | Evidence |
|---|---|---|
| Phase 0: Contract and parity baseline | In progress | Plan exists in this file; parity matrix/checklist still pending |
| Phase 1: Core foundation | Completed (initial) | `src/app/core`, `src/app/data`, `src/app/routes`, `src/app/store`, auth bootstrap + middleware + refresh flow |
| Phase 2: Student activities slice | Not started | Next implementation target |
| Phase 3: Attendance slice | Not started | Pending Phase 2 completion |
| Phase 4: Participation and progress slice | Not started | Pending Phase 3 completion |
| Phase 5: Hardening and release | Not started | Regression and release checks pending |

## Scope

### In Scope
Reference Flutter source path: camps_app/lib/app
1. Student activities flows
2. Registration join and leave flows
3. Attendance and attendance-marking flows
4. Student participation and progress flows
5. Shared auth/session dependencies required by student paths

### Out of Scope (This Phase)

1. President module migration
2. Volunteer module migration
3. Full visual redesign
4. Business-rule changes unrelated to migration parity

## Canonical Structure Direction

Use p2 Option A as the architecture baseline, supported by the mapping guidance in p1 and p2.

- Preserve recognizable Flutter layers:
  - app/core
  - app/data
  - modules/student
- Keep page registration in pages.json and route helper constants in app/routes.

## Migration Phases

### Phase 0: Contract and Parity Baseline

1. Freeze endpoint and model contracts from backend and Flutter.
2. Build a parity checklist per student feature.
3. Define acceptance criteria for each flow.

Deliverable: Parity matrix and acceptance checklist.

### Phase 1: Core Foundation

1. Finalize core/data/routes/store skeleton.
2. Set up request client, interceptors, and error normalization.
3. Implement token/session lifecycle handling.

Deliverable: Stable base architecture and shared services.

### Phase 2: Student Activities Slice

1. Port activities list, detail, participants, and registration states.
2. Maintain repository/composable separation.
3. Validate parity for loading, empty, error, retry, and success behavior.

Deliverable: First complete student feature slice.

### Phase 3: Attendance Slice

1. Port attendance and attendance-marking flows.
2. Isolate scanner/storage platform differences via adapters.
3. Validate both H5 and WeChat critical paths.

Deliverable: Attendance flow parity across targets.

### Phase 4: Participation and Progress Slice

1. Port participation and progress views and actions.
2. Validate derived stats and eligibility behavior parity.

Deliverable: Complete student-side core experience.

### Phase 5: Hardening and Release

1. Run regression and edge-case passes.
2. Verify fallback states, error handling, and performance basics.
3. Finalize docs and handoff notes.

Deliverable: Student-core release candidate.

## State and Data Ownership Rules

1. Global store abstraction is only for cross-page, long-lived state:
   - auth/session
   - active organization/camp context
   - app-level global state
2. Composables own page orchestration:
   - loading/error/retry
   - form behavior
   - page-level derived state
3. Repositories own business-facing data operations.
4. API layer owns transport concerns only.
5. Use strict TypeScript parity for backend payloads first; add mappers only where needed.

## Quality Gates (Per Feature Slice)

1. Contract gate:
   - Request and response shapes match backend and Flutter expectations.
2. Behavior gate:
   - UI states and user actions behave like Flutter.
3. Navigation gate:
   - Route transitions and auth checks are equivalent.
4. Platform gate:
   - H5 and WeChat critical behaviors pass.
5. UX gate:
   - uView Plus usage is consistent and accessible.

## Risk Register and Mitigation

1. Risk: Literal GetX pattern cloning in Vue.
   - Mitigation: Enforce composable/store/repository boundaries in code review.
2. Risk: Hidden platform divergence.
   - Mitigation: Adapter-only platform policy; no module-level forks by default.
3. Risk: State duplication across stores and composables.
   - Mitigation: Define state ownership before implementing each feature.
4. Risk: Backend contract drift.
   - Mitigation: Lock parity matrix before each slice starts.

## Definition of Done

1. All priority student flows functionally match Flutter behavior.
2. No blocker regressions in auth/session-dependent student paths.
3. H5 and WeChat critical student paths are validated.
4. Architecture conventions are documented and repeatable for future module migration.

## Recommended Execution Order

1. Activities and registration
2. Attendance and attendance-marking
3. Participation and progress
4. Hardening and release checks

## Governance Notes

1. Keep changes migration-focused before optimization-focused.
2. Prefer predictable parity over early refactors.
3. Record any intentional behavior deviations explicitly in migration notes.
