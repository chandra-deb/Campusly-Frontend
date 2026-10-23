# President Student Lookup: Desktop Layout

## Goal

Make the student lookup comfortable to use on laptop and desktop screens while keeping the existing compact, single-column mobile experience.

## Desktop wireframe

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ Organization name                                                       │
│ Find a student                                                          │
│ Look up a student to see registrations and attendance progress.          │
│                                                                          │
│ ┌────────────────────────────────────────────────────────────────────┐ │
│ │ Name or university student ID                                      │ │
│ │ Enter at least 2 characters                                        │ │
│ └────────────────────────────────────────────────────────────────────┘ │
│                                                                          │
│ Search your organization’s students                                     │
│ ┌────────────────────────────────┐  ┌────────────────────────────────┐ │
│ │ Avatar  Student name            │  │ Avatar  Student name            │ │
│ │         ID · Department · Year  │  │         ID · Department · Year  │ │
│ └────────────────────────────────┘  └────────────────────────────────┘ │
│ ┌────────────────────────────────┐  ┌────────────────────────────────┐ │
│ │ Avatar  Student name            │  │ Avatar  Student name            │ │
│ └────────────────────────────────┘  └────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────┘
```

After choosing a student, the selected student summary remains at the top, followed by the registration heading and a two-column grid of activity cards. Each card keeps its title, start date, attendance count, progress bar, and click-through affordance together.

## Responsive behavior

- Below 768 CSS pixels, retain the existing single-column layout and mobile spacing.
- At 768 CSS pixels and above, center the page in a maximum 1180-pixel content area with larger, pixel-based desktop type and spacing.
- Keep the search control readable and capped at 760 pixels rather than stretching it across an ultrawide display.
- Display student results and activity cards in two equal columns; state and section-heading content spans the available row as needed.
- Preserve the existing search, loading, empty, error, selection, and navigation behavior at every width.

## Implementation notes

The layout uses a desktop media query in `president-student-lookup.vue`. A full-width page shell paints the background across the viewport, while the inner page container stays centered and capped in width. Activity cards are grouped in a grid wrapper so the same data and interaction can flow from one column on mobile to two columns on desktop.
