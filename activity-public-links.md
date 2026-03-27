# Activity Public Links (H5)

This document defines the public URL formats that can be shared for opening activity detail.

## 1) Preferred Public Detail Link

Use this format for the cleanest shared link:

`https://<your-domain>/activity?id=<activity_id>`

Optional invite token:

`https://<your-domain>/activity?id=<activity_id>&invite=<invite_token>`

## 2) Backward-Compatible Public Formats

These formats are also supported and mapped to the same activity detail page:

- `https://<your-domain>/activities/<activity_id>`
- `https://<your-domain>/activities/<activity_id>/register`
- `https://<your-domain>/activities/<activity_id>/register?invite=<invite_token>`

## Runtime Mapping in H5

Public paths are translated on app launch into the internal activity detail route:

- `/activity?id=...` -> student activity detail page
- `/activities/<id>` -> student activity detail page
- `/activities/<id>/register` -> student activity detail page

The app preserves the `invite` query parameter (if present).

## Authentication Behavior

Activity detail remains a protected page.

If a user opens a public link while not logged in:

1. The app redirects to login.
2. After successful login, the user is returned to the same activity detail route (including query params).
