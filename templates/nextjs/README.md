# Next.js task board

[Live demo](https://ajc-nextjs-example-20261029-9d850ee5.onbld.com)

![Next.js task board with Build styling](docs/screenshot.webp)

Next.js App Router with a client-side task board. Create, edit, complete, delete, filter, and reset tasks in browser memory; reloading restores sample data. This directory is a standalone app with its own dependencies, tests, and Dockerfile. No database is required.

## Run

Use Node.js 26 and npm from this directory:

```sh
npm ci
npm run dev
```

Open http://localhost:5101.

## Production

```sh
npm run build
npm start
```

Build output: `out/`. The app-local `scripts/static-server.mjs` serves it on `0.0.0.0:5101`, with `/healthz` and `/readyz`. This is a static export served by Node. Missing routes and assets return 404. Set production `PORT` in the environment or copy `.env.example` to `.env`.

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
docker build -t example-nextjs .
docker run --rm -e PORT=3000 -p 3000:3000 example-nextjs
```

Open http://localhost:3000. The runtime image contains the static output and Node server.

UI: `src/components/task-board.tsx`. Validation/fixtures: `src/lib/`. Styles: `src/styles/theme.css`.
