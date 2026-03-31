# Backend API Requests

Use this file to track frontend features that currently rely on dummy data, mock contracts, or partial backend support.

This file is a fallback draft log. Prefer creating or updating a GitHub issue in `https://github.com/chandra-deb/CAMS` first. Only use this file when GitHub issue creation is unavailable or you need a local draft before posting.

Append new requests at the bottom using the template below.

---

## YYYY-MM-DD - Feature Name

### Summary

Write this section for quick backend understanding. Use simple language and explain the screen, what the user is trying to do, what is missing today, and what backend support is needed.

- Screen or flow:
- Frontend goal:
- Current status:

### Why existing API is not enough

- Missing endpoint or contract gap:
- OpenAPI endpoints checked:

### Proposed endpoint

- Method:
- Path:
- Auth / caller role:

### Request contract

#### Query params

- `example`: description

#### Request body

```json
{}
```

### Response contract

```json
{}
```

### Validation and error cases

- `400`:
- `401` / `403`:
- `404`:
- `409`:

### Frontend temporary implementation

- Dummy data files:
- UI files:
- Swap-in plan:

### Notes for backend developer

- Business rules:
- Sorting / filtering / pagination:
- Anything the frontend assumes:
