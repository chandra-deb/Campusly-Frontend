---
name: Vibrant Campus
aesthetic: Chinese Super App
themes:
  - name: Prosperity Red
    id: prosperity-red
    description: Classic Chinese app look - JD.com, Pinduoduo style. High energy, urgency, prosperity.
    primary: '#E63946'
    primary-light: '#FF6B6B'
    primary-dark: '#C1121F'
    secondary: '#FF8C42'
    accent: '#FFD700'
    gradient-start: '#E63946'
    gradient-end: '#FF8C42'
    background: '#F5F5F5'
    surface: '#FFFFFF'
    card: '#FFFFFF'
    text-primary: '#1A1A1A'
    text-secondary: '#666666'
    text-on-primary: '#FFFFFF'
    text-hint: '#999999'
    success: '#4CAF50'
    warning: '#FF9800'
    error: '#F44336'
    info: '#2196F3'
    divider: '#EEEEEE'
    border: '#E0E0E0'
    disabled: '#BDBDBD'
    nav-bar-background: '#FFFFFF'
    nav-bar-active: '#E63946'
    nav-bar-inactive: '#999999'
  - name: Tech Blue
    id: tech-blue
    description: Trustworthy, modern - Alipay, Tencent style. Good for student services, professional feel.
    primary: '#1890FF'
    primary-light: '#40A9FF'
    primary-dark: '#096DD9'
    secondary: '#722ED1'
    accent: '#13C2C2'
    gradient-start: '#1890FF'
    gradient-end: '#722ED1'
    background: '#F0F2F5'
    surface: '#FFFFFF'
    card: '#FFFFFF'
    text-primary: '#1A1A1A'
    text-secondary: '#666666'
    text-on-primary: '#FFFFFF'
    text-hint: '#999999'
    success: '#52C41A'
    warning: '#FAAD14'
    error: '#FF4D4F'
    info: '#1890FF'
    divider: '#E8E8E8'
    border: '#D9D9D9'
    disabled: '#BFBFBF'
    nav-bar-background: '#FFFFFF'
    nav-bar-active: '#1890FF'
    nav-bar-inactive: '#999999'
  - name: Premium Gold
    id: premium-gold
    description: High-end, exclusive - Meituan VIP style. Good for premium features, special events.
    primary: '#D4A574'
    primary-light: '#E8C9A0'
    primary-dark: '#B8860B'
    secondary: '#2C2C2C'
    accent: '#FFD700'
    gradient-start: '#D4A574'
    gradient-end: '#B8860B'
    background: '#FAF8F5'
    surface: '#FFFFFF'
    card: '#FFFFFF'
    text-primary: '#2C2C2C'
    text-secondary: '#666666'
    text-on-primary: '#FFFFFF'
    text-hint: '#999999'
    success: '#52C41A'
    warning: '#FAAD14'
    error: '#CF1322'
    info: '#1890FF'
    divider: '#F0E6D8'
    border: '#E8DCC8'
    disabled: '#CCCCCC'
    nav-bar-background: '#FFFFFF'
    nav-bar-active: '#D4A574'
    nav-bar-inactive: '#999999'
typography:
  h1:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 32px
  h2:
    fontFamily: Plus Jakarta Sans
    fontSize: 20px
    fontWeight: '700'
    lineHeight: 28px
  h3:
    fontFamily: Plus Jakarta Sans
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 24px
  body-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '500'
    lineHeight: 24px
  body-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  label-bold:
    fontFamily: Plus Jakarta Sans
    fontSize: 12px
    fontWeight: '700'
    lineHeight: 16px
    letterSpacing: 0.02em
  label-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 14px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  base: 4px
  xs: 8px
  sm: 12px
  md: 16px
  lg: 24px
  xl: 32px
  container-margin: 20px
  gutter: 16px
---

## Brand & Style

This design system adopts a Chinese-style "Super App" aesthetic, optimized for high-density mobile interfaces with vibrant, saturated colors and gradient-heavy UI elements. The design philosophy draws inspiration from leading Chinese apps like JD.com, Alipay, WeChat, Pinduoduo, and Meituan.

The system supports **three dynamic themes** that users can switch between:

1. **Prosperity Red (Default)** - Classic Chinese red with orange gradient. High energy, urgency, and prosperity. Inspired by JD.com and Pinduoduo.
2. **Tech Blue** - Modern, trustworthy blue-to-purple gradient. Professional and service-oriented. Inspired by Alipay and Tencent.
3. **Premium Gold** - Elegant gold tones with dark secondary. High-end, VIP experience. Inspired by Meituan VIP.

## Color Philosophy

The color system is designed around these principles:

- **Vibrant & Saturated**: Primary colors are bold and attention-grabbing, suitable for call-to-action elements
- **High Contrast**: Text uses near-black (#1A1A1A) on white/light backgrounds for maximum readability
- **Gradient-First**: Primary buttons, cards, and hero elements use diagonal gradients from primary to secondary colors
- **Status Clarity**: Success (green), Warning (orange), Error (red), and Info (blue) follow universal conventions

### Primary Gradient (Chinese-style)

All themes feature a signature diagonal gradient used for:
- Primary buttons
- Active filter pills
- Hero banners
- Feature cards

```css
/* Prosperity Red (Default) */
background: linear-gradient(135deg, #E63946, #FF8C42);

/* Tech Blue */
background: linear-gradient(135deg, #1890FF, #722ED1);

/* Premium Gold */
background: linear-gradient(135deg, #D4A574, #B8860B);
```

### Theme Comparison

| Element | Prosperity Red | Tech Blue | Premium Gold |
|---------|---------------|-----------|--------------|
| Primary | `#E63946` | `#1890FF` | `#D4A574` |
| Secondary | `#FF8C42` | `#722ED1` | `#2C2C2C` |
| Accent | `#FFD700` | `#13C2C2` | `#FFD700` |
| Background | `#F5F5F5` | `#F0F2F5` | `#FAF8F5` |
| Text Primary | `#1A1A1A` | `#1A1A1A` | `#2C2C2C` |
| Text Secondary | `#666666` | `#666666` | `#666666` |

## Typography

This design system utilizes **Plus Jakarta Sans** for its friendly, geometric, and modern characteristics. The typography relies on varying weights rather than many different font sizes to establish hierarchy.

Headlines should be bold and tight, creating a punchy, editorial feel. Body text remains airy with generous line height for readability. Labels and status tags use a slightly heavier weight and occasional uppercase styling to stand out against colorful backgrounds.

## Layout & Spacing

The layout philosophy follows a **fluid grid** model with fixed horizontal margins for mobile views. A consistent 4px baseline shift is used to maintain rhythm.

- **Margins:** Standard mobile views use a 20px side margin to give the content room to breathe.
- **Grouping:** Elements within a card are spaced with 12px (sm) or 16px (md) gaps.
- **Sectioning:** Large sections or distinct vertical blocks are separated by 24px-32px (lg-xl) to prevent visual clutter.

## Elevation & Depth

Hierarchy is established through **Ambient Shadows** and **Tonal Layers**. 

1. **Surface 0:** The main application background (light grey per theme: `#F5F5F5`, `#F0F2F5`, or `#FAF8F5`).
2. **Surface 1 (Cards):** Soft, diffused shadows with a large blur radius (e.g., `0px 10px 20px rgba(0,0,0,0.05)`) create a lifted effect.
3. **Interactive Layers:** Primary action buttons and hero cards use a more pronounced shadow with the primary color at 15% opacity to create a colored "glow" effect.
4. **Overlays:** Modals and bottom sheets use a backdrop blur to maintain context while focusing the user.

## Shapes

The shape language is "Extra Rounded," reflecting the approachable and youthful brand personality.

- **Small Components:** Tags and badges use a pill shape (fully rounded, `border-radius: 9999px`).
- **Standard Components:** Regular buttons and input fields use a 12px-16px radius.
- **Icon Containers:** Rounded squares with 12px radius and pastel backgrounds.
- **Large Components:** Cards and main containers use a 24px radius (`rounded-xl`) to create a soft, friendly silhouette.
- **Media:** Profile pictures and avatars are always circular.

## Components

### Buttons
- **Primary:** Gradient background (theme-specific diagonal gradient), white text, bold weight, and a soft colored shadow.
- **Secondary:** White background with a thin border or a very light grey fill, using primary color text.
- **Ghost:** No background, primary color text, used for less critical actions like "More".

### Cards
- **Feature Card:** Uses the theme gradient with white text.
- **Standard Card:** White background, subtle 1px light grey border (`#E0E0E0`), and a soft drop shadow. Internal padding is consistently 16px or 20px.
- **Activity Card:** Horizontal layout with 48x48px icon container on the left, content on the right.

### Badges & Chips
- **Status Tags:** Small, high-radius (pill) shapes. Use a light background (10-15% opacity of the accent color) with high-contrast text of the same hue.
- **Type Badges:** Activity types (General, Workshop, Competition) use distinct pastel backgrounds:
  - General: Blue tint (`#e3f2fd`) with dark blue text (`#1565c0`)
  - Workshop: Orange tint (`#fce4cc`) with secondary color text (`#FF8C42`)
  - Competition: Gold tint (`#fff3d6`) with gold accent text (`#FFD700`)

### Filter Pills
- **Inactive:** Light grey background (`$surface-container` or `#EEEEEE`), secondary text color.
- **Active:** Theme gradient background, white text, colored shadow.
- **Shape:** Full pill (`border-radius: 9999px`), padding 8px 16px.

### Iconography
- Icons are housed in rounded square containers (12px radius) with pastel backgrounds.
- Icon size: 24px standard, 14px for meta information rows.
- The icon color itself should be a darker shade of the background color for a cohesive "monochrome-tint" look.
- Activity type icons:
  - General: `list-dot` icon
  - Workshop: `settings` icon
  - Competition: `trophy` icon

### Input Fields
- Search bars and text inputs use a very light grey background (`#F1F3F4`) or a white background with a subtle border, featuring high corner radius (pill-style for search) to match the overall shape language.

### Bottom Navigation
- **Background:** White (`#FFFFFF`)
- **Active:** Theme primary color
- **Inactive:** Grey (`#999999`)
- **Icons:** Standard uview-plus icon names
