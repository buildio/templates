<p align="center">
  <img src="assets/readme-banner.svg" width="1200" alt="Build examples: fifteen independent templates across frontend apps, backend APIs, and static sites.">
</p>

# Build examples

Standalone application templates for Build.io. Each folder under `templates/` contains a complete app with its own README, dependencies, tests, and Dockerfile.

## Get started

1. Choose a template below and open its README.
2. Work in that template's directory, or copy the directory into a new repository.
3. Follow its README to install, run, test, and deploy it.

There is no root package installation or shared runtime. Requirements, configuration, and commands belong to each template's README.

Automated deployment is maintained in the [Build skills repository](https://github.com/buildio/skills) as `build-deploy`. Install it from `buildio/skills`:

```sh
npx skills add buildio/skills --skill build-deploy --agent codex claude-code
```

Invoke `$build-deploy <template>` in Codex or `/build-deploy <template>` in Claude Code.

## Templates

### Frontend: JavaScript / TypeScript

| Directory and guide | Stack |
| --- | --- |
| [react](templates/react/README.md) | React + Vite |
| [nextjs](templates/nextjs/README.md) | Next.js |
| [tanstack](templates/tanstack/README.md) | TanStack Start |
| [solidjs](templates/solidjs/README.md) | SolidJS + Vite |
| [vue](templates/vue/README.md) | Vue + Vite |
| [nuxt](templates/nuxt/README.md) | Nuxt |
| [svelte](templates/svelte/README.md) | Svelte + Vite |
| [sveltekit](templates/sveltekit/README.md) | SvelteKit |

### Static site

| Directory and guide | Stack |
| --- | --- |
| [nginx](templates/nginx/README.md) | Static HTML + CSS served by Nginx |

### Backend APIs

| Directory and guide | Stack |
| --- | --- |
| [ruby](templates/ruby/README.md) | Ruby + Sinatra + Puma |
| [python](templates/python/README.md) | Python + Flask + Gunicorn |
| [go](templates/go/README.md) | Go standard library HTTP server |
| [rails](templates/rails/README.md) | Ruby on Rails + Puma |
| [java](templates/java/README.md) | Java + Spring Boot |
| [node](templates/node/README.md) | Node.js standard library HTTP server |

## Repository navigation

- [`templates/`](templates/): independent apps; start with the README inside each directory.
- [`examples.json`](examples.json): machine-readable template catalog.
- [`.github/workflows/verify.yml`](.github/workflows/verify.yml): repository verification workflow.
- [`assets/`](assets/): README artwork.
