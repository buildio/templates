# Nuxt

[Live demo](https://ajc-nuxt-example-20261111-7a072db6.onbld.com)

![Nuxt task board with Build styling](docs/screenshot.webp)

Nuxt 4 with Vue 3 and static generation. Create, edit, complete, delete, filter, and reset tasks in browser memory; reloading or leaving the board restores sample data. This directory is a standalone app with its own dependencies, tests, and Dockerfile. No database or task API is required.

## Run

Use Node.js 26 LTS, and npm from this directory:

```sh
npm ci
npm run dev
```

Type checking uses TypeScript 6.0.3 because vue-tsc 3.3.14 loads compiler APIs removed in TypeScript 7.

Open http://localhost:5105.

### Build dependency overrides

The lockfile pins the tar 8 compatibility change for `@mapbox/node-pre-gyp` to a specific commit for `@vercel/nft`. A direct tar 8 override breaks the native-binary install and packaging APIs in the published parent. Remove this override once the tracer resolves a published parent that supports tar 8. [Upstream change](https://github.com/mapbox/node-pre-gyp/pull/1032)

The `archiver` override selects `readdir-glob` 4 so archive globbing uses the patched minimatch 11. Remove it once Archiver declares a compatible version. After either change, regenerate the lockfile and run `npm audit` and the template tests.

## Production

```sh
npm run build
npm start
```

`nuxt generate` pre-renders `/` and `/about` into `.output/public/`. Vue hydrates the rendered task board in the browser. Task controls remain disabled until hydration attaches their event listeners, so early input cannot trigger a native form submission or lose edits. The app-local `scripts/static-server.mjs` serves these files on `0.0.0.0:5105`, with `/healthz` and `/readyz`. Unknown routes and missing assets return 404; no navigation fallback is enabled. Set production `PORT` in the environment or copy `.env.example` to `.env`.

This template uses static generation, as described in the [Nuxt deployment guide](https://nuxt.com/docs/4.x/getting-started/deployment#static-hosting). Adding server routes or request-time rendering requires switching the Docker runtime and start command to Nuxt's Node server output.

## Tests

```sh
npm run check
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Browser tests require a build and Chromium, start the production server, and check task CRUD, filters, reset/reload behavior, assets, navigation, hydration errors, and mobile overflow. Run against a deployment with `BASE_URL=https://your-app.onbld.com npm run test:e2e`; this disables the local server.

## Docker

Use this directory as the build context:

```sh
docker build -t example-nuxt .
docker run --rm -e PORT=3000 -p 3000:3000 example-nuxt
```

Open http://localhost:3000. The runtime image contains only the static output, package metadata and Node server.

UI: `app/components/TaskBoard.vue`. Routes: `app/pages/`. Validation/fixtures: `app/lib/`. Styles: `app/assets/`.
