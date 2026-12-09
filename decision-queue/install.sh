#!/usr/bin/env bash
# Install the decision queue for your user on macOS or Linux.
#
#   ./install.sh             install packages, build the page, link dq into ~/.local/bin
#   ./install.sh --service   the same, then run the server in the background at login
#                            (launchd on macOS, a systemd user service on Linux)
#
# Settings, read from the environment:
#   DQ_HOME   data folder (default ~/.decision-queue)
#   DQ_PORT   server port (default 4747)
#   BIN_DIR   where the dq link goes (default ~/.local/bin)
set -euo pipefail

REPO="$(cd "$(dirname "$0")" && pwd)"
DQ_HOME="${DQ_HOME:-$HOME/.decision-queue}"
DQ_PORT="${DQ_PORT:-4747}"
BIN_DIR="${BIN_DIR:-$HOME/.local/bin}"
SERVICE=0
for arg in "$@"; do
  case "$arg" in
    --service) SERVICE=1 ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; exit 1 ;;
  esac
done

NODE="$(command -v node || true)"
if [ -z "$NODE" ]; then
  echo "Node.js 20 or later is required. Install it from https://nodejs.org and run this again." >&2
  exit 1
fi
MAJOR="$("$NODE" -p 'process.versions.node.split(".")[0]')"
if [ "$MAJOR" -lt 20 ]; then
  echo "Node.js 20 or later is required. You have $("$NODE" -v)." >&2
  exit 1
fi

cd "$REPO"
echo "Installing packages"
npm install --no-audit --no-fund
echo "Building the page into public/"
npm run build --silent

chmod +x "$REPO/bin/dq"
mkdir -p "$BIN_DIR" "$DQ_HOME"
ln -sf "$REPO/bin/dq" "$BIN_DIR/dq"
echo "Linked $BIN_DIR/dq"
case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *) echo "Note: $BIN_DIR is not on your PATH. Add this to your shell profile:"
     echo "  export PATH=\"$BIN_DIR:\$PATH\"" ;;
esac

# Copies a template and fills in its placeholders.
fill() {
  "$NODE" -e '
    const fs = require("fs");
    const [src, dest, node, repo, home, dqHome, port] = process.argv.slice(1);
    const out = fs.readFileSync(src, "utf8")
      .split("__NODE__").join(node).split("__REPO__").join(repo)
      .split("__DQ_HOME__").join(dqHome).split("__HOME__").join(home).split("__PORT__").join(port);
    fs.writeFileSync(dest, out);
  ' "$1" "$2" "$NODE" "$REPO" "$HOME" "$DQ_HOME" "$DQ_PORT"
}

if [ "$SERVICE" = 1 ]; then
  case "$(uname -s)" in
    Darwin)
      LABEL=com.decisionqueue.server
      PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
      mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
      fill "$REPO/launchd/$LABEL.plist" "$PLIST"
      launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
      launchctl bootstrap "gui/$(id -u)" "$PLIST"
      echo "Server runs under launchd as $LABEL. Logs: ~/Library/Logs/decision-queue.log"
      echo "Restart it after changing the code: launchctl kickstart -k gui/\$(id -u)/$LABEL"
      ;;
    Linux)
      UNIT_DIR="$HOME/.config/systemd/user"
      mkdir -p "$UNIT_DIR"
      fill "$REPO/systemd/decision-queue.service" "$UNIT_DIR/decision-queue.service"
      systemctl --user daemon-reload
      systemctl --user enable --now decision-queue
      echo "Server runs as the systemd user service decision-queue. Logs: journalctl --user -u decision-queue"
      echo "Restart it after changing the code: systemctl --user restart decision-queue"
      ;;
    *)
      echo "No service template for $(uname -s). Start the server with: dq serve" >&2
      ;;
  esac
else
  echo
  echo "Start the server in its own terminal:"
  echo "  dq serve"
  echo "Or run ./install.sh --service to keep it running in the background."
fi

echo
echo "Then open http://localhost:$DQ_PORT and press \"Set up a passkey\"."
echo "Data folder: $DQ_HOME"
