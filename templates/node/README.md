# Node.js

[Live demo](https://ajc-node-example-20261106-fe5f2a86.onbld.com)

![Node.js task board with Build styling](docs/screenshot.png)

A standalone JSON task API and plain JavaScript UI using Node.js 26's built-in HTTP server. There are no runtime dependencies, frontend build, or database. Copy this directory anywhere; it owns its assets, development dependencies, tests, and Dockerfile.

Tasks are shared within one process and survive page reloads. Restarting or redeploying restores sample tasks. Keep one instance: additional workers or replicas have separate stores. This sample has no authentication or durable storage.

## Run

With Node.js 26 and npm installed, from this directory:

```sh
npm ci
npm start
```

Open http://localhost:5180. `HOST` defaults to `0.0.0.0`; `PORT` defaults to `5180`. `npm start` and `npm run dev` load an optional `.env`; copy `.env.example` to `.env` for local overrides. Behind a proxy, set `PUBLIC_ORIGIN` to the exact public HTTPS origin. Direct `node server.mjs` reads only exported environment variables.

`npm run dev` enables Node's watch mode. Production needs only `node server.mjs`; npm dependencies are development-only.

## API

| Method and path | Result |
| --- | --- |
| `GET /api/tasks` | `{ "tasks": [...] }` |
| `POST /api/tasks` | Create; `201`, `{ "task": ... }` |
| `PATCH /api/tasks/:id` | Update title, completion, tags, or checklist |
| `DELETE /api/tasks/:id` | Delete; `204` |
| `GET /healthz` | Liveness |
| `GET /readyz` | Readiness |

Read endpoints support `HEAD`. Writes require valid UTF-8 JSON objects of at most 64 KiB and a matching browser origin when an Origin header is present. Titles are trimmed and limited to 160 Unicode code points. Tags and checklist entries are validated; partial updates retain other task fields and creation timestamps. Unknown routes/assets return `404`.

## Checks

```sh
npm ci
npm run check
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Checks use Node's syntax checker and native test runner. `build` validates the sources; this app does not generate a bundle. Browser tests use pinned Playwright and exercise CRUD, reload persistence, desktop/mobile layouts, and missing assets. On Linux, `npx playwright install --with-deps chromium` installs system dependencies. Set `BROWSER_PATH` to an existing Chrome/Chromium executable instead of downloading a browser.

Prefix `npm run test:e2e` with `BASE_URL=https://your-app.onbld.com` to test a deployed app. Tests then skip local startup and clean up only their own records.

## Docker

Use this directory as the build context:

```sh
docker build -t example-node .
docker run --rm -e PORT=3000 -p 3000:3000 example-node
```

The non-root Node.js 26 runtime image excludes all development dependencies. Build.io can deploy it with the `dockerfile` stack; the server honors injected `PORT`. Keep one web instance, and configure `PUBLIC_ORIGIN` to the app's HTTPS URL.

`server.mjs` owns storage and routes, `public/` owns the UI, and `test/` owns API and browser checks.
