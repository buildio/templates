# Go task API

[Live demo](https://ajc-go-example-20261029-17e602ef.onbld.com)

![Go task board with Build styling](docs/screenshot.webp)

A standalone JSON task API and plain JavaScript UI using Go 1.27 and standard-library `net/http`. Assets are embedded in the compiled executable. Copy this directory anywhere; no frontend build, database, or third-party runtime module is required.

Tasks are shared within one process and survive page reloads. Restarting or redeploying restores sample tasks. Keep one instance: replicas have separate stores. This sample has no authentication or durable storage.

## Run and build

From this directory, with Go 1.27.4 or newer installed:

```sh
go run .
```

Open http://localhost:5160. To build a standalone executable:

```sh
go build -trimpath -o server .
./server
```

`HOST` defaults to `0.0.0.0`; `PORT` defaults to `5160`. Export overrides from `.env.example`; `.env` is not loaded automatically. Behind a proxy, set `PUBLIC_ORIGIN` to the exact public HTTPS origin.

## API

| Method and path | Result |
| --- | --- |
| `GET /api/tasks` | `{ "tasks": [...] }` |
| `POST /api/tasks` | Create; `201`, `{ "task": ... }` |
| `PATCH /api/tasks/:id` | Update title, completion, tags, or checklist |
| `DELETE /api/tasks/:id` | Delete; `204` |
| `GET /healthz` | Liveness |
| `GET /readyz` | Readiness |

Read endpoints support `HEAD`. Writes require UTF-8 JSON objects of at most 64 KiB and a matching browser origin. Titles are trimmed and limited to 160 Unicode code points. Unknown routes/assets return `404`. The server has HTTP timeouts and graceful shutdown.

## Checks

```sh
test -z "$(gofmt -l .)"
go vet ./...
go test -race -v ./...
go build -trimpath -o server .
```

Native tests need no browser or service. Race detection requires a supported platform and a C compiler.

Browser tests use chromedp in a separate module, keeping the runtime dependency-free. Install Chrome/Chromium, then run:

```sh
cd tests/browser
go mod download
go mod verify
BROWSER_PATH=/usr/bin/chromium go test -v -count=1 ./...
```

Adjust `BROWSER_PATH`, or omit it for browser discovery. Prefix the browser command with `BASE_URL=https://your-app.onbld.com` to test a deployed app. Tests then skip local startup and clean up only their own records.

## Docker

Use this directory as the build context:

```sh
docker build -t example-go .
docker run --rm -e PORT=3000 -p 3000:3000 example-go
```

The Go build stage produces a `CGO_ENABLED=0` binary. The non-root runtime image excludes the compiler, source, and tests. Build.io can deploy it with the `dockerfile` stack; it honors injected `PORT`.

`app.go` owns storage/routes/assets, `main.go` owns startup/shutdown, and `app_test.go` plus `tests/browser/` own the checks.
