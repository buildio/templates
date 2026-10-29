# React + Vite

[Live demo](https://ajc-react-example-20261029-14fabc44.onbld.com)

![React + Vite task board with Build styling](docs/screenshot.webp)

React components and hooks with Vite. Create, edit, complete, delete, filter, and reset tasks in browser memory; reloading restores sample data. This directory is a standalone app with its own dependencies, tests, and Dockerfile. No database is required.

## Run

Use Node.js 24 and npm from this directory:

```sh
npm ci
npm run dev
```

Open http://localhost:5100.

## Production

```sh
npm run build
npm start
```

Build output: `dist/`. The app-local `scripts/static-server.mjs` serves it on `0.0.0.0:5100`, with `/healthz` and `/readyz`. HTML navigation uses an `index.html` fallback; missing assets return 404. Set production `PORT` in the environment or copy `.env.example` to `.env`.

## Tests

```sh
npm run check
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Browser tests require a build and Chromium, start the production server, and check loading, missing assets, task editing/completion, and reset after reload.

## Docker

Use this directory as the build context:

```sh
docker build -t example-react .
docker run --rm -e PORT=3000 -p 3000:3000 example-react
```

Open http://localhost:3000. The runtime image contains the static output and Node server.

UI: `src/components/task-board.tsx`. Validation/fixtures: `src/lib/`. Styles: `src/styles/theme.css`.
