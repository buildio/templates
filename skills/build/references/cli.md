# Build CLI operations

Use **Build.io**, its `bld` CLI, and its Git remote. Do not substitute Builder.io, OpenAI Sites, Vercel, or another host.

## CLI setup and authentication

Use the bundled helper instead of depending on deleted temporary binaries:

```sh
python3 <skill>/scripts/bld.py --bootstrap
python3 <skill>/scripts/bld.py whoami
python3 <skill>/scripts/bld.py apps:info -a APP -j
```

`--bootstrap` only installs/checks the CLI. It prefers working `BLD_BIN`, then PATH `bld`, then a cached official release. Downloads use verified HTTPS and check GitHub's SHA-256 asset digest when provided. Native startup failures can fall back to the matching Linux binary in Docker (`alpine:3.22`). The cache is a reusable tool installation, not a deployment workspace.

- `BLD_BIN`: explicit executable path; a broken override fails instead of silently changing tools.
- `BUILD_CLI_VERSION`: optional release tag, such as `v1.1.147`; otherwise the first bootstrap selects the current official release and reuses its cache.
- `BUILD_SKILL_CACHE`: optional cache root; default is `${XDG_CACHE_HOME:-~/.cache}/build-skill`, with a `cli/` subdirectory.
- `--command-json`: print base argv for Python orchestration. Import `cli_command(cwd: Path | None = None)` when calling it from another helper. Pass argv lists to `subprocess`, never join them into shell code.

Docker receives stdin (`-i`), a writable mount of the selected working directory at `/workspace`, and the existing `.netrc` (or `_netrc`) mounted read-only. Place `--file` inputs under that working directory and use relative paths. The helper never reads or copies login contents. The fallback needs a running Docker daemon.

Authentication is a prerequisite, not something to bypass: if `whoami` fails, help the user complete native `bld login` and retry. Docker fallback login/logout/OIDC operations fail with an explanation because their account state would not persist safely with read-only credentials. Never print tokens or put them in arguments. Official [CLI installation/login guidance](https://docs.build.io/guides/cli/) covers platform installation and browser authorization; [official releases](https://github.com/buildio/cli/releases) provide the downloadable binaries.

## Create or reuse the intended application

Check current installed help before using flags, especially on a newer CLI. Examples below were verified against `1.1.147` on October 29, 2026:

```sh
bld whoami
bld teams:list -j
bld apps:info -a APP -j
bld apps:create APP -t TEAM -r REGION -j -n
bld apps:stacks:set dockerfile -a APP -n
```

Use `apps:info.git_url` as the deployment remote; do not guess a remote from the public hostname. This CLI version has no `git:remote` command. From an isolated single-app Git checkout, set its `build` remote to that returned URL and push `main`. Only commit the selected app, its lockfiles, Dockerfile, and generated framework files that the app actually needs. Follow the existing repository instructions for source publication; do not force-push the user's source repository.

Preserve existing app/team/region/formation choices when redeploying. For a new target, discover account/team information and use the user's existing preferences; resolve actual ambiguity before creating resources. Do not create another app merely because deployment polling is slow. Build's [Git and Docker deployment guide](https://docs.build.io/guides/deploying-applications/) describes the hosting path; the local Dockerfile remains the runtime specification.

## Configuration without secret exposure

Set ordinary values such as `PUBLIC_ORIGIN` after obtaining the actual HTTPS `web_url`. Read app secrets through captured CLI JSON in memory. When setting sensitive config, send shell-formatted `KEY=value` lines through **stdin**, using `shlex.quote(value)` for the CLI's parser and `subprocess.run(..., input=...)`; do not interpolate values into a shell command, print them, or save them in the report. `config:set` reads stdin when no assignment arguments are given. Its JSON output can contain values too: capture and discard or sanitize it.

`config:list -j`, `config:get`, and build `source_blob.url` are sensitive output. Retain only required nonsecret metadata; strip credentials, config values, and signed URL query strings before storing logs or evidence. The helper is a CLI passthrough and does not sanitize arbitrary CLI stdout for callers.

## Verify the expected build and release

```sh
bld builds:list -a APP -j
bld deployments:list -a APP -j
bld domains -a APP -j
bld ps -a APP
bld logs --source build --count 100 -a APP
bld logs --source app --process web --count 50 -a APP
bld logs --source app --count 50 -a APP
```

Match the build's source version to the commit just pushed; a previous succeeded build is not sufficient. Wait for the new release to be succeeded/current and its platform domain to be ready, then run independent live HTTP/browser checks. During turnover, old and new instances may both appear. Bound polling to a normal build/rollout window, investigate evidence when progress stalls, and stop with the precise blocker after fixes are exhausted. A `succeeded` release or an `up` process alone is not application health.

## Troubleshooting from this repository

- macOS `1.1.147` binaries failed on missing MacPorts libraries. The Linux arm64 binary worked under Alpine Docker; prefer that fallback over altering the user's system library paths.
- With `1.1.147`, explicit `bld run ... -- COMMAND` prepends `/cnb/lifecycle/launcher`, which these Dockerfile images do not contain, producing exit `127`. A default-shell attempt timed out. This is a version/stack compatibility observation; inspect [current CLI source](https://github.com/buildio/cli/blob/main/src/commands/run.cr) or installed behavior before relying on it as a permanent rule. `ps:exec` also returned WebSocket HTTP `500` despite reporting readiness. Do not modify the application image merely to mask a broken diagnostic command.
- Some runtime log filters returned no lines, and broad app filters returned build records. Preserve that coverage limit; use process timestamps and live checks independently instead of claiming complete runtime logs.
