# Local activity discussion

L40–L42 use the existing Campusly activity and writing pages. The president opens **Discussion** from activity management and copies the announcement line into a writing post. The post presents a **Join activity discussion** button. Returning students see the discussion entry on the activity detail after a successful membership-checked read.

FastAPI authorizes the room, every send and every history page. The Go gateway receives the short-lived ticket as the first WebSocket frame and sends event hints. The browser fetches visible history over REST, deduplicates with canonical message IDs and sorts by server sequence. A serialized refresh from the beginning runs on entry, reconnect and every 10 seconds after the last refresh. That refresh picks up pin changes, backfills newly granted private history and removes history the current actor can no longer read. Private content and drafts are kept in memory. Hiding the page clears private messages and drafts. Failed sends keep their UUID and audience for an in-page retry. Only messages intersecting the foreground timeline contribute to read acknowledgements.

The server exposes the sender's database ID and president attribution; a sender display name (`sender_name` on the message payload) is optional. The timeline shows **You** or **President** first, then the sender's name when present, falling back to **Member #id**. Assistant assignments use the activity-scoped API. The timeline exposes president-only notice, pin and group deletion actions.

## Local checks

From the frontend checkout:

```sh
node --test src/app/data/api/discussion.api.test.mjs src/app/data/models/discussion*.test.mjs src/app/routes/writing-routes.test.mjs
npm run type-check
npm run build:h5
```

With Chrome and Puppeteer Core available, run this from the adjacent CAMS checkout. Pass the local Puppeteer entry path as the final argument, or omit it if Node can resolve `puppeteer-core` from `cams-h5/tests`.

```sh
CHAT_LAB_WRITING_ENABLED=true scripts/m2/start-b1.sh .venv/bin/python -c \
  'import runpy, sys; sys.argv[0] = "../cams-h5/tests/discussion-lab.py"; runpy.run_path(sys.argv[0], run_name="__main__")' \
  /path/to/puppeteer-core/lib/puppeteer/puppeteer-core.js
```

The runner starts Vite on loopback with `VITE_API_BASE_URL` pointing to the Vite origin plus `/api`, `CAMS_LOCAL_API_TARGET` pointing to FastAPI and `CAMS_LOCAL_CHAT_TARGET` pointing to the Go gateway. The dev proxy preserves the browser origin for the WebSocket upgrade. PostgreSQL, Redis, the four accounts and the activity are disposable. The lab uses a synthetic HTTPS announcement URL and opens its fragment on the loopback H5 origin.

## L50 manual checklist

1. In the local app, open a president-owned activity and copy its announcement line into a Campus Writing post. Open the post as a student without a registration, select **Join activity discussion**, then return to the group from the activity detail.
2. Exchange public messages with two students. Start a private inquiry with the button and another with `/private`. Reply from the president account. Check the lock labels and confirm the other student sees only public messages.
3. Grant and revoke a joined responder through the activity-scoped API. Check that the responder can see the earlier inquiry after granting access and that the browser clears the inquiry and draft on history revalidation after revocation.
4. Publish a notice, pin it and unpin it. Disconnect and reconnect a student while another student sends a message. Check the recovered message appears once.
5. Delete the disposable group from the president account. Verify open participants see the deletion state and the original invitation fails. Confirm the activity is still available.
