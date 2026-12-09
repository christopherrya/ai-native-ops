#!/bin/bash
# Build Decision Queue.app and put it in ~/Applications. Run from the repo:
#   npm run app:install
# macOS only. The launchd server (com.decisionqueue.server, installed by
# ./install.sh --service) keeps running beside it; the app is a window onto it.
set -euo pipefail
cd "$(dirname "$0")/.."

npm install --no-audit --no-fund
npm run build
node app/build.js

SRC="dist/Decision Queue-darwin-$(uname -m | sed 's/x86_64/x64/')/Decision Queue.app"
DEST="$HOME/Applications/Decision Queue.app"
mkdir -p "$HOME/Applications"
osascript -e 'tell application "Decision Queue" to quit' >/dev/null 2>&1 || true
rm -rf "$DEST"
cp -R "$SRC" "$DEST"
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true

# Make sure the server has the new page.
launchctl kickstart -k "gui/$(id -u)/com.decisionqueue.server" 2>/dev/null || echo "No launchd server found. Start it with: node server.js (or ./install.sh --service)"

/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$DEST" || true
open "$DEST"
echo "Installed $DEST. Drag it to the Dock to keep it there."
