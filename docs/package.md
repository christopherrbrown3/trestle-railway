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

1. Merge the release to `main` and wait for the Railway checks to pass.
2. Copy the full 40-character SHA of that commit.
3. In Actions, choose **Publish Trestle**, keep the branch on `main` and paste the SHA.

The build job runs only from the protected `main` branch. It refuses a SHA that is not on `main`, then checks out that exact commit and runs `npm ci`, `npm audit` and `npm run verify` on Node.js 24. It has read access to the repository and nothing else. It applies the package rules to `dist/` and refuses source maps, dotfiles, TypeScript, the Vite client and the browser test hook. The job summary lists the SHA-256 of every published file. The deploy job receives only that Pages artifact. It alone holds the `pages` and `id-token` permissions and runs in the `github-pages` environment. A second run waits for the first to finish.

The site is served at `https://trestle.christopherbrown.ai/`. The custom domain and the workflow source are set in the repository's Pages settings, so the build carries no `CNAME`. Keep **Enforce HTTPS** on in those settings.

Browser storage belongs to each origin. Layouts saved on the public site stay with `https://trestle.christopherbrown.ai`, and layouts saved through the launcher stay with `http://127.0.0.1:4272`. Use **Export file** and **Import file** to move a layout between them. The public site loads its scripts, models, textures and fonts from GitHub Pages. It contacts no other host and sends no player data.

To roll back, run the workflow again with the SHA of an earlier published commit on `main`. The Actions history and the `github-pages` environment list every deployment with its SHA. For a lasting fix, revert on `main` and publish the new head.

The checksums in the job summary cover the files of that deployment only. `app.sha256` in a ZIP covers the files in that package. A hash from one does not prove anything about the other, because the two builds can come from different commits.
