# Java + Spring Boot

[Live demo](https://ajc-java-example-20261106-9652f4cb.onbld.com)

![Java + Spring Boot task board with Build styling](docs/screenshot.webp)

A standalone JSON task API and plain JavaScript UI using Java 21, Spring Boot 3.5.16, and embedded Tomcat. Copy this directory anywhere; it owns its dependencies, assets, tests, and Dockerfile. No frontend build or database is required. Spring Boot's pinned parent manages the dependency and plugin versions.

Tasks share one thread-safe JVM store and survive page reloads. Restarting or redeploying restores sample tasks. Keep one instance: additional replicas have separate stores. This sample has no authentication or durable storage.

## Run

From this directory, with Java 21 and Maven 3.9.11 installed:

```sh
mvn -B -ntp verify
java -jar target/app.jar
```

Open http://localhost:5170. `HOST` defaults to `0.0.0.0`; `PORT` defaults to `5170`. Export overrides from `.env.example`; `.env` is not loaded automatically. Behind a proxy, set `PUBLIC_ORIGIN` to the exact public HTTPS origin.

## API

| Method and path | Result |
| --- | --- |
| `GET /api/tasks` | `{ "tasks": [...] }` |
| `POST /api/tasks` | Create; `201`, `{ "task": ... }` |
| `PATCH /api/tasks/:id` | Update title, completion, tags, or checklist |
| `DELETE /api/tasks/:id` | Delete; `204` |
| `GET /healthz` | Liveness |
| `GET /readyz` | Readiness |

Read endpoints support `HEAD`. Writes require valid UTF-8 JSON objects of at most 64 KiB and a matching browser origin. Titles are trimmed and limited to 160 Unicode code points. Unknown routes/assets return `404`.

## Checks

```sh
mvn -B -ntp verify
python3 -m venv .venv
. .venv/bin/activate
python -m pip install --no-deps -r requirements-browser.txt
python -m pip check
python -m playwright install chromium
python -m unittest discover -s tests -p 'test_browser.py'
```

The Maven check compiles, tests the API with Spring's MockMvc, and packages the executable JAR. Browser checks use Playwright's Python API and start that JAR. Set `BROWSER_PATH` to installed Chromium instead of downloading it. On Linux, `python -m playwright install --with-deps chromium` installs system dependencies.

Prefix the browser-test command with `BASE_URL=https://your-app.onbld.com` to test a deployed app. Tests then skip local startup and clean up only their own records.

## Docker

Use this directory as the build context:

```sh
docker build -t example-java .
docker run --rm -e PORT=3000 -p 3000:3000 example-java
```

The multistage image runs API tests before packaging and uses a non-root Java 21 JRE runtime. Build.io can deploy it with the `dockerfile` stack; Spring honors injected `PORT`. Memory is limited to 70% of the available container memory using `JAVA_TOOL_OPTIONS`.

`src/main/java/` owns storage/routes, `src/main/resources/static/` owns the UI, `src/test/` owns native tests, and `tests/` owns browser checks.
