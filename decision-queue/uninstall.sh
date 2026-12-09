#!/usr/bin/env bash
# Remove the decision queue that install.sh set up for your user.
#
#   ./uninstall.sh           stop the background server, remove the dq link and the Mac app.
#                            Keeps your data folder (your answers and passkey) and this repo.
#   ./uninstall.sh --purge   the same, and delete the data folder too.
#
# The pinned folder belongs to root, so this script only prints the command for it.
#
# Settings, read from the environment (use the same values you installed with):
#   DQ_HOME   data folder (default ~/.decision-queue)
#   BIN_DIR   where the dq link is (default ~/.local/bin)
set -euo pipefail

REPO="$(cd "$(dirname "$0")" && pwd)"
DQ_HOME="${DQ_HOME:-$HOME/.decision-queue}"
BIN_DIR="${BIN_DIR:-$HOME/.local/bin}"
PURGE=0
for arg in "$@"; do
  case "$arg" in
    --purge) PURGE=1 ;;
    -h|--help) sed -n '2,13p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; exit 1 ;;
  esac
done

PINNED="${DQ_PINNED_DIR:-}"
case "$(uname -s)" in
  Darwin)
    LABEL=com.decisionqueue.server
    PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
    if [ -f "$PLIST" ]; then
      launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
      rm -f "$PLIST"
      echo "Stopped the server and removed $PLIST"
    fi
    APP="$HOME/Applications/Decision Queue.app"
    if [ -d "$APP" ]; then
      pkill -f "$APP/Contents/MacOS/" 2>/dev/null || true
      rm -rf "$APP"
      echo "Removed $APP"
    fi
    PINNED="${PINNED:-/Library/Application Support/decision-queue}"
    ;;
  Linux)
    UNIT="$HOME/.config/systemd/user/decision-queue.service"
    if [ -f "$UNIT" ]; then
      systemctl --user disable --now decision-queue 2>/dev/null || true
      rm -f "$UNIT"
      systemctl --user daemon-reload 2>/dev/null || true
      echo "Stopped the server and removed $UNIT"
    fi
    PINNED="${PINNED:-/etc/decision-queue}"
    ;;
esac

# Remove the link only if it points at this repo, so another install's dq is left alone.
LINK="$BIN_DIR/dq"
if [ -L "$LINK" ] && [ "$(readlink "$LINK")" = "$REPO/bin/dq" ]; then
  rm -f "$LINK"
  echo "Removed $LINK"
elif [ -e "$LINK" ] || [ -L "$LINK" ]; then
  echo "Left $LINK alone: it does not point at this repo."
fi

if [ "$PURGE" = 1 ]; then
  if [ -d "$DQ_HOME" ]; then
    rm -rf "$DQ_HOME"
    echo "Deleted the data folder $DQ_HOME"
  fi
else
  echo "Kept the data folder $DQ_HOME (run with --purge to delete it)."
fi

if [ -n "$PINNED" ] && [ -d "$PINNED" ]; then
  echo
  echo "Your pinned key is still in $PINNED. To remove it, run this in your own terminal:"
  echo "  sudo rm -rf \"$PINNED\""
fi

echo
echo "Also remove the decision queue block from your agent instructions files (CLAUDE.md, AGENTS.md)."
echo "Delete this repo folder when you no longer need it: $REPO"
