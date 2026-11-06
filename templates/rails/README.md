# Ruby on Rails

[Live demo](https://ajc-rails-example-20261106-ab7196bb.onbld.com)

![Ruby on Rails task board](docs/screenshot.webp)

A standalone Rails 8.1 JSON task API and plain JavaScript UI, running on Ruby 3.4 and Puma. Copy this directory anywhere; it owns its dependencies, assets, tests, and Dockerfile. No Node.js, frontend build, or database is required.

Tasks are shared within one process and survive page reloads. Restarting or redeploying restores sample tasks. Keep **one instance and one Puma worker process**: additional workers or replicas have separate stores. This example has no authentication or durable storage.

## Run

With Ruby 3.4 and Bundler installed, from this directory:

```sh
bundle install
bundle exec puma -C config/puma.rb
```

Open http://localhost:5141. `Gemfile.lock` pins dependencies; use `BUNDLE_FROZEN=true` in CI. Native gem installation may require a compiler and libyaml development headers.

Puma uses one process with up to five threads. `HOST` defaults to `0.0.0.0`; `PORT` defaults to `5141`; `RAILS_ENV` defaults to `production` in Puma. Export overrides from `.env.example`; `.env` is not loaded automatically. Behind a proxy, set `PUBLIC_ORIGIN` to the exact public HTTPS origin. The API is cookie-free and does not use sessions; Rails generates an ephemeral secret at startup unless `SECRET_KEY_BASE` is supplied.

## API

| Method and path | Result |
| --- | --- |
| `GET /api/tasks` | `{ "tasks": [...] }` |
| `POST /api/tasks` | Create; `201`, `{ "task": ... }` |
| `PATCH /api/tasks/:id` | Update title, completion, tags, or checklist |
| `DELETE /api/tasks/:id` | Delete; `204` |
| `GET /healthz` | Liveness |
| `GET /readyz` | Readiness |

Read endpoints support `HEAD`. Writes require UTF-8 JSON objects of at most 64 KiB and a matching browser origin. Titles are trimmed and limited to 160 characters; tags and checklist items are validated. Unknown routes/assets return `404`. Server-side callers without an Origin header can use the API directly.

## Checks

```sh
bundle exec rake check test
bundle exec rake test:browser
```

Syntax and Minitest/Rack::Test checks need no browser or service. Browser checks use Ferrum with installed Chrome/Chromium; set `BROWSER_PATH` or `CHROME_BIN` if it is not discoverable. No ChromeDriver or Node.js is needed. Browser coverage includes loading/assets and create/edit/complete/delete with reload persistence.

Prefix the browser command with `BASE_URL=https://your-app.onbld.com` to test a deployed app. Tests then skip local startup and clean up only their own records.

## Docker and Build.io

Use this directory as the build context:

```sh
docker build -t example-rails .
docker run --rm -e PORT=3000 -p 3000:3000 example-rails
```

The image runs Puma as a non-root user and excludes compilers, browsers, and test gems. Build.io deploys it with the `dockerfile` stack and injected `PORT`; set `PUBLIC_ORIGIN` to the application's HTTPS origin and keep one web instance.

`app/controllers/` owns API and static routes, `app/models/task_store.rb` owns thread-safe in-memory storage, `config/` owns Rails and Puma setup, `public/` owns the UI, and `test/` owns native and browser checks. Rails API mode intentionally omits Active Record and database-backed services.
