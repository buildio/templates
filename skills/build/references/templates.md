# Template routing

Resolve IDs from the repository's current `examples.json`, not a frozen copy of the apps. `prepare.py` locates the repo from `--repo`, `BUILD_EXAMPLES_REPO`, the current directory's ancestors, or the installed skill's resolved source path. It accepts the aliases below and explicit Dockerfile app directories. Outside a catalog repo, locate that repo or ask for its path; do not silently deploy an arbitrary current directory.

## JavaScript / TypeScript frontends

| ID | Aliases | Design / production behavior | Storage |
| --- | --- | --- | --- |
| `react` | `reactjs` | React + Vite; `dist/`, HTML navigation fallback | Browser memory |
| `nextjs` | `next`, `next.js` | App Router static export; `out/`, unknown routes stay 404 | Browser memory |
| `tanstack` | `tanstack-start` | TanStack Start SPA; `.output/public/`, HTML navigation fallback, `/about` route | Browser memory |
| `solidjs` | `solid`, `solid.js` | Solid 1.x + Vite; `dist/`, signals/memos | Browser memory |

All four restore fixtures on reload. Use the selected README's Node/npm version and app-local lockfile. The usual sequence is `npm ci`, `npm run check`, `npm test`, `npm run build`, then the supplied Playwright tests. Production uses an app-local static Node server, including Next.js; do not switch these templates to SSR/buildpack assumptions.

TanStack's static fallback requires an HTML navigation request: `Accept: */*` alone can return 404. Send `Accept: text/html` for page probes. Missing JS/CSS must remain 404.

## Non-JavaScript backends

| ID | Aliases | Runtime / native tools | Storage |
| --- | --- | --- | --- |
| `ruby` | `sinatra` | Ruby, Sinatra/Puma, Bundler/Rake; Ferrum browser tests | One process's memory |
| `python` | `flask` | Python, Flask/Gunicorn, pinned pip requirements; unittest/Playwright Python | One worker's memory |
| `go` | `golang` | Go standard-library HTTP server; native vet/test/race/build; separate chromedp browser module | One process's memory |

These use plain JavaScript UIs without a frontend build. Do not add Node.js/npm requirements to their native workflows. Reload retains changes; process restart/redeployment restores fixtures; replicas have independent lists. Keep one instance/worker. Follow README environment export instructions: `.env` is not auto-loaded. Set the deployed `PUBLIC_ORIGIN` to its exact HTTPS origin.

Ruby uses the locked bundle. Python uses its virtual environment and fully pinned requirements, with `--no-deps` plus `pip check`; Gunicorn needs Linux/macOS or Docker/WSL. Go embeds the allowed UI assets into its binary and has no third-party runtime modules. Its race detector requires a supported platform/C compiler; browser dependencies belong to `tests/browser`, not the runtime module. Their native browser tests accept `BASE_URL` and can target the deployed app while cleaning only their own task records.

## Source, screenshots, and customization

Each app's README is authoritative for its current version, port, exact commands, API behavior, and configuration. Each template must remain standalone after copying; no root launcher or another template is required. Preserve its app-local `docs/screenshot.webp` and lockfiles. Required generated framework source may change during builds; inspect it before committing explicit files.

Only if the user requests UI changes, locate any supplied Build brand guide or design notes in the current repo. Earlier copies used `Build-io-Brand-Guide.html` and `docs/BRANDING.md`; these files may have moved or been removed. Otherwise preserve the template's existing design: intact Build cube, Cinetype fonts, paper/black-border System 7 components, and framework accent. Do not redesign the app merely because deployment was requested.
