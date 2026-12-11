# Contributing to Conidia

Found a security vulnerability? Do not open a public issue. Follow [`SECURITY.md`](./SECURITY.md).

## Setup

Install Node 24 and the pnpm version listed in `packageManager` in [`package.json`](../package.json), then:

```bash
pnpm install
pnpm dev
```

## Before opening a pull request

- Keep the change focused on one fix or feature.
- Run `pnpm run tc:node`, `pnpm run tc:web` and `pnpm exec oxlint` on the files you changed.
- Run the tests that cover your change with `pnpm exec vitest run --config config/vitest.config.ts <files>`.
- Put user-facing text in the localization catalogs, in English and Spanish.
