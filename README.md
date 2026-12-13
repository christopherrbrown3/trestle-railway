# Trestle · Model Railways

A private, browser-based model railway workshop. Build a line, drive its trains and look at the scene from the cab or across the table.

**Stage** · Graphics and build foundation. The first crossing is in development. Track progress on the [private project](https://github.com/users/christopherrbrown3/projects/4).

## Run locally

Install Node 24.13 or later, then run `npm ci` followed by `npm run dev`. Open the loopback URL printed by Vite. For a production build, use `npm run build` and `npm run preview`.

## Develop

Run `npm run verify` for formatting, static checks, unit tests and production asset budgets. Install the browsers with `npx playwright install chromium --only-shell webkit`, build and run `npm run e2e`. Safari on an actual Mac is a separate acceptance target.

[Product](PRODUCT.md) · [Architecture and handoff](docs/architecture.md) · [Art direction](docs/references.md) · [Sources and licenses](docs/assets.md) · [Contributing](AGENTS.md)
