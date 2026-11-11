# SvelteKit

[Live demo](https://ajc-sveltekit-example-20261111-dab05952.onbld.com)

![SvelteKit task board with Build styling](docs/screenshot.webp)

SvelteKit 3 with Svelte 5 runes and static generation. Create, edit, complete, delete, filter, and reset tasks in browser memory; reloading or leaving the board restores sample data. This directory is a standalone app with its own dependencies, tests, and Dockerfile. No database or task API is required.

## Run

Use Node.js 24.12 or newer within Node 24, and npm from this directory:

```sh
npm ci
npm run dev
```

Open http://localhost:5107.

## Production

```sh
npm run build
npm start
```

SvelteKit's static adapter pre-renders `/` and `/about/` into `build/`. Svelte hydrates the rendered task board in the browser. Task controls stay disabled until hydration finishes, so an early interaction cannot submit the form as a native page navigation. The app-local `scripts/static-server.mjs` serves these files on `0.0.0.0:5107`, with `/healthz` and `/readyz`. Both `/about` and `/about/` can be opened directly. Unknown routes and missing assets return 404; no navigation fallback is enabled. Set production `PORT` in the environment or copy `.env.example` to `.env`.

This template follows the [SvelteKit static generation guide](https://svelte.dev/docs/kit/adapter-static). Adding server routes or request-time rendering requires changing the adapter, Docker runtime and start command. SvelteKit 3 config lives in `vite.config.ts`; `#lib` imports are defined in `package.json`. TypeScript 6 is pinned to match SvelteKit and svelte-check's supported peer versions.

## Tests

```sh
npm run check
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Browser tests require a build and Chromium, start the production server, and check task CRUD, filters, reset/reload behavior, assets, direct navigation, hydration errors, and mobile overflow. Run against a deployment with `BASE_URL=https://your-app.onbld.com npm run test:e2e`; this disables the local server.

## Docker

Use this directory as the build context:

```sh
docker build -t example-sveltekit .
docker run --rm -e PORT=3000 -p 3000:3000 example-sveltekit
```

Open http://localhost:3000. The non-root runtime image contains only static output, package metadata and the Node server; it has no installed npm dependencies.

UI: `src/lib/TaskBoard.svelte`. Routes: `src/routes/`. Validation/fixtures: `src/lib/`. Styles: `src/lib/theme.css` and `src/lib/task-board.css`.
