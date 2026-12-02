# Python + Flask

[Live demo](https://ajc-python-example-20261029-37bc76fd.onbld.com)

![Python + Flask task board with Build styling](docs/screenshot.webp)

A standalone JSON task API and plain JavaScript UI using Python 3.15, Flask, and Gunicorn. Copy this directory anywhere; it owns its dependencies, assets, tests, and Dockerfile. No frontend build or database is required.

Tasks are shared within one worker and survive page reloads. Restarting or redeploying restores sample tasks. Keep one instance: additional workers or replicas have separate stores. This sample has no authentication or durable storage.

## Run

From this directory, with Python 3.15 installed:

```sh
python3.15 -m venv .venv
. .venv/bin/activate
python -m pip install --no-deps -r requirements.txt
python -m pip check
gunicorn --config gunicorn.conf.py app:app
```

Open http://localhost:5150. Gunicorn runs on Linux/macOS; use Docker or WSL on Windows. Requirements pin the complete runtime tree; development requirements also pin the browser-test dependencies.

Gunicorn runs one `gthread` worker with five threads. `HOST` defaults to `0.0.0.0`; `PORT` defaults to `5150`. Export overrides from `.env.example`; `.env` is not loaded automatically. Behind a proxy, set `PUBLIC_ORIGIN` to the exact public HTTPS origin.

## API

| Method and path | Result |
| --- | --- |
| `GET /api/tasks` | `{ "tasks": [...] }` |
| `POST /api/tasks` | Create; `201`, `{ "task": ... }` |
| `PATCH /api/tasks/:id` | Update title, completion, tags, or checklist |
| `DELETE /api/tasks/:id` | Delete; `204` |
| `GET /healthz` | Liveness |
| `GET /readyz` | Readiness |

Read endpoints support `HEAD`. Writes require valid UTF-8 JSON objects of at most 64 KiB and a matching browser origin. Titles are trimmed and limited to 160 characters. Unknown routes/assets return `404`.

## Checks

With the virtual environment activated:

```sh
python -m pip install --no-deps -r requirements-dev.txt
python -m pip check
python scripts/check.py
python -m unittest discover -s tests -p 'test_app.py'
python -m playwright install chromium
python -m unittest discover -s tests -p 'test_browser.py'
```

Syntax and native `unittest` checks need no browser or service. Browser checks use Playwright's Python API; no separate Node.js installation is needed. Set `BROWSER_PATH` to installed Chromium instead of downloading it. On Linux, `python -m playwright install --with-deps chromium` also installs system dependencies.

Prefix the browser-test command with `BASE_URL=https://your-app.onbld.com` to test a deployed app. Tests then skip local startup and clean up only their own records.

## Docker

Use this directory as the build context:

```sh
docker build -t example-python .
docker run --rm -e PORT=3000 -p 3000:3000 example-python
```

The non-root runtime image excludes browser and test dependencies. Build.io can deploy it with the `dockerfile` stack; Gunicorn honors injected `PORT`.

`app.py` owns storage/routes, `gunicorn.conf.py` owns the server setup, `public/` owns the UI, and `tests/` owns native and browser checks.
