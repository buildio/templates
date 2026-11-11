# Verification and reporting

## HTTP and platform state

Use `verify.py URL --output evidence/http.json` for the task-board templates and the Nginx static site. It sends HTML-compatible Accept headers, expects `/`, `/healthz`, and `/readyz` to pass, and a missing asset to return 404. Backend APIs additionally use `--tasks` to check the task listing's structure without saving task contents. For custom apps, override with repeated `--check /path=STATUS` options matching that app's contract. The helper is read-only and does not establish browser functionality.

Python's CA bundle can differ from the OS bundle. The HTTP helper can retry through system curl with TLS verification retained. Distinguish a local client trust-store problem from a verified provider certificate or application failure. Do not use insecure flags to produce a successful result.

Use `collect.py --app APP --expected-commit SHA --output evidence` to collect Build app/build/release/domain metadata, processes, and logs. It strips config-like fields, user data, service URLs, credentials in web URLs, and signed queries. CLI passthrough output is not inherently safe: capture sensitive `config` output in memory and never print it. If an app logs additional secret formats, redact those exact values before sharing evidence.

Correlate the pushed commit with its build. Check current release and domain state, then live behavior. An older current release may keep serving during rollout; wait for the selected source to be live before attributing screenshots/results to it. A platform `succeeded` state plus HTTP failure remains a failed verification. Do not treat overlapping old/new process entries as configured scaling without inspecting formation and waiting for turnover.

## Browser tests

Use the available browser tool or the app's installed test harness. If installation is needed, use a temporary/isolated environment, not a new runtime dependency in the app. Do not substitute generated mockups for screenshots of a rendered app.

For Ruby/Python/Go, their documented browser commands accept `BASE_URL` and use installed Chrome/Chromium via `BROWSER_PATH` where needed. The Node backend accepts `BASE_URL` in its Playwright config. Nginx uses its Python browser checks with `BASE_URL`; verify the landing page, assets, navigation and responsive layout without task CRUD. For the four JavaScript frontend templates, Playwright configs start a localhost server; make a temporary config that uses the deployed URL and disables `webServer` rather than editing the committed config. Keep dependency resolution working by using the staged app's installed Playwright.

Verify:

- Page and referenced assets load without page errors; missing assets remain 404.
- Create a unique task, edit it, mark it complete, and check the selected persistence behavior. Backend data survives reload; browser-memory data resets. Delete only your backend test task, including in failure cleanup.
- Next.js, Nuxt and SvelteKit keep unknown routes 404. TanStack, Nuxt and SvelteKit serve direct `/about` and their return links correctly.
- Desktop and mobile layouts have readable task controls and no horizontal overflow. Capture screenshots when useful for the report.

Do not claim browser success if only HTTP probes ran. If browser setup is unavailable, state the missing coverage and continue diagnosing any other failures independently.

## Evidence and cleanup

Use a fresh timestamped report directory under the selected repo's `deployments/`; avoid overwriting previous evidence. Keep a short report with app/URL, source commit, build/deployment IDs and current status, local and live checks, log locations/coverage, and blockers/fixes. Source URLs and credentials do not belong in the report.

Persist only confirmed target mappings in `deployments/build-targets.json`, for example:

```json
{"templates":{"react":{"app":"your-confirmed-app","team":"your-team","region":"us-east-1"}}}
```

A saved mapping selects a candidate, not permission to overwrite a different app. Verify it against the logged-in account before reuse; preserve unrelated registry entries. Update this registry after the intended target is confirmed, even if the run later records a failure; never replace it with an unconfirmed name.

After saving evidence, remove your temporary checkout, generated helpers, browser-test environment, and isolated local test containers/volumes. Keep the persistent CLI cache, source templates, app-local screenshots, reports, and hosted app resources. Do not globally prune Docker, stop unrelated processes, or remove another task's files. Ignore `.DS_Store` individually throughout.
