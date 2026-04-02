# Design Style: Minimalist Modern

## Design Philosophy

### Core Principle

**Clarity through structure, character through bold detail.** This design system embraces modern web layouts and dynamic interactions while honoring minimalist foundations. Every element that appears has earned its place—but those elements are executed with deliberate flair and precision.

Whitespace is a precision instrument for directing attention. Motion is communication. Color is concentrated into a single, electrifying accent that commands the eye.

### The Visual Vibe

**Professional yet design-forward. Confident and artistic. Refined but alive.**

**Emotional Keywords:** Confident, Sophisticated, Alive, Premium, Contemporary.

**What This Design Is NOT:** Not sterile, not generic, not busy, not flat, not cold.

---

## Design Token System

### Color Palette

| Token | Value | Usage |
|:------|:------|:------|
| `background` | `#FAFAFA` | Primary canvas |
| `foreground` | `#0F172A` | Primary text, inverted section backgrounds |
| `muted` | `#F1F5F9` | Secondary surfaces, subtle fills |
| `muted-foreground` | `#64748B` | Secondary text, descriptions |
| `accent` | `#DC2626` | Primary action color |
| `accent-secondary` | `#F87171` | Gradient endpoint |
| `accent-foreground` | `#FFFFFF` | Text on accent backgrounds |
| `border` | `#E2E8F0` | Structural borders |
| `card` | `#FFFFFF` | Elevated surfaces |
| `ring` | `#DC2626` | Focus rings |

**Signature Gradient:**
```css
background: linear-gradient(to right, #DC2626, #F87171);
```

### Typography

- **Display:** `'Calistoga', Georgia, serif` — Headlines only
- **Body/UI:** `'Inter', system-ui, sans-serif` — All body text and UI
- **Mono:** `'JetBrains Mono', monospace` — Labels, badges, technical callouts

| Element | Size | Font | Weight |
|:--------|:-----|:-----|:-------|
| Hero Headline | 5.25rem | Calistoga | Normal |
| Section Headlines | 3.25rem | Calistoga | Normal |
| Card Titles | lg–2xl | Inter | 600 |
| Body Text | base–lg | Inter | 400 |
| Section Labels | xs (12px) | JetBrains Mono | 400 |

### Spacing

Base scale: `4, 8, 12, 16, 20, 24, 32, 40`

- Section padding: generous (`py-28` to `py-44`)
- Container: `max-w-6xl` (72rem) centered
- Grid gaps: `gap-5` to `gap-8`

### Border Radius

| Token | Value |
|:------|:------|
| `radius-sm` | 8px |
| `radius-md` | 12px |
| `radius-lg` | 16px |
| `radius-xl` | 20px |
| `radius-2xl` | 24px |
| `radius-pill` | 999px |

### Shadows

| Token | Value |
|:------|:------|
| `shadow-sm` | `0 1px 3px rgba(0,0,0,0.06)` |
| `shadow-md` | `0 4px 6px rgba(0,0,0,0.07)` |
| `shadow-lg` | `0 10px 15px rgba(0,0,0,0.08)` |
| `shadow-xl` | `0 20px 25px rgba(0,0,0,0.1)` |
| `shadow-accent` | `0 4px 14px rgba(220,38,38,0.25)` |
| `shadow-accent-lg` | `0 8px 24px rgba(220,38,38,0.35)` |

---

## Component Patterns

### Buttons

**Primary:** Gradient `accent → accent-secondary`, white text, `rounded-xl`, lifts on hover with accent shadow.
**Secondary:** Transparent bg, `border` color border, shifts to `accent/30` on hover.
**Ghost:** No border/bg, muted text darkens on hover.

### Cards

White background, `1px` border, `rounded-xl`/`rounded-2xl`, `shadow-md` default → `shadow-xl` on hover.
Featured cards use gradient border (2px stroke via nested divs).

### Inputs

Height `h-12`–`h-14`, `1px` border, `rounded-lg`/`rounded-xl`, focus: `ring-2 ring-accent ring-offset-2`.

### Section Labels

Pill badge: `rounded-full`, accent border at 30% opacity, accent bg at 5%, pulsing accent dot, uppercase monospace text.

---

## Signature Elements

1. **Gradient text highlights** on key headline words
2. **Inverted contrast sections** (`foreground` bg, light text, dot pattern)
3. **Animated elements** (floating cards, pulsing dots, rotating rings)
4. **Dual-font typography** (Calistoga + Inter)
5. **Gradient icon backgrounds**
6. **Gradient border effects** on featured elements

---

## Animation

- Standard transitions: `200ms ease-out`
- Entrance: `700ms` with `0.1s` stagger
- Floating: `4–5s` ease-in-out infinite, ±10px
- Pulsing: `2s` infinite scale/opacity
- Rotating: `60s` linear infinite
- Respect `prefers-reduced-motion`

---

## Implementation Notes

### Stack
- **uni-app + Vue 3 + TypeScript + Vite**
- Tokens live in `src/uni.scss` (SCSS) and `src/App.vue` (CSS custom properties)
- Fonts loaded via Google Fonts in `index.html`
- Shared components in `src/components/`
- Scoped SCSS in page SFCs

### Key Rules
- Use CSS custom properties (`var(--ds-*)`) in component styles
- Use SCSS variables (`$ds-*`) where preprocessor logic is needed
- Reference design tokens—never hardcode random values
- Use `view`, `text`, `image`, `button` primitives
- Navigation via `uni.*` APIs and `APP_ROUTES`
