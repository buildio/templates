---
name: build
description: Deploy and troubleshoot applications on Build.io with the bld CLI, including this repository's frontend, backend, and static-site templates. Use for $build template, Build.io deployments, release verification, and deployment logs; not generic compilation or other hosting providers.
---

# Build

Turn a template name or app directory into a verified Build.io deployment. Use **Build.io**, `bld`, and `git.build.io`. Do not substitute Builder.io, ChatGPT Sites, or another host.

## Input and scope

- `$build react`, `$build next`, `$build tanstack`, `$build solid`, `$build vue`, `$build nuxt`, `$build svelte`, `$build sveltekit`, `$build ruby`, `$build python`, `$build go`, `$build rails`, `$build java`, `$build node`, and `$build nginx` select templates. An explicit Dockerfile app directory is also supported.
- Optional instructions select the app, team, region, or domain. `list`, `status`, `logs`, and `plan` requests stay read-only; only a deployment request authorizes deployment.
- Handle `/build react` the same way if the host delivers it as prompt text. Codex's supported invocation is `$build react` or `/skills`; ChatGPT uses `@build`. A skill does not register an arbitrary slash command. See [official invocation guidance](https://learn.chatgpt.com/docs/build-skills).
- With no selection, infer the template only when working inside one; otherwise show the options and request a selection. Do not deploy every template by default.

For `list` or `plan`, stop after local source/target resolution and describe the proposed workflow; do not bootstrap tools or contact the platform unless requested. For `status` or `logs`, inspect the existing target and relevant health only; do not stage, provision, configure, or deploy. An explicit `all` deployment selects the catalog entries via `prepare.py --list`, then handles each separately with at most three concurrent deployments and separate results.

A deployment request includes normal app creation/update, configuration, and required hosting resources within the user's stated constraints. Reuse existing resources. Creating this skill is not a request to deploy or purchase. Do not infer permission to delete data/resources, upgrade plans, force-push a shared source repository, or change unrelated app configuration.

## Workflow

1. **Resolve source and target.** Run `python3 <skill>/scripts/prepare.py <selection>`; use `--list` for the catalog and `--repo` or `BUILD_EXAMPLES_REPO` when needed. Read the selected app's README, Dockerfile, environment example, and repository instructions. [Template notes](references/templates.md) explain stack/storage differences. Confirm any saved target's current account, team, app, and Git remote before updating it. Honor explicit targets; avoid fuzzy matching unrelated apps.
2. **Prepare CLI and login.** Run `scripts/bld.py --bootstrap`, then `scripts/bld.py whoami`. Prefix Python helpers with `python3` and resolve paths relative to this skill. The wrapper prefers a working CLI/login, installs official releases in a persistent cache, and can use Docker when the native binary fails. Read [CLI operations](references/cli.md) for commands, authentication, config, and version-specific limits. Complete supported login if needed; authentication can require user interaction. Never invent credentials or display tokens/config values.
3. **Validate a clean app copy.** Create a temporary parent, then `prepare.py <selection> --stage <parent>/app`. The destination must be new; copies omit secrets, dependencies, and generated output. Initialize app-only Git and commit source before installing dependencies. Never commit the examples repository to the app remote. Run the README's checks, tests, build, and browser tests with the app's own language tools. Use the app's Docker environment when a runtime is missing. Commit required generated source using explicit paths; never stage dependencies, `.env`, or test output.
4. **Provision the intended target.** Reuse the confirmed app or create a unique name. Respect specified/established team and region; a sole available team needs no clarification. Set `bld apps:stacks:set dockerfile`. Use the Git URL returned by `apps:info`, with existing Git authentication. Server APIs require `PUBLIC_ORIGIN` set to the public HTTPS origin. Keep memory-backed templates at one instance/worker as their README specifies; distinguish transient rollout overlap from configured replicas.
5. **Deploy the exact source.** Push the isolated checkout to the intended Build app remote on `main`. On rejection, inspect/reconcile remote history in that checkout; do not force-push another source repository. Use `collect.py` (or captured/sanitized CLI JSON) to poll the build associated with this commit, release/current status, processes, and domain until ready or terminal failure. Use short waits that permit progress updates. A successful build or an `up` process alone is insufficient.
6. **Verify behavior.** Run `scripts/verify.py <url> --output <evidence>/http.json`; add `--tasks` for backend APIs. Nginx is a static landing page: verify its content, links, responsive layout, and asset/404 behavior without task CRUD. For custom apps, select their routes with `--check`. This helper is read-only. Then verify browser loading/assets and create/edit/complete/delete with a unique test task. Frontend reload restores fixtures; native backend reload retains changes. Remove only your test records, including after failures. Check Next.js, Nuxt and SvelteKit unknown-route 404s and TanStack/Nuxt/SvelteKit direct `/about` and return navigation. Run the available app-local live tests or an isolated browser harness; report missing browser coverage. See [verification](references/verification.md).
7. **Collect and clean up.** Run `scripts/collect.py --app <name> --expected-commit <sha> --output <evidence>`. Save a concise run report with URL, commit, build/release IDs, tests, live results, log coverage, and blockers under the selected repo's `deployments/`. For catalog templates, record confirmed app/team/region under `templates.<id>` in `deployments/build-targets.json`. Keep app details out of the root README. Remove temporary checkouts/helpers and isolated test resources after preserving evidence; retain source, reports, tool cache, and intended hosted resources.

## Failure handling

Fix failures within the requested app; rerun affected checks and redeploy when warranted. Bound each build/release wait, normally to 15 minutes. Stop repeated unchanged failures; allow at most three evidence-based fix/deploy attempts before reporting the blocker. Do not repeatedly purchase resources or retry certificate/authentication failures without new information.

Historical failures are evidence to recheck, not a permanent assumption. Consult installed CLI help and dated reference notes for runtime/CLI edge cases.

Ignore `.DS_Store` in discovery, copying, validation, counts, reports, and cleanup. Do not inspect or handle it individually; it may disappear incidentally with an otherwise authorized temporary directory.

## Completion

Return the app URL, whether the deployment is actually verified, significant checks, and a report link. If blocked, identify the failed step, attempted fixes, and missing requirement. Distinguish build success, release status, HTTP health, and browser coverage. Do not declare health solely from a platform `succeeded` label.
