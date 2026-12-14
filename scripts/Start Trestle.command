#!/bin/sh
# Double-click to start Trestle. Uses the Node.js 24 or later that is already installed.
cd "$(dirname "$0")" || exit 1
PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  echo "Trestle needs Node.js 24 or later, which was not found."
  echo "Install it with Homebrew (brew install node) or from nodejs.org, then double-click Start Trestle again."
  exit 1
fi
exec node ./launcher.mjs "$@"
