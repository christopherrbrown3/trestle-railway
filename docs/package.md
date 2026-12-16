# Package and public site

Trestle reaches players in two ways. The finished production build is public at [trestle.christopherbrown.ai](https://trestle.christopherbrown.ai/) through GitHub Pages. A portable ZIP runs the same static build from a single-file Node.js launcher on a fixed loopback origin. Nothing is installed, downloaded or left running in the background.

The repository and production website are public. The project board, new review captures, the portable ZIP and prerelease builds stay private. Only `dist/` goes to Pages.

## Make a package

```sh
npm run verify
node scripts/release.mjs
```

The script packages the existing `dist/` exactly as built. It does not build. It writes `artifacts/trestle-<version>-<commit>.zip` and a `.sha256` beside it. `artifacts/` is ignored. A name ending in `-modified` means tracked files had uncommitted changes, so rebuild from a clean head before sharing. A `git status` that cannot run marks the name `-modified` too, because only a clean reading can claim an unmodified package, while a folder with no git metadata keeps the plain `unknown` label. `--dist <dir>` and `--out <dir>` exist for tests.

It refuses a build with no `index.html`, symbolic links, special files, dotfiles or hidden folders, source maps or any file type the launcher would not serve, or license notices that differ from `public/notices/`. It packages no source tree, dependencies, settings or secrets.

```
Trestle-<version>/
  README.txt              short instructions
  Start Trestle.command   macOS double-click, mode 0755
  launcher.mjs            Node.js 24+ standard library only, mode 0755
  app.sha256              SHA-256 of every file under app/
  app/                    dist/, including notices/ with third-party licenses
```

The ZIP stores Unix modes, so Archive Utility, `ditto` and `unzip` keep the execute bits. Timestamps come from the commit, so the same head and build produce the same bytes. `app.sha256` lists each app file in sorted order. Run `shasum -a 256 -c app.sha256` in the unzipped folder to check the files. On Windows, PowerShell can check the same list with `Get-FileHash`, as the readme shows. A test rebuilds the package and compares the bytes.

## Launch

On a Mac, double-click `Start Trestle.command`. It finds an installed Node.js (Homebrew on Apple silicon, `/usr/local` or `PATH`) and runs the launcher. On any system, run `node launcher.mjs` in the package folder. An engine older than 24 gets the message that Trestle needs Node.js 24, printed before anything serves.

The launcher serves `app/` at `http://127.0.0.1:4272/`. Browser storage belongs to that exact origin, so a fixed address keeps saved layouts across launches and across package versions. It opens Safari, or the default browser elsewhere, only when started from an interactive terminal. Control-C stops it and says so. If something already accepts connections on the port, it reports that and exits with status 1 without touching the other program.

`--port <n>` chooses 1024 to 65535, or 0 for any free port. Layouts saved on another port stay with that port. `--no-open` never opens a browser. Tests and scripts get no browser regardless, because they have no terminal.

## Server rules

- Binds the numeric address `127.0.0.1` only, never `localhost`, a wildcard or IPv6.
- Accepts only a `Host` of `127.0.0.1:<port>` (421 otherwise), which defeats DNS rebinding. Refuses an `Origin` other than its own and a `Sec-Fetch-Site` other than `same-origin` or `none` (403).
- `GET` and `HEAD` only (405).
- Serves regular files with a known type under `app/`. No directory listings. Traversal, encoded separators, backslashes, colons, control characters, dotfiles, empty segments and symbolic links all return 404.
- Sends `nosniff`, `no-referrer`, same-origin opener and resource policies, and denies framing. Hashed assets are immutable and everything else revalidates.

## Verification

`test/package.test.ts` builds a package from a fixture, reads the ZIP with an independent parser and checks the exact entry list and modes. On macOS it also extracts with `ditto` and `unzip`. It covers refused builds, path and origin rules, an occupied port, `Start Trestle.command` and Control-C. Tests use ephemeral ports.

Gatekeeper may block the unsigned `.command` after a download. The README explains Control-click → Open. Signing and notarization are out of scope for a private build.

## Public site

[`.github/workflows/pages.yml`](../.github/workflows/pages.yml) publishes one reviewed revision to GitHub Pages. It never runs on a push, a tag or a pull request. A maintainer starts it by hand.

1. In a pull request, set the new version in `package.json` and `package-lock.json` (`npm version --no-git-tag-version <version>`) following the version policy below.
2. Merge it to `main` and wait for the Railway checks to pass.
3. Copy the full 40-character SHA of that merge commit.
4. In Actions, choose **Publish Trestle**, keep the branch on `main` and paste the SHA.
5. When the run finishes, check that the [releases page](https://github.com/christopherrbrown3/trestle-railway/releases) shows `v<version>` on that SHA with the merged pull requests listed, and that `https://trestle.christopherbrown.ai/version.json` gives the same version and commit. `git fetch --tags origin && git rev-parse v<version>^{commit}` must print the SHA.

The build job runs only from the protected `main` branch. It refuses a SHA that is not on `main`, then checks out that exact commit. Before building, it reads that commit's `package.json` and refuses to publish if the tag `v<version>` already names a different commit, so each version maps to exactly one commit. Publishing the same commit again is allowed and keeps its tag. The check is `scripts/release-tag.mjs`, copied from `main` before the older commit is checked out. It runs `npm ci`, `npm audit` and `npm run verify` on Node.js 24 with `TRESTLE_RELEASE=true`, and checks that `dist/version.json` and the meta tag carry exactly that version and commit with no `-dev` and no modified files. It has read access to the repository and nothing else. It applies the package rules to `dist/` and refuses source maps, dotfiles, TypeScript, the Vite client and the browser test hook. The job summary lists the version and the SHA-256 of every published file. The deploy job receives only that Pages artifact. It alone holds the `pages` and `id-token` permissions and runs in the `github-pages` environment. A second run waits for the first to finish.

After a successful deploy, the release job creates the tag `v<version>` on the published SHA and a GitHub Release titled `Trestle <version>`. GitHub generates its notes from the pull requests merged since the previous release tag. This job alone holds `contents: write`. It checks out nothing and runs no project code, only the `gh` CLI, and checks again that an existing tag names the published SHA before it does anything. If the tag and release already exist for that SHA, it does nothing. A failed deploy creates no tag.

## Versions

`package.json` holds a [Semantic Versioning](https://semver.org/) number, and every published build has one.

- An expansion such as Appalachian, Old West or Urban bumps the major version: `2.0.0`.
- A publish that adds features bumps the minor version: `1.1.0`.
- A publish with only fixes bumps the patch version: `1.0.1`.

`v1.0.0` is the public launch on 16 December 2026, commit `72e8a98`. The two earlier publishes, `0359bf6` and `be17cc6`, have no version.

A build names itself `<version> (<short commit>)`, such as `1.1.0 (ff38ab6)`. Only Publish Trestle sets `TRESTLE_RELEASE`, so a local, preview, test or package build says `1.1.0-dev (ff38ab6)`, and `1.1.0-dev (ff38ab6, modified)` when tracked files differ from the commit. `scripts/build-info.mjs` reads the version, the full commit and the build time, honouring `SOURCE_DATE_EPOCH`. `vite.config.ts` compiles them into the app and writes them to two places that need no interface:

- `version.json` at the site root: `{"version": "1.1.0", "commit": "<40-character SHA>", "builtAt": "2026-12-16T20:37:26Z", "modified": false}`.
- `<meta name="trestle-version" content="1.1.0 (ff38ab6)">` and `<meta name="trestle-commit" content="<SHA>">` in `index.html`.

The app shows the line at the foot of the menu and of the Controls guide. **About and bug report** in the menu copies it with the browser, system, screen, quality and WebGL renderer. None of this uses the network.

The site is served at `https://trestle.christopherbrown.ai/`. The custom domain and the workflow source are set in the repository's Pages settings, so the build carries no `CNAME`. Keep **Enforce HTTPS** on in those settings.

Browser storage belongs to each origin. Layouts saved on the public site stay with `https://trestle.christopherbrown.ai`, and layouts saved through the launcher stay with `http://127.0.0.1:4272`. Use **Export file** and **Import file** to move a layout between them. The public site loads its scripts, models, textures and fonts from GitHub Pages. It contacts no other host and sends no player data.

To roll back, run the workflow again with the SHA of an earlier released commit on `main`. Its tag already names it, so the run republishes it and creates nothing. The releases page, the Actions history and the `github-pages` environment list every deployment with its SHA. The untagged `0359bf6` and `be17cc6` say `1.0.0` in `package.json`, so the tag check refuses them. For a lasting fix, revert on `main`, bump the patch version and publish the new head.

The checksums in the job summary cover the files of that deployment only. `app.sha256` in a ZIP covers the files in that package. A hash from one does not prove anything about the other, because the two builds can come from different commits.
