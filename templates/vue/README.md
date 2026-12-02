# Vue + Vite

[Live demo](https://ajc-vue-example-20261111-01578423.onbld.com)

![Vue task board with Build styling](docs/screenshot.webp)

Vue 3 single-file components and Composition API with Vite. Create, edit, complete, delete, filter, and reset tasks in browser memory; reloading restores sample data. This directory is a standalone app with its own dependencies, tests, and Dockerfile. No database is required.

## Run

Use Node.js 26 LTS, and npm from this directory:

```sh
npm ci
npm run dev
```

Type checking uses TypeScript 6.0.3 because vue-tsc 3.3.14 loads compiler APIs removed in TypeScript 7.

Open http://localhost:5104.

## Production

```sh
npm run build
npm start
```

Build output: `dist/`. The app-local `scripts/static-server.mjs` serves it on `0.0.0.0:5104`, with `/healthz` and `/readyz`. HTML navigation uses an `index.html` fallback; missing assets return 404. Set production `PORT` in the environment or copy `.env.example` to `.env`.

## Tests

```sh
npm run check
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Browser tests require a build and Chromium, start the production server, and check loading, health endpoints, missing assets, task creation/editing/completion/deletion, filters, reset after reload, and mobile overflow. To verify an existing deployment, use `BASE_URL=https://your-app.onbld.com npm run test:e2e`.

## Docker

Use this directory as the build context:

```sh
docker build -t example-vue .
docker run --rm -e PORT=3000 -p 3000:3000 example-vue
```

Open http://localhost:3000. The runtime image contains the static output and Node server.

UI: `src/components/`. Validation/fixtures: `src/lib/`. Styles: `src/theme.css` and `src/lib/task-board.css`.
