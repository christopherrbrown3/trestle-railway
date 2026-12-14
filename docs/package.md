# Private package

Trestle ships as a portable ZIP that runs the static build from a single-file Node.js launcher on a fixed loopback origin. Nothing is installed, downloaded or left running in the background.

## Make a package

```sh
npm run verify
node scripts/release.mjs
```

The script packages the existing `dist/` exactly as built. It does not build. It writes `artifacts/trestle-<version>-<commit>.zip` and a `.sha256` beside it. `artifacts/` is ignored. A name ending in `-modified` means tracked files had uncommitted changes, so rebuild from a clean head before sharing. `--dist <dir>` and `--out <dir>` exist for tests.

It refuses a build with no `index.html`, symbolic links, special files, dotfiles or hidden folders, source maps or any file type the launcher would not serve, or license notices that differ from `public/notices/`. It packages no source tree, dependencies, settings or secrets.

```
Trestle-<version>/
  README.txt              short instructions
  Start Trestle.command   macOS double-click, mode 0755
  launcher.mjs            Node.js 24+ standard library only, mode 0755
  app.sha256              SHA-256 of every file under app/
  app/                    dist/, including notices/ with third-party licenses
```

The ZIP stores Unix modes, so Archive Utility, `ditto` and `unzip` keep the execute bits. Timestamps come from the commit, so the same head and build produce the same bytes. `app.sha256` lists each app file in sorted order. Run `shasum -a 256 -c app.sha256` in the unzipped folder to check the files. A test rebuilds the package and compares the bytes.

## Launch

On a Mac, double-click `Start Trestle.command`. It finds an installed Node.js (Homebrew on Apple silicon, `/usr/local` or `PATH`) and runs the launcher. On any system, run `node launcher.mjs` in the package folder.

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
