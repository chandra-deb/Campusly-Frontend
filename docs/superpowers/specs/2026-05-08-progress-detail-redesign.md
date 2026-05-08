# Progress Detail Page — Quest Board Redesign

## Overview

Redesign the student progress-detail page (`src/modules/student/pages/progress-detail.vue`) with a gamified "Quest Board" aesthetic using the existing Prosperity Red design system tokens. The page shows a student's attendance progress across sessions (each with multiple attendance windows) for a given activity.

## Design System Integration

- Convert from inline CSS to `<style scoped lang="scss">` with `@import '@/styles/design-tokens.scss'`
- Use design token variables throughout: `$primary`, `$secondary`, `$accent`, `$success`, `$warning`, `$error`, `$primary-gradient`, `$shadow-*`, `$radius-*`, `$spacing-*`, typography tokens
- No dark mode — keep light/white backgrounds using `$background` (#F5F5F5), `$surface` (#FFFFFF)

## Page Layout (top to bottom)

### 1. Live Verification Clock (anti-screenshot measure)

- Full-width card, white background, `$error` (#E63946) border (2px)
- Pulsing red dot (CSS animation: `box-shadow` pulse)
- "LIVE VERIFICATION" label in uppercase with "REAL-TIME" badge
- Clock display: `YYYY-MM-DD HH:MM:SS.mmm` with milliseconds updating every 100ms
  - Tabular-nums font-variant for stable layout
  - Milliseconds in muted color
- Student ID shown on the right side
- Purpose: a screenshot freezes the clock + milliseconds, making it obvious to organizers

### 2. Hero Quest Card

- `$primary-gradient` (linear-gradient 135deg, `$gradient-start` #E63946 → `$gradient-end` #FF8C42)
- Title: Activity title with "Level N" badge (pill, translucent white bg)
- Subtitle: Activity type / description
- Quest completion progress bar with `$accent` (#FFD700) fill
- 3-column stat row: Sessions (X/Y), Windows (X/Y), Rate (X%)
- Uses `$shadow-interactive` for elevation

### 3. Session Journey (main content)

- White card with `$shadow-ambient`
- "🏆 Session Journey" header
- Session cards in vertical list, each with a left-colored border strip:

#### Session States

| State   | Left Border | Circle Icon | Badge            | Show Windows? |
|---------|-------------|-------------|------------------|---------------|
| ATTENDED | `$success` (#4CAF50) | Green circle ✓ | "ATTENDED" on green bg | No — compact, already confirmed |
| PARTIAL | `$warning` (#FF9800) | Orange circle ⚠ | "PARTIAL" on orange bg | Yes — shows proof of which windows missed |
| LIVE    | `$primary` (#E63946) | Red-orange gradient ⚔️ (with glow) | "🔴 LIVE" on primary gradient | Yes — real-time view |
| MISSED  | `$error` (#F44336) | Red circle ✗ | "MISSED" on red bg | No — nothing to show |
| UPCOMING | `$divider` (#EEEEEE) | Gray circle ? | "UPCOMING" on gray bg | No — not started |

#### Window Chips (shown for PARTIAL and LIVE sessions)

- Displayed below the session card (indented 44px from left)
- Flex-wrap row of pill badges
- Attended window: green bg, shows "W1: HH:MM ✓"
- Missed window: red bg, shows "W2: Missed ✗"
- Pending window (live): primary red bg, shows "W2: Pending ⏳"
- Upcoming window (live): gray dashed border, shows "W3: Upcoming ❓"

#### Session Data per card

- Session name + date (e.g. "Session 1 · 3/10/2026")
- Window count (e.g. "3/3 windows")
- Time range (e.g. "09:30 - 11:00") — for past sessions

## States

- **Loading**: `<up-skeleton>` (existing pattern)
- **Error (no data)**: Error card with retry button (existing pattern)
- **Has data**: Full quest board layout (as above)
- **Empty**: `<up-empty>` (existing pattern)

## Data Flow

- Existing API: `getActivityAttendanceProgress(activityId)` → `AttendanceProgressResponse`
- Existing models: `AttendanceSessionProgress`, `AttendanceWindowDetail`
- Session phase logic (`sessionPhase`): compute `live | upcoming | closed` from `start_time`/`end_time` vs `Date.now()`
- Session state derives from phase + `is_complete` + `attended_windows`/`total_windows`

## Window Display Logic

```
if session.is_complete && session.attended_windows === session.total_windows
  → ATTENDED (hide windows)
else if session.attended_windows > 0
  → PARTIAL (show windows)
else if sessionPhase === 'live'
  → LIVE (show windows)
else if session.attended_windows === 0 && !session.is_complete
  → MISSED (hide windows)
else
  → UPCOMING (hide windows)
```

## Responsibilities (file structure)

Keep as a single page component — the page is self-contained and not excessively large. No refactoring into sub-components needed.

## Files Changed

- `src/modules/student/pages/progress-detail.vue` — full rewrite of template, script, and styles

## What's Removed

- Old dark teal/cyan hero gradient (replaced with Prosperity Red)
- Old red-bordered verification clock (replaced with cleaner white-card clock)
- Old session-card variants (replaced with left-border + attendance badge pattern)
- Old window chip grid (replaced with colored pill badges)
- Old `live-box` styling
- `identity-row` section (replaced with inline Student ID in clock card)

## What's Kept

- Live clock interval logic (updated to include milliseconds)
- Student identity from auth store
- API data fetching and error handling
- Pull-to-refresh
- Session phase computation

## Not in Scope

- Backend changes
- Navigation/routing changes
- Other pages
