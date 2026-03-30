# 1. DESIGN STYLE SUMMARY

This design language is a **premium mobile-first soft-minimal system** built around oversized radii, calm surfaces, and extremely controlled hierarchy. It combines **clean fintech/health-tech SaaS clarity** with **editorial simplicity**, using large blocks, strong spacing, and reduced visual noise instead of decorative complexity. The style is **modern, polished, confident, and productized**, with emphasis on **high scanability, card-based workflows, icon-led navigation, and soft depth**. It supports both **light and dark themes** while preserving the same structure: rounded containers, quiet neutrals, strong primary accents, and highly legible typography.

**Keywords:** premium, mobile-first, soft-minimal, productized, card-driven, polished, spacious, high-clarity, modern SaaS

## Platform adaptation note

This style should be implemented for a **WeChat Mini Program environment** using **uni-app** conventions. Keep the visual language intact, but prefer **Mini Program-safe components, `rpx`-friendly spacing, `uni.scss` tokens, and `uview-plus` / wrapped app primitives** over browser-only tooling or DOM-heavy patterns.

---

# 2. VISUAL DNA (KEY PRINCIPLES)

## Layout philosophy

* The system is built around **stacked rounded modules** rather than flat page sections.
* Content is organized into **self-contained cards, tiles, and grouped actions**.
* Layout favors **single-column mobile flows** with strong vertical rhythm and repeated block patterns.
* Information is chunked into **small, digestible units**: top bar, hero/stat block, segmented controls, primary content cards, bottom navigation.

## Density

* Overall density is **medium-spacious**.
* Screens never feel empty, but they avoid crowding through generous padding and large rounded shapes.
* Important content gets breathing room; secondary details are compressed into smaller labels and supporting rows.

## Visual hierarchy strategy

* Hierarchy is created through **size, spacing, contrast, and containment**, not excessive color.
* Large headings anchor the screen.
* Primary actions are emphasized via **filled accent surfaces** or **strong contrast buttons**.
* Secondary items are grouped inside low-contrast containers.
* Metadata stays small, muted, and visually subordinate.

## Consistency patterns

* Everything follows a **rounded rectangle + circular icon button** language.
* Cards repeat the same structural grammar: title area, content block, supporting details, optional trailing action.
* Navigation items, chips, avatars, filters, and buttons all use the same radius logic and spacing cadence.
* Primary emphasis is always concentrated into **one or two focal regions per screen**.

## UX philosophy

* The system prioritizes **clarity first, polish second, speed third**.
* It feels premium because it removes friction and visual chaos, not because it adds visual effects.
* Interactions are designed to feel **obvious, touch-friendly, and calm**.
* The UI should feel fast and trustworthy, with every screen readable in seconds.

---

# 3. COLOR SYSTEM

## Primary color

Use this as the system primary:

* **Primary:** `#f4330e`

## Primary usage strategy

* Use `#f4330e` for:

  * primary CTA buttons
  * active tabs / selected chips
  * key highlights in cards
  * active navigation indicators
  * progress emphasis
  * important numeric emphasis only when action-oriented
* Do not flood the entire UI with primary. It is a **strategic emphasis color**, not a wallpaper color.

## Neutral palette

Create a disciplined neutral system:

### Light theme

* **App background:** `#F7F7F9` to `#FAFAFB`
* **Primary surface:** `#FFFFFF`
* **Secondary surface:** `#F1F2F4`
* **Tertiary surface / chip background:** `#ECEEF1`
* **Border:** `#E6E8EC`
* **Primary text:** `#111111`
* **Secondary text:** `#5F6673`
* **Muted text:** `#8B93A1`

### Dark theme

* **App background:** `#121218`
* **Primary surface:** `#1A1B23`
* **Secondary surface:** `#232532`
* **Tertiary surface / chip background:** `#2A2D3A`
* **Border:** `rgba(255,255,255,0.06)`
* **Primary text:** `#F7F8FA`
* **Secondary text:** `#B5BCC8`
* **Muted text:** `#8D94A3`

## Supporting accents

Use sparingly:

* **Success:** `#22C55E`
* **Warning:** `#F59E0B`
* **Info:** derive from softened primary tint or neutral blue-gray only when necessary
* **Destructive:** primary red-orange can already cover urgent emphasis, but keep destructive states slightly deeper than brand orange if needed

## Contrast level

* Contrast is **high for primary content, medium-low for chrome**.
* Important text must always sit on low-noise backgrounds.
* Card distinction comes from **surface shifts and shadows**, not aggressive borders.

## Rules for color usage

* One screen should have **one dominant accent story**.
* Use primary for **selection, action, and emphasis**, not for passive decoration.
* Large surfaces can use a soft tinted primary background only when they represent the main focal card.
* Keep secondary modules neutral so the primary stands out with authority.
* Avoid multiple saturated accent colors competing in the same viewport.

---

# 4. TYPOGRAPHY SYSTEM

## Font style

* Use a **modern sans-serif** with clean geometry and high legibility.
* Best fit: **PingFang SC**, **SF Pro**, or a similar contemporary UI sans that renders reliably in WeChat Mini Programs.
* If a custom web font is considered, treat it as optional and verify it carefully in the Mini Program runtime before adopting it broadly.

## Heading hierarchy

### H1

* Large, bold, compact line-height
* Used for screen-defining headlines
* Typical size: `32–40px`
* Weight: `700`

### H2

* Section title / major card heading
* Typical size: `24–28px`
* Weight: `600–700`

### H3

* Card titles / module headers
* Typical size: `18–22px`
* Weight: `600`

## Body text characteristics

* Primary body: `14–16px`
* Supporting body: `13–14px`
* Micro labels / metadata: `11–12px`
* Tight but readable line-height
* Minimal letter spacing adjustments; default tracking works

## Font weight patterns

* `700`: hero headlines, major numeric emphasis
* `600`: section headers, card titles, active navigation labels
* `500`: buttons, tabs, emphasized labels
* `400`: body and metadata

## Spacing between text elements

* Tight headline-to-subtitle spacing
* Medium spacing between section title and content
* Small gap between title and metadata inside cards
* Numeric summaries paired with short labels using close grouping

## Tone

* Tone is **professional, calm, and friendly**
* Never playful or exaggerated
* The typography should feel product-grade, not marketing-heavy

---

# 5. SPACING & LAYOUT SYSTEM

## Spacing scale

Base system:

* `4, 8, 12, 16, 20, 24, 32, 40`

Implementation note:

* These values describe the **visual scale**, not a requirement to literally ship `px` everywhere.
* In WeChat Mini Program implementation, map this system to **`rpx`-based sizing** where appropriate while preserving the same proportional rhythm.

Preferred working rhythm:

* **Tight:** 8–12
* **Standard:** 16
* **Comfortable:** 20–24
* **Sectional:** 32–40

## Padding inside components

* Small chips / circular buttons: `10–12`
* Standard buttons: `14–18` vertical, `18–24` horizontal
* Standard cards: `16–20`
* Hero/stat cards: `20–24`
* Large content blocks: `24–28`

## Gaps between sections

* Major screen sections: `24–32`
* Adjacent cards in a stack: `12–16`
* Inline elements: `8–12`

## Grid behavior

* Mobile layout is effectively a **single-column stack** with occasional **2-column tile grids** inside sections.
* Tiles usually maintain equal height and equal padding.
* Horizontal grouping uses consistent gutters and strong alignment.

## Alignment rules

* Left-align almost all content.
* Use right alignment only for utilities, counts, prices, and trailing actions.
* Keep section titles aligned to the same left edge as cards below them.
* Circular icon actions are centered precisely and never float loosely.

## Page structure patterns

Standard page pattern:

1. status/top safe area
2. compact top bar with avatar/back and utility actions
3. large page title or summary block
4. primary hero card / stat card / main action block
5. secondary sections with repeated cards or tiles
6. persistent bottom navigation

---

# 6. COMPONENT SYSTEM

## Buttons

### Shape

* Rounded pill or extra-large rounded rectangle
* Standard radius: `16–20`
* Full pill for CTA buttons where appropriate

### Size

* Medium to large tap targets
* Minimum height: `44px`
* Preferred height: `48–56px`

### Padding

* Vertical: `12–16px`
* Horizontal: `18–24px`

### Visual style

* **Primary:** solid `#f4330e`, white text
* **Secondary:** neutral filled surface, dark text
* **Ghost:** transparent with muted icon/text
* **Icon button:** circular, soft neutral background

### Hover / active behavior

* Hover: optional and non-essential; many Mini Program interactions are touch-only
* Active: subtle scale-down or pressed depth reduction
* Disabled: reduced contrast, no strong tint

---

## Inputs / Forms

### Height and padding

* Height: `44–52px`
* Internal padding: `14–16px`
* Search fields use leading icon + roomy horizontal padding

### Border style

* Prefer **border-light filled fields** over stark outlined inputs
* Background: soft neutral surface
* Border: 1px low-contrast

### Focus states

* Use 2-part focus:

  * border shifts toward primary tint
  * soft outer ring with low-opacity primary
* Never use harsh browser-default focus styles
* In Mini Program implementation, prioritize **pressed, selected, and validation states** over desktop-style focus styling

### Label positioning

* Placeholder or inline search style for simple fields
* External labels for form-heavy interfaces
* Labels should be small, muted, and closely tied to field

---

## Cards / Containers

### Border radius

* Small cards: `20px`
* Main cards: `24px`
* Hero cards: `28–32px`

### Shadow style

* Soft ambient shadow
* Very low blur contrast
* No harsh drop shadows

### Border usage

* Borders are subtle and often optional
* In light mode, use very faint 1px borders
* In dark mode, borders are nearly invisible and replaced by surface contrast

### Internal spacing

* Default: `16–20px`
* Feature cards: `20–24px`

### Visual weight

* Cards are the main organizing principle
* Important cards may use primary tint or stronger contrast surface
* Secondary cards remain low-noise and modular

---

## Navigation (Sidebar / Header)

### Structure

* Mobile-first top utility bar plus persistent bottom tab bar
* Top bar usually includes:

  * back/avatar on left
  * title/greeting
  * utilities on right

### Density

* Compact but spacious
* Icons have generous touch areas
* Labels are short and minimal

### Highlighting method

* Active nav uses:

  * filled tint
  * darker/lighter contrast
  * active icon color
  * subtle underline or glow only if extremely restrained

### Interaction style

* Navigation should feel tactile, immediate, and minimal
* No heavy separators or oversized labels

---

## Lists / Tables

### Row spacing

* Rows are spacious and touch-friendly
* Use `14–18px` vertical padding

### Separation style

* Prefer card rows or softly separated blocks over hard dividers
* If dividers exist, they should be hairline and faint

### Hover behavior

* Subtle background lift or tone shift when supported
* No aggressive table-striping or dense enterprise styling

---

# 7. ICONOGRAPHY & VISUAL ELEMENTS

## Icon style

* Minimal, clean, mostly outline icons
* Stroke-based icons with uniform visual weight
* Rounded icon containers are common

## Use of illustrations or graphics

* Imagery is used selectively inside hero/focal cards
* Avatars, circular profile crops, and contained visuals are preferred over large illustrations
* Charts are simplified and integrated into cards rather than dominating the screen

## Decorative elements

* Decoration is restrained
* Depth comes from radius, spacing, and surfaces, not ornaments
* Avoid abstract blobs, noisy gradients, random patterns, or skeuomorphic textures

---

# 8. SHADOWS, BORDERS, AND DEPTH

## Shadow softness and intensity

Use soft, premium shadows:

### Light mode

* `shadow-sm`: `0 1px 2px rgba(16,24,40,0.04)`
* `shadow-md`: `0 8px 24px rgba(16,24,40,0.08)`
* `shadow-lg`: `0 16px 40px rgba(16,24,40,0.10)`

### Dark mode

* Use extremely restrained shadow
* Rely more on surface contrast than large elevation

## Border thickness and color usage

* Standard border: `1px`
* Border color should be faint and neutral
* Borders separate surfaces quietly, never dominate

## Layering strategy

* Depth is **soft and controlled**
* Use **surface stacking**, not heavy skeuomorphic elevation
* Primary content can sit one elevation above page background
* Nested cards should not create visual clutter through stacked heavy shadows

---

# 9. INTERACTION & MOTION (INFERRED)

## UI responsiveness feel

* Fast, polished, and calm
* Motion should reinforce spatial hierarchy, not entertain

## Use of animations

* Use subtle transitions:

  * 150–250ms
  * ease-out for open/enter
  * ease-in-out for toggle/state change
* Micro-motions only:

  * button press
  * card lift
  * tab indicator movement
  * progress fill
  * modal/sheet rise

## Feedback patterns

* Hover: optional, never required for comprehension
* Focus: soft ring + clear selection tint
* Active: tiny scale reduction or pressed visual state
* Selected cards/chips: primary fill or tinted surface with stronger text contrast

---

# 10. DESIGN TOKENS (VERY IMPORTANT)

## Border radius scale

* `radius-sm`: `12px`
* `radius-md`: `16px`
* `radius-lg`: `20px`
* `radius-xl`: `24px`
* `radius-2xl`: `28px`
* `radius-pill`: `999px`

## Spacing scale

* `space-1`: `4px`
* `space-2`: `8px`
* `space-3`: `12px`
* `space-4`: `16px`
* `space-5`: `20px`
* `space-6`: `24px`
* `space-8`: `32px`
* `space-10`: `40px`

## Font size scale

* `text-xs`: `12px`
* `text-sm`: `14px`
* `text-base`: `16px`
* `text-lg`: `18px`
* `text-xl`: `20px`
* `text-2xl`: `24px`
* `text-3xl`: `30px`
* `text-4xl`: `36px`

## Font weight scale

* `regular`: `400`
* `medium`: `500`
* `semibold`: `600`
* `bold`: `700`

## Color roles

* `color-primary`: `#f4330e`
* `color-primary-foreground`: `#FFFFFF`
* `color-bg`: `#F7F7F9`
* `color-surface`: `#FFFFFF`
* `color-surface-muted`: `#F1F2F4`
* `color-border`: `#E6E8EC`
* `color-text`: `#111111`
* `color-text-secondary`: `#5F6673`
* `color-text-muted`: `#8B93A1`
* `color-dark-bg`: `#121218`
* `color-dark-surface`: `#1A1B23`
* `color-dark-surface-muted`: `#232532`
* `color-dark-border`: `rgba(255,255,255,0.06)`
* `color-dark-text`: `#F7F8FA`
* `color-dark-text-secondary`: `#B5BCC8`

## Shadow presets

* `shadow-soft-xs`: `0 1px 2px rgba(16,24,40,0.04)`
* `shadow-soft-sm`: `0 6px 16px rgba(16,24,40,0.06)`
* `shadow-soft-md`: `0 8px 24px rgba(16,24,40,0.08)`
* `shadow-soft-lg`: `0 16px 40px rgba(16,24,40,0.10)`

---

# 11. DO / DON’T RULES

## DO

* Use large radii consistently across cards, buttons, inputs, and navigation.
* Build screens from modular rounded surfaces rather than loose elements.
* Keep one clear focal point per screen.
* Use `#f4330e` only for high-value emphasis and active states.
* Preserve strong spacing rhythm and generous internal padding.
* Keep typography simple, modern, and highly legible.
* Use muted neutrals for most surfaces and chrome.
* Prefer soft shadows and quiet borders.
* Make every tap target feel comfortable on mobile.
* Reuse card, tile, chip, and icon-button patterns across the product.

## DON’T

* Do not use loud gradients, glossy effects, or neon saturation.
* Do not mix many accent colors in one screen.
* Do not use sharp corners or rigid enterprise tables.
* Do not introduce dense text-heavy layouts.
* Do not use thick borders, strong dividers, or harsh drop shadows.
* Do not overcrowd top bars, cards, or bottom navigation.
* Do not create inconsistent radii between similar components.
* Do not over-style empty states or secondary content.
* Do not use decorative background shapes that compete with the content.
* Do not let primary orange dominate every surface.

---

# 12. IMPLEMENTATION GUIDELINES (FOR AI CODING AGENT)

## Stack

* Use **uni-app + Vue 3**
* Use **`uni.scss` and tokenized shared styles**
* Use **`uview-plus`** as the base primitive layer where it fits
* Create a project-specific wrapper layer on top of `uview-plus` and native Mini Program-safe components to lock styling consistency

## Core implementation rules

1. **Create a token-driven theme first**

   * Define shared tokens for colors, radii, shadows, spacing, and typography in `uni.scss` or an equivalent shared theme layer
   * Mirror those tokens through CSS custom properties only where they are reliable in the target runtime
   * Never hardcode random values in components

2. **Build a small core component library**
   Create reusable app primitives:

   * `AppShellMobile`
   * `TopBar`
   * `BottomTabBar`
   * `PrimaryCard`
   * `StatCard`
   * `TileCard`
   * `IconButton`
   * `AvatarGroup`
   * `SegmentedControl`
   * `SearchField`
   * `PrimaryButton`
   * `SecondaryButton`
   * `ListRow`

   Prefer implementing these as:

   * wrapped `uview-plus` primitives where possible
   * `view` / `text` / `image` / `button` / `scroll-view` based components when custom structure is needed

3. **Enforce radius discipline**

   * Buttons, chips, cards, and icon buttons should use the token scale only
   * No ad hoc radius values

4. **Enforce spacing discipline**

   * Use spacing tokens only
   * Screen padding, card padding, and section gaps should follow a predictable pattern

5. **Limit surface styles**

   * Only a few approved surface variants:

     * default surface
     * muted surface
     * primary-highlight surface
     * dark surface
   * No random custom backgrounds per component

6. **Use Mini Program-safe primitives as behavior base, not final visual style**

   * Wrap `uview-plus` and native `uni-app` building blocks such as buttons, inputs, tabs, cards, popups, and sheets
   * Override them to match this design language
   * Do not mix raw default component styles with custom styles inconsistently

7. **Stay within WeChat Mini Program-friendly capabilities**

   * Prefer `rpx` for layout sizing and spacing on mobile surfaces
   * Use `uni` navigation and page patterns instead of web-router assumptions
   * Avoid interaction patterns that depend on hover, right click, or precise cursor behavior
   * Avoid relying on browser-only CSS or DOM behavior for core UI

## How to maintain consistency

* Every new component must inherit:

  * the same border radius scale
  * the same neutral palette
  * the same text role hierarchy
  * the same shadow presets
* Repeated patterns must be abstracted immediately once used more than twice.
* Layout must be assembled from pre-approved primitives rather than one-off custom blocks.

## How to avoid design drift

* Do not invent new visual treatments for each feature.
* Do not use new shadows, colors, or border styles unless added to the token system.
* Review each screen against 4 checkpoints:

  1. Is there one clear focal point?
  2. Are spacing and radii consistent?
  3. Is primary color used sparingly and intentionally?
  4. Does the screen look calm, premium, and mobile-first?

## When to reuse vs create new components

* Reuse when the structure is already present, even if content changes.
* Create a new component only when:

  * interaction pattern changes
  * semantic role changes
  * layout behavior changes materially
* Visual variation alone is not enough reason to create a new component.

## uni-app guidance

Use semantic class composition and shared tokens through wrapper components and scoped styles, for example:

* shared radius tokens from `uni.scss`
* surface classes for default / muted / primary-highlight cards
* text role classes for title / body / metadata
* approved shadow presets only where the Mini Program runtime renders them cleanly

Prefer wrapper components plus explicit prop variants for:

* button variants
* card variants
* chip states
* nav states

Prefer Mini Program-safe structure such as:

* `view`
* `text`
* `image`
* `button`
* `scroll-view`

Avoid drifting toward browser-specific layout assumptions such as deeply nested generic HTML, hover-led affordances, or web-only component libraries.

---

# 13. STYLE PROMPT (FOR AI UI GENERATION)

Design a [feature] in a premium mobile-first soft-minimal SaaS style using large rounded cards, calm neutral surfaces, strong spacing rhythm, modern sans-serif typography, soft shadows, and very limited accent usage. Use `#f4330e` as the only primary accent for active states, CTAs, and key highlights. Keep the layout card-driven, highly legible, and touch-friendly, with one clear focal point per screen, restrained decoration, and consistent radius, spacing, and surface tokens across all components. Implement it with **uni-app / WeChat Mini Program-friendly primitives**, favoring **`view` / `text` / `button` / `scroll-view` structure, `rpx`-aware spacing, shared `uni.scss` tokens, and wrapped `uview-plus` primitives** instead of browser-only UI assumptions.
