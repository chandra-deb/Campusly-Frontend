# Attendance Pages — Engaging Redesign (Celebration Lite)

## Scope

Redesign `src/modules/student/pages/attendance-entry.vue` and `src/modules/student/pages/attendance-confirmation.vue` to feel engaging, celebratory, and visually consistent with the Vibrant Campus design system (Prosperity Red theme).

## Theme

- **Palette:** Prosperity Red (default) — `$primary: #E63946`, `$secondary: #FF8C42`, `$primary-gradient: linear-gradient(135deg, #E63946, #FF8C42)`
- **Success state:** Green gradient (`#16a34a → #22c55e`) — departed from primary red to signal completion positively
- **Error state:** Red gradient (`#dc2626 → #f87171`)
- **Design tokens:** All hardcoded colors replaced with `$primary`, `$secondary`, `$success`, `$error`, `$text-primary`, `$text-secondary`, `$background`, `$surface`, `$shadow-ambient`, `$shadow-interactive`, `$radius-xl`, `$spacing-*`

## Page 1: Attendance Entry (`attendance-entry.vue`)

A transient bridge page that resolves QR parameters and redirects to the confirmation page.

### Layout

- **Full-viewport gradient background** — `$primary-gradient`, `min-height: 100vh`
- **Content centered** — flexbox centering (vertically and horizontally)
- **Transient states:** loading (resolving), error (invalid params)

### Loading State

- Custom spinning circle: `48px` border-based spinner, white on transparent white
- Title: **"Checking Attendance"** — white, `$h2-size`, bold
- Subtitle: "Processing attendance link..." — white at 75% opacity
- Shimmer progress bar: `200px` wide, `4px` tall, white-on-transparent with shimmer animation
- No `up-loading-page` — replaced by custom centered layout

### Error State

- Same gradient background (doesn't change)
- Error card overlays with negative margin (like confirmation card pattern)
- Red-tinted card: `background: #fef2f2`
- Error message
- CTA button: "Open Activities" — `$button-gradient`

### States Removed

- No `isResolving` vs error v-if toggle — both states share the gradient background
- Error state is a card within the same layout

## Page 2: Attendance Confirmation (`attendance-confirmation.vue`)

Primary attendance page with 5 states: loading, ready, submitting, completed, error.

### Page Chrome

- Background: `$background` (or a subtle gradient: `linear-gradient(180deg, #fef2f2 0%, $background 50%, #f0fdf4 100%)`)
- All cards: `$surface`, `$radius-xl`, `$shadow-ambient`

### State 1: Loading (initial eligibility check)

- Same pattern as entry page: full gradient background, centered spinner
- Title: "Checking Eligibility..."
- Auto-resolves to ready/completed/error

### State 2: Ready (confirm prompt)

**Gradient Hero Banner** (compact):
- Height: ~auto with padding 36px top/48px bottom
- Background: `$primary-gradient`
- Icon container: `56px` rounded square with translucent white background (`rgba(255,255,255,0.15)`)
- Title: "Attendance Check" or volunteer variant
- Subtitle: `infoMessage` text
- QR badge: small pill with `rgba(255,255,255,0.2)` background, displays `badgeText`

**Overlapping Status Card:**
- Negative margin (`margin-top: -24px`) on white card
- `border-radius: $radius-xl`, `box-shadow: $shadow-ambient`
- Activity info row: gradient icon container (`40px`, `$primary-gradient`) + activity ID and flow mode text
- Gradient CTA: "Confirm Attendance" — `$button-gradient`, `$radius-lg`, `$shadow-interactive`
- Plain button: "Back to Activities" — transparent, `$border` outline

### State 3: Submitting

- Full-gradient overlay (same as loading state)
- Centered spinner + "Marking attendance..." text
- Underlying card may be dimmed but visible

### State 4: Completed (success)

**Green Gradient Header:**
- Background: `linear-gradient(135deg, #16a34a, #22c55e)`
- Animated SVG checkmark: `72px` circle with white stroke, `stroke-dasharray` draw-in animation (`0.5s` ease-out, `0.2s` delay)
- Title: "Attendance Confirmed" (or "Attendance Already Marked")
- Subtitle: `successMessage`

**Receipt Card** (overlapping):
- White card, `$radius-xl`, dashed top border (`2px dashed #e2e8f0`)
- Receipt header: "ATTENDANCE RECEIPT" — uppercase, small, muted
- Key-value meta rows:
  - Activity: `#{{ activityId }}`
  - Confirmed At: `{{ displayMarkedAt }}`
  - Session: `{{ sessionNumber }}`
  - Window: `{{ windowNumber }}`
  - Verified By: `{{ verifiedBy }}` — with green checkmark icon
- Staggered entrance: each row fades in with `0.1s` delay cascade

**Confetti Particles:**
- CSS-only: `4-5` absolutely positioned `div`s
- Colored: gold (`#FFD700`), red (`#E63946`), green (`#22c55e`), orange (`#FF8C42`)
- Animation: `confettiFall` — `3s` ease-in-out infinite with staggered delays
- `pointer-events: none` — non-interactive

**Buttons:**
- "Open My Progress" — `$button-gradient`, `$shadow-interactive`
- "Back to Activities" — plain outline

### State 5: Error

**Red Gradient Header:**
- Background: `linear-gradient(135deg, #dc2626, #f87171)`
- X icon: `72px` circle with white X (SVG)
- Title: "Unable to Mark Attendance"
- Subtitle: error description

**Error Card:**
- Error message box: `#fef2f2` background, warning icon, error detail text
- "What You Can Do" suggestions box: `#f8fafc` background
  - Contact your activity organizer
  - Try scanning the QR code again
- Buttons: Retry (`$button-gradient`), Back to Activities (plain)

### Animations

| Animation | Target | Details |
|-----------|--------|---------|
| `spin` | Loading spinners | `1s` linear infinite rotation |
| `shimmer` | Progress bar | `1.5s` ease-in-out infinite slide |
| `drawCheck` | Success checkmark | `stroke-dashoffset: 25 → 0`, `0.5s`, `0.2s` delay |
| `confettiFall` | Confetti particles | `3s` ease-in-out infinite, staggered delays |
| `fadeInUp` | Receipt rows | `0.4s` ease-out, `0.1s` stagger |
| `pulse` | Loading icon (entry) | `2s` ease-in-out infinite scale |

### Key Code Changes

**`attendance-entry.vue`:**
- Remove `up-loading-page` and `up-button` usage
- Replace with custom full-gradient layout
- Keep script logic identical (query param parsing, redirect)
- Add `@/styles/design-tokens.scss` import

**`attendance-confirmation.vue`:**
- Remove `up-loading-page`
- Replace `up-icon` with SVG inline icons (animatable)
- Keep all script logic identical — only template and style changes
- Add `@/styles/design-tokens.scss` import
- Replace `up-tag` with custom badge pill
- Replace `up-button` with custom gradient/outline buttons

## Non-Goals

- No changes to script logic or data flow
- No new features or API calls
- No shared component creation
- No font loading (Plus Jakarta Sans not loaded — styling will fall through to system fonts as elsewhere)
- No theme switching
- No dark mode
