# Ruby + Sinatra

[Live demo](https://ajc-ruby-example-20261029-a82b865a.onbld.com)

![Ruby + Sinatra task board with Build styling](docs/screenshot.webp)

A standalone JSON task API and plain JavaScript UI using Ruby 3.4, Sinatra, and Puma. Copy this directory anywhere; it owns its dependencies, assets, tests, and Dockerfile. No Node.js, frontend build, or database is required.

Tasks are shared within one process and survive page reloads. Restarting or redeploying restores sample tasks. Keep one instance: additional workers or replicas have separate stores. This sample has no authentication or durable storage.

## Run

From this directory, with Ruby 3.4 and Bundler installed:

```sh
bundle install
bundle exec puma -C config/puma.rb
```

Open http://localhost:5140. `Gemfile.lock` pins dependencies; use `BUNDLE_FROZEN=true` for CI installs.

Puma runs one process with up to five threads. `HOST` defaults to `0.0.0.0`; `PORT` defaults to `5140`. Export overrides from `.env.example`; `.env` is not loaded automatically. Behind a proxy, set `PUBLIC_ORIGIN` to the exact public HTTPS origin.

## API

| Method and path | Result |
| --- | --- |
| `GET /api/tasks` | `{ "tasks": [...] }` |
| `POST /api/tasks` | Create; `201`, `{ "task": ... }` |
| `PATCH /api/tasks/:id` | Update title, completion, tags, or checklist |
| `DELETE /api/tasks/:id` | Delete; `204` |
| `GET /healthz` | Liveness |
| `GET /readyz` | Readiness |

Read endpoints support `HEAD`. Writes require UTF-8 JSON objects of at most 64 KiB and a matching browser origin. Titles are trimmed and limited to 160 characters. Unknown routes/assets return `404`.

## Checks

```sh
bundle exec rake check test
bundle exec rake test:browser
```

Syntax and Minitest/Rack::Test checks need no browser or service. Browser checks use Ferrum with installed Chrome/Chromium; set `BROWSER_PATH` or `CHROME_BIN` if it is not discoverable. No ChromeDriver or Node.js is needed.

Prefix the browser command with `BASE_URL=https://your-app.onbld.com` to test a deployed app. Tests then skip local startup and clean up only their own records.

## Docker

Use this directory as the build context:

```sh
docker build -t example-ruby .
docker run --rm -e PORT=3000 -p 3000:3000 example-ruby
```

The image runs Puma as a non-root user and excludes compilers, browsers, and test gems. Build.io can deploy it with the `dockerfile` stack; it honors injected `PORT`.

`app.rb` owns storage/routes, `config/` owns Puma setup, `public/` owns the UI, and `test/` owns native and browser checks.
