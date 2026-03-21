---
name: h5-uview-plus-ui-designer
description: 'Design and implement H5 pages using uView Plus in uni-app Vue 3. Use when building or refining mobile-first UI, discovering components, searching uView Plus docs, selecting patterns, and generating production-ready pages with responsive behavior and clean state handling.'
argument-hint: 'Describe page goal, target users, and key interactions to build with uView Plus'
---

# H5 uView Plus UI Designer

## What This Skill Produces
- A low-fidelity page structure first (sections and hierarchy) plus component mapping.
- A complete H5-first page or feature UI after structure and mapping approval.
- Component choices justified by real uView Plus documentation.
- Search-driven component selection from the official docs before implementation.
- Ready-to-run Vue/uni-app code aligned with the existing project structure.

## When To Use
- Build a new H5 page in uni-app + Vue 3.
- Upgrade plain HTML/CSS sections to uView Plus components.
- Add interactions such as forms, tabs, popups, lists, filters, and empty/loading states.
- Need to quickly find the right component API from uView Plus docs.
- Want a structure-first workflow before full implementation.

## Scope
- Workspace-scoped skill at `.github/skills/h5-uview-plus-ui-designer/SKILL.md` for this repository.

## Primary Reference
- Start here: [uView Plus component intro](https://uview-plus.jiangruyi.com/components/intro.html)

## Component Discovery Protocol
1. Always fetch the official uView Plus intro page first.
2. Search the fetched content for component names matching the feature intent.
3. Open the most relevant component docs and confirm props/events/slots before coding.
4. In the implementation summary, list the exact components selected and why.

## Workflow
1. Confirm the feature goal.
Ask for page objective, target user action, data source, and success criteria.

2. Gather visual and behavior constraints.
Capture required sections, form fields, validation rules, loading/empty/error states, and mobile breakpoints.

3. Discover candidate components from official docs.
Use the intro page as entry and search by feature intent, such as:
- input, form, select, picker
- tabs, navbar, popup, action sheet
- list, cell, card, badge, tag
- upload, image, swiper, skeleton, empty

4. Shortlist and justify components.
For each section of the UI, pick one primary uView Plus component and note why it fits better than alternatives.

5. Compose low-fidelity page structure first.
Lay out a mobile-first hierarchy: page shell, filters/actions, content area, feedback states, and bottom actions.

6. Produce component mapping before code.
Map each section to a preferred uView Plus component and a fallback native uni component when simpler.

7. Implement with project conventions.
Use existing app patterns for routing, state, APIs, and naming. Keep components reusable where possible.

8. Add state and interaction logic.
Handle loading, refresh, pagination, form submit, validation, disabled states, and error messages.

9. Validate on H5 responsiveness.
Check spacing, tap targets, scroll behavior, and sticky/fixed elements for small screens.

10. Deliver with a usage note.
Provide structure summary, mapping table, what was built, which components were used, and where to extend next.

## Decision Rules
- If multiple components can solve the same section, prefer the one with simpler props/events and clearer mobile UX.
- Prefer uView Plus for major interactive sections, but use native uni components when they are simpler and equally clear.
- If a section is form-heavy, prioritize built-in validation flow and input ergonomics.
- If content density is high, prioritize list/cell patterns with progressive disclosure.
- If data is async, always include loading, empty, and error states.

## Quality Checklist
- Starts with low-fidelity structure and section-to-component mapping before final code.
- Uses uView Plus for key interactions and native uni components where simpler.
- Mobile-first layout is readable and touch-friendly.
- Includes loading, empty, and error handling.
- Keeps code modular and consistent with existing app architecture.
- Avoids hardcoded magic values for spacing/colors when project tokens exist.

## Prompt Examples
- /h5-uview-plus-ui-designer Build a student event list page with tabs, filters, and registration CTA.
- /h5-uview-plus-ui-designer Redesign this login page using uView Plus form components and validation.
- /h5-uview-plus-ui-designer Create a volunteer profile edit page with avatar upload, pickers, and save states.
