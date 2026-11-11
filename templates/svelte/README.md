# Svelte + Vite

[Live demo](https://ajc-svelte-example-20261111-1d48fc81.onbld.com)

![Svelte task board with Build styling](docs/screenshot.webp)

Svelte 5 components and reactive runes with Vite. Create, edit, complete, delete, filter, and reset tasks in browser memory; reloading restores sample data. This directory is a standalone app with its own dependencies, tests, and Dockerfile. No database is required.

## Run

Use Node.js 24.12 or newer within the Node 24 release line, and npm from this directory:

```sh
npm ci
npm run dev
```

Open http://localhost:5106.

## Production

```sh
npm run build
npm start
```

Build output: `dist/`. The app-local `scripts/static-server.mjs` serves it on `0.0.0.0:5106`, with `/healthz` and `/readyz`. HTML navigation uses an `index.html` fallback; missing assets return 404. Set production `PORT` in the environment or copy `.env.example` to `.env`.

## Tests

```sh
npm run check
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Browser tests require a build and Chromium, start the production server, and check loading, health endpoints, missing assets, task creation/editing/completion/deletion, filters, reset after reload, cancellation of open edits on reset, and mobile overflow. To verify an existing deployment, use `BASE_URL=https://your-app.onbld.com npm run test:e2e`.

## Docker

Use this directory as the build context:

```sh
docker build -t example-svelte .
docker run --rm -e PORT=3000 -p 3000:3000 example-svelte
```

Open http://localhost:3000. The runtime image contains the static output and Node server and runs as a non-root user.

UI: `src/TaskBoard.svelte`. Validation/fixtures: `src/lib/`. Styles: `src/theme.css` and `src/lib/task-board.css`. State uses Svelte's [$state](https://svelte.dev/docs/svelte/$state) and derived values. TypeScript 5.9 is pinned within the supported svelte-check peer range.
