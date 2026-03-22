# Attendance Public Links (H5)

This document defines the public URL formats that presidents can share with students for attendance marking.

## 1) Standard Attendance Link

Use this format for standard token-based attendance:

`https://<your-domain>/attendance?token=<attendance_token>`

Supported short-token variants:

- `https://<your-domain>/attendance?t=s&k=<attendance_token>`
- `https://<your-domain>/attendance?t=r&k=<attendance_token>`

## 2) Volunteer Attendance Link

Use this format for volunteer-verified attendance:

`https://<your-domain>/a?t=v&w=<window_id>&v=<volunteer_id>&k=<volunteer_token>`

Required query params:

- `t=v`
- `w` = attendance window id
- `v` = volunteer id
- `k` = volunteer token

## Runtime Mapping in H5

Public paths are translated on app launch into the internal attendance page route:

- `/attendance` -> student attendance page
- `/a` -> student attendance page

The app preserves the incoming query params and keeps login protection. If a user is not authenticated, they are redirected to login and returned to the same attendance route afterward.
