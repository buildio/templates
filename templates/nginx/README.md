# Nginx static site

[Live demo](https://ajc-nginx-example-20261106-530d3801.onbld.com)

![Nginx landing page with Build styling](docs/screenshot.webp)

A standalone landing page using HTML, CSS, and Nginx 1.30.6. Copy this directory anywhere; it owns its content, configuration, Dockerfile, and tests. The page works without JavaScript, a frontend build, application server, or database.

## Run

From this directory, with Docker installed:

```sh
docker build -t example-nginx .
docker run --rm -p 5190:5190 example-nginx
```

Open http://localhost:5190. Edit `public/index.html` for content and links, and `public/style.css` for appearance. Rebuild the image to publish changes. Only `public/` is served.

`HOST` defaults to `0.0.0.0` and accepts an IPv4 address or hostname; `PORT` defaults to `5190` and accepts an integer from 1024 to 65535. `.env.example` documents these values; `.env` is not loaded automatically. The runtime validates them, renders `config/nginx.conf.template` into `/tmp/nginx.conf`, checks the Nginx configuration, and starts Nginx in the foreground.

To use another port:

```sh
docker run --rm -e PORT=8080 -p 8080:8080 example-nginx
```

Build.io can deploy the directory with the `dockerfile` stack. Nginx honors Build's injected `PORT`. The runtime runs as the non-root `nginx` user; configuration, PID and temporary files use `/tmp`. Logs go to stdout/stderr. No writable application data is stored.

## Routes

| Method and path | Result |
| --- | --- |
| `GET /` | Landing page |
| `GET /style.css` | App-local styles and embedded fonts |
| `GET /healthz` | JSON liveness: `status: ok` |
| `GET /readyz` | JSON readiness: `status: ready` |

These routes support `HEAD` without response bodies. Unknown paths, missing assets, private dotfiles, and `/api/tasks` return `404`; there is no SPA fallback. Other methods return `405`. The server applies a Content Security Policy and disables directory listing.

## Checks

With the image built, HTTP/configuration tests need only Python 3.12+ and Docker:

```sh
python3 -m unittest discover -s tests -p test_http.py -v
```

The tests start and remove an isolated production container, verify injected port 8080, check real HTTP routing and headers, confirm the process is non-root, and reject invalid startup configuration. Set `IMAGE=your-image` to select another locally built image.

For browser checks, create an isolated Python environment:

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install --no-deps -r requirements-browser.txt
python -m pip check
python -m playwright install chromium
python -m unittest discover -s tests -p test_browser.py -v
```

On Linux, use `python -m playwright install --with-deps chromium` for browser system dependencies. `BROWSER_PATH` selects an existing Chromium executable. Browser tests check desktop/mobile layout, links, native expandable questions, keyboard navigation, missing assets, and operation with JavaScript disabled.

Both commands accept `BASE_URL=https://your-site.onbld.com` to test a deployed site without starting Docker. HTTP image-startup checks are skipped in that mode. Optional `SCREENSHOT_PATH=/tmp/site.png` saves a desktop browser screenshot.

The runtime image uses the [official Nginx Docker image](https://hub.docker.com/_/nginx), pinned to the [1.30.6 stable release](https://nginx.org/en/download.html). Browser-test dependencies are development tools and are excluded from the runtime image.
