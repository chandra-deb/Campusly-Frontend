# Application Review UX for Presidents

## Overview

Add a review interface for activity reviewers/presidents to view, filter, and act on student registration applications. Accessible from the activity detail page via the "Review Applications" CTA button.

## Architecture

### New Files

| File | Purpose |
|------|---------|
| `src/modules/student/pages/activity-registrations.vue` | Review page — lists registrations with filtering |
| `src/modules/student/components/registration-review-modal.vue` | Bottom-sheet modal for viewing answers and approving/rejecting |

### Modified Files

| File | Changes |
|------|---------|
| `src/app/routes/app-routes.ts` | Add `STUDENT_ACTIVITY_REGISTRATIONS` route + protect it |
| `src/pages.json` | Register new page path |
| `src/app/core/constants/api.constants.ts` | Add `REGISTRATIONS` and `REVIEW_REGISTRATION` endpoints |
| `src/app/data/api/activities.api.ts` | Add `getActivityRegistrations()` and `reviewRegistration()` |
| `src/app/data/models/activity.models.ts` | Add response types and mappers |
| `src/modules/student/pages/activity-detail.vue` | Wire "Review Applications" to navigate to new page |

## Data Flow

```
activity-detail.vue
  └─ "Review Applications" tap
      └─ navigateTo(`/modules/student/pages/activity-registrations?activityId=X`)
          └─ activity-registrations.vue
              ├─ onLoad: fetchActivityRegistrations(activityId)
              │   └─ GET /api/activities/{id}/registrations
              │       └─ returns ActivityRegistrationsResponse
              │           ├─ questionnaire_schema (for dynamic filters & answer rendering)
              │           ├─ registrations: ActivityRegistrationInfo[]
              │           └─ waitlist_entries: ActivityWaitlistInfo[]
              ├─ Tab filter by status (client-side)
              ├─ Filter popup by question answers (client-side)
              └─ Tap registration card
                  └─ registration-review-modal.vue
                      ├─ Shows student info + questionnaire answers
                      ├─ Review note textarea (optional)
                      ├─ Approve / Reject buttons
                      └─ POST /api/activities/{id}/registrations/{regId}/review
                          └─ Refresh list on success
```

## Models

### ActivityRegistrationInfo

```typescript
export interface ActivityRegistrationInfo {
    id: number;
    student_id: number;
    student_name: string;
    student_university_id: string | null;
    student_department: string;
    status: string; // 'REGISTERED' | 'PENDING_APPROVAL' | 'REJECTED' | 'WITHDRAWN' | 'CANCELLED'
    registered_at: string;
    questionnaire_answers?: Record<string, unknown>;
    used_member_invite: boolean;
}
```

### ActivityWaitlistInfo

```typescript
export interface ActivityWaitlistInfo {
    id: number;
    student_id: number;
    student_name: string;
    student_university_id: string;
    student_department: string;
    position: number;
    status: string;
    joined_at: string;
    questionnaire_answers?: Record<string, unknown>;
}
```

### ActivityRegistrationsResponse

```typescript
export interface ActivityRegistrationsResponse {
    activity_id: number;
    activity_title: string;
    max_participants?: number | null;
    has_waitlist: boolean;
    waitlist_max?: number | null;
    questionnaire_schema?: QuestionnaireSchema;
    registrations: ActivityRegistrationInfo[];
    waitlist_entries: ActivityWaitlistInfo[];
    registered_count: number;
    withdrawn_count: number;
    cancelled_count: number;
    waitlist_count: number;
    available_spots?: number | null;
}
```

### ReviewRegistrationRequest

```typescript
export interface ReviewRegistrationRequest {
    is_approved: boolean;
    review_note?: string;
}
```

### ReviewRegistrationResponse

```typescript
export interface ReviewRegistrationResponse {
    success: boolean;
    message: string;
    status: string;
}
```

## Page: activity-registrations.vue

### Layout Structure

```
┌─────────────────────────────────────┐
│  Back  Activity Registrations   Title│
├─────────────────────────────────────┤
│  Stats bar: 12 Registered · 4 Pending│
├─────────────────────────────────────┤
│  [Pending] [Registered] [Rejected]  │
│  [Waitlist] [All]            [Filter]│
├─────────────────────────────────────┤
│  ┌─────────────────────────────────┐│
│  │ Student Name         Status Badge││
│  │ Dept · University ID            ││
│  │ Applied: May 28, 2026           ││
│  └─────────────────────────────────┘│
│  ┌─────────────────────────────────┐│
│  │ ...                             ││
│  └─────────────────────────────────┘│
└─────────────────────────────────────┘
```

### Key States
- **Loading**: `up-loading-page` overlay
- **Empty**: `up-empty` with "No registrations found" message
- **Error**: Inline error banner with retry button
- **List**: Scrollable list of registration cards

### Status Tabs
Tab bar using `up-tabs` or styled buttons with active state. Filtering is client-side: map over `registrations` array and filter by `status` field.

### Stats Bar
Shows counts: registered_count, pending count (computed), waitlist_count, available_spots.

### Filter Popup
Opened by tapping "Filter" button. Contents dynamically generated from `questionnaire_schema.questions`:
- `single_choice` → radio group
- `multiple_choice` → checkbox group
- `number` → min/max inputs (range)
- `boolean` → yes/no/any picker
- `text`/`url` → text input (searches answer value)
- "Clear All" button at bottom
- "Apply" button closes popup and filters

Filters are applied client-side by matching `questionnaire_answers[questionId]` against the filter values.

### Registration Card
- Left: avatar initial-circle with student name initials
- Middle: student_name, student_department, student_university_id, registered_at (formatted)
- Right: status badge (colored tag: PENDING_APPROVAL=orange, REGISTERED=green, REJECTED=red, WITHDRAWN=gray)
- Tap → opens review modal
- Cards with `questionnaire_answers` show a small "Has answers" indicator

## Component: registration-review-modal.vue

### Layout
```
┌─────────────────────────────────────┐
│  Review Application          [Close]│
├─────────────────────────────────────┤
│  Student: Name                      │
│  Dept / ID                          │
│  Applied: May 28, 2026              │
├─────────────────────────────────────┤
│  Questionnaire Answers              │
│  ┌─────────────────────────────────┐│
│  │ Q: Text Question                ││
│  │ A: Student's answer here        ││
│  ├─────────────────────────────────┤│
│  │ Q: Single Choice Question       ││
│  │ A: ● Option 1  ○ Option 2       ││
│  ├─────────────────────────────────┤│
│  │ Q: Multi Choice Question        ││
│  │ A: ☑ M1  ☑ M2  ☐ M3  ☐ M4     ││
│  ├─────────────────────────────────┤│
│  │ Q: Number Question              ││
│  │ A: 7 (range: 1-10)              ││
│  ├─────────────────────────────────┤│
│  │ Q: Yes/No Question              ││
│  │ A: Yes                          ││
│  └─────────────────────────────────┘│
├─────────────────────────────────────┤
│  Review Note (optional)             │
│  ┌─────────────────────────────────┐│
│  │ Textarea...                     ││
│  └─────────────────────────────────┘│
├─────────────────────────────────────┤
│  [Reject]              [Approve]    │
└─────────────────────────────────────┘
```

### Key Behavior
- **Loading state**: Shows spinner while submitting
- **Success**: Close modal, show success toast, emit "reviewed" event
- **Error**: Show inline error, keep modal open
- **Validation**: is_approved is required (boolean). review_note is optional (max 1000 chars)
- **Confirmation**: For "Reject", show a confirm dialog first ("Are you sure you want to reject this application?")

### Answer Rendering
Reuse rendering from `application-form-modal.vue` patterns:
- `text`/`url`: plain text display
- `single_choice`: radio-style display with the selected option highlighted
- `multiple_choice`: checkbox-style display with selected options checked
- `boolean`: "Yes" or "No" pill
- `number`: numeric value with optional min/max annotation

## Implementation Plan

### Step 1: Models & API Constants
1. Add `REGISTRATIONS` and `REVIEW_REGISTRATION` endpoint builders to `api.constants.ts`
2. Add interfaces and mapper functions to `activity.models.ts`

### Step 2: API Functions
1. Add `getActivityRegistrations(activityId, status?)` to `activities.api.ts`
2. Add `reviewRegistration(activityId, registrationId, payload)` to `activities.api.ts`

### Step 3: Route Registration
1. Add `STUDENT_ACTIVITY_REGISTRATIONS` to `app-routes.ts`
2. Add to `PROTECTED_ROUTES` set
3. Add page entry to `pages.json`

### Step 4: Wire Activity Detail Page
1. Import new route constant in `activity-detail.vue`
2. Replace the `review_applications` toast with `uni.navigateTo`

### Step 5: Build Registration List Page
1. Create `activity-registrations.vue`
2. Implement data fetching, status tabs, stats bar
3. Build dynamic filter popup
4. Handle empty/loading/error states

### Step 6: Build Review Modal
1. Create `registration-review-modal.vue`
2. Render questionnaire answers read-only
3. Implement approve/reject with review note
4. Handle loading, success, error states
5. Add rejection confirmation dialog

### Step 7: Verification
1. Confirm navigation from activity-detail works
2. Confirm registrations load with correct data
3. Confirm filters work for each question type
4. Confirm approve/reject calls the API and refreshes the list
5. Confirm error states display properly
