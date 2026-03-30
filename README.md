# Student Core Mini App

This repo is a `uni-app` + Vue 3 project that can target both H5 and WeChat Mini Programs.

## Local development

Install dependencies:

```bash
npm install
```

Start the H5 build:

```bash
npm run dev
```

Start the WeChat Mini Program build:

```bash
npm run dev:mp-weixin
```

Then open WeChat DevTools and import the generated project from `dist/dev/mp-weixin`.

## WeChat setup

Before running this in WeChat, update these project settings:

1. Set your Mini Program `AppID` in `src/manifest.json`.
2. Create a local env file such as `.env.mp-weixin.local` with your public HTTPS API:

```bash
VITE_API_BASE_URL=https://your-public-api.example/api
```

3. Add that API domain to the WeChat Mini Program request-domain whitelist.
4. Keep H5 local development on a separate `.env.local` if you still want to use `http://localhost`.

## Shared entry flows

The repo is configured so that:

- H5 public links like `/activity` and `/attendance` are handled in the app shell.
- WeChat Mini Program sharing uses page paths and query params instead of browser URLs.
- Attendance entry pages can also consume WeChat QR `scene` params when they are present.
