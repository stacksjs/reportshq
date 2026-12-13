# ReportsHQ

**Reports that run inside your own application, against your own database.**

Install a package, describe which models and columns are queryable, and get reports rendered directly from your own rows. Nothing leaves your servers, and the licence check stays completely offline.

## Packages in this repository

- **`@reportshq/stacks`** ([`packages/stacks/`](./packages/stacks/README.md)) - In-process reporting library for Stacks and TypeScript apps: semantic allowlist `Registry`, multi-dialect SQL `Compiler` (SQLite, MySQL, Postgres), bounded `Runner`, deterministic 12-column grid `pack()`, custom-element rendering, CSV export, HTTP route descriptions, and offline `License`.
- **`reportshq/laravel`** ([`packages/laravel/`](./packages/laravel/README.md)) - In-process reporting library for Laravel (query compiler, Eloquent discovery, Filament plugin, standalone pages, JSON API, share links, scheduled email delivery, CSV and XLSX exports) plus an optional, off-by-default event forwarder.
- **`reportshq.org`** (root Stacks application) - Marketing site, documentation, authentication, account management, and a read-only internal report viewer dogfooding `@reportshq/stacks` against its own database.
- **Chart web components** (`resources/components/charts/`) - 8 compiled stx custom elements (`stacks-big-number`, `stacks-line-chart`, `stacks-bar-chart`, `stacks-donut-chart`, `stacks-table-chart`, `stacks-funnel-chart`, `stacks-heatmap-chart`, `stacks-text-block`) built once via `bun run build:charts` and shared across the site and both packages.

## Local development

Prerequisites: [Pantry](https://pantry.dev) (provisions Bun `1.4.4`, Git, and SQLite from `deps.yml`).

```bash
bun install
./buddy key:generate
bun run build:artifacts
./buddy migrate --force
./buddy dev
```

## Verification

```bash
./buddy lint
bun run build:artifacts
./buddy test
bun test ./packages/stacks/tests
bun run docs:validate
bun scripts/verify-tokens.ts
```

For the Laravel package (requires PHP 8.2+):

```bash
for suite in run compiler layout license semantic filament; do
  php packages/laravel/tests/$suite.php
done
```

## Documentation

- [Quickstart](./docs/quickstart.md)
- [Stacks package guide](./docs/stacks.md)
- [Laravel package guide](./docs/laravel.md)
- [Query API](./docs/api.md)
- [Self-hosting](./docs/self-hosting.md)
- [Deploying reportshq.org](./docs/deploy.md)

## License

MIT. See [LICENSE.md](./LICENSE.md).
