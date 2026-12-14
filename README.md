# Trestle · Model Railways

A model railway workshop for the browser. Drive the Alpen Express over the Lichtensee viaducts or the Wintertal Local through a snowy figure eight. You can also build a layout of your own and keep it in the browser.

![The Alpen Express on the Lichtensee viaduct](docs/gallery/drive.jpg)

## Play

Play at [trestle.christopherbrown.ai](https://trestle.christopherbrown.ai/). To play offline, download a package from the private [releases](https://github.com/christopherrbrown3/trestle-railway/releases). Unzip it and double-click **Start Trestle.command** on a Mac. Safari opens `http://127.0.0.1:4272/`. On other systems run `node launcher.mjs` in the unzipped folder. You need Node.js 24 or later.

The [guide](docs/guide.md) covers driving, cameras, both routes, building, saving and the known limits. [Package and public site](docs/package.md) explains the launcher, publishing and rollback. Layouts saved on the website and in the package are kept apart, so move them with Export and Import.

## Develop

Install Node 24.13 or later and run `npm ci`.

| Command | Use |
| --- | --- |
| `npm run dev` | Development server on loopback |
| `npm run verify` | Lint, types, unit tests, production build and asset budgets |
| `npm run e2e` | Playwright smoke test of the production build and operating and editor tests in a separate test build |
| `node scripts/release.mjs` | Package the verified `dist/` as a private ZIP |
| **Publish Trestle** in Actions | Publish one reviewed `main` commit to the public site, by hand |

Install the test browsers once with `npx playwright install chromium --only-shell webkit`. Native Safari on a real Mac is a separate check.

## Find your way

- [Guide](docs/guide.md) for players and builders
- [Architecture and handoff](docs/architecture.md) for maintainers
- [Release checks](docs/release-checks.md), [sound](docs/sound-checks.md), [reflections](docs/water.md) and [the showcase recording](docs/showcase.md)
- [Product](PRODUCT.md), [design system](DESIGN.md) and [contributing](AGENTS.md)
- [Private project board](https://github.com/users/christopherrbrown3/projects/4) and [pull requests](https://github.com/christopherrbrown3/trestle-railway/pulls)
- Visual reviews of the [first crossing](docs/first-crossing.md), the [ride and cab](docs/running-review.md) and [Wintertal](docs/wintertal.md)
- [Art references](docs/references.md), [sources and licenses](docs/assets.md)

The source, project board, review images, packages and prerelease builds are private. Only the production build of a reviewed `main` commit is public, and only through the Publish Trestle workflow.
