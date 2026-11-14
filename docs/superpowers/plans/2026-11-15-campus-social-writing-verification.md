# Social writing verification

## Baseline
- `npm test`: 169 passed, 15 failed (184 total). Failures: writing API getWritingConfig/getWritingState/createPost/updatePost/publishPost/getPost/getMyPost/getReport/inspectPost; mapper anonymous/named/admin/owner/cursor/config cases. Shared backend fixtures no longer contain post titles/title limits; client still requires them.
- `npm run type-check`: PASS.
- `npm run build:h5`: PASS (Browserslist age advisory).
- User confirms backend title removal. Live end-to-end acceptance has not yet been exercised.

## Final
Pending implementation.
