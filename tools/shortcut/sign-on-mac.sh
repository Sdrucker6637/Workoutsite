#!/bin/sh
# Forge Health Sync — sign the Apple Shortcut on a Mac so your iPhone can install it.
#
# One command, in Terminal on a Mac signed into iCloud:
#   curl -fsSL https://raw.githubusercontent.com/Sdrucker6637/Workoutsite/refs/heads/claude/forge-renpho-adaptive-training-82zd02/tools/shortcut/sign-on-mac.sh | sh
#
# What it does: downloads the generated shortcut from the feature branch, checks it against its published
# SHA-256, rebuilds it from source as a cross-check if Node.js happens to be installed, signs it with Apple's
# own `shortcuts sign`, checks the result, and puts it on your Desktop. It never asks for, reads or stores your
# Apple ID or password — `shortcuts sign` uses the iCloud account macOS is already signed into.
#
# Options (environment variables): FORGE_BRANCH=<branch>  FORGE_OUT=<folder, default ~/Desktop>
set -eu

REPO="Sdrucker6637/Workoutsite"
BRANCH="${FORGE_BRANCH:-claude/forge-renpho-adaptive-training-82zd02}"
RAW="https://raw.githubusercontent.com/$REPO/refs/heads/$BRANCH/tools/shortcut"
NAME="Forge-Health-Sync"
OUT_DIR="${FORGE_OUT:-$HOME/Desktop}"
OUT="$OUT_DIR/$NAME.shortcut"

say() { printf '%s\n' "$*"; }
fail() { printf '\n✗ %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || fail "This has to run on a Mac (macOS 12 Monterey or later)."
command -v shortcuts >/dev/null 2>&1 || fail "The 'shortcuts' command is missing — it comes with macOS 12 Monterey and later. Update macOS and try again."

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
IN="$WORK/$NAME.unsigned.shortcut"

say "1/4  Downloading the shortcut (branch: $BRANCH)…"
curl -fsSL "$RAW/$NAME.unsigned.shortcut" -o "$IN" || fail "Couldn't download $RAW/$NAME.unsigned.shortcut — check the internet connection and the branch name."
curl -fsSL "$RAW/$NAME.unsigned.shortcut.sha256" -o "$WORK/sum" || fail "Couldn't download the checksum file."
want="$(cut -d' ' -f1 "$WORK/sum")"
got="$(shasum -a 256 "$IN" | cut -d' ' -f1)"
[ "$want" = "$got" ] || fail "Checksum mismatch: the download is incomplete or not the published file. Run the command again."
plutil -lint "$IN" >/dev/null || fail "The downloaded file isn't a valid shortcut definition."

say "2/4  Cross-checking against the generator…"
if command -v node >/dev/null 2>&1; then
  mkdir -p "$WORK/build"
  curl -fsSL "$RAW/build.js" -o "$WORK/build/build.js" || fail "Couldn't download build.js."
  node "$WORK/build/build.js" "$WORK/build" >/dev/null || fail "Rebuilding from source failed."
  rebuilt="$(shasum -a 256 "$WORK/build/$NAME.unsigned.shortcut" | cut -d' ' -f1)"
  [ "$rebuilt" = "$want" ] || fail "The source and the published file differ. Don't sign; report this."
  say "      Rebuilt from tools/shortcut/build.js — identical."
else
  say "      Node.js isn't installed — skipped (optional; the checksum above already matched)."
fi

say "3/4  Signing with Apple's 'shortcuts sign' (uses the iCloud account this Mac is signed into)…"
if ! shortcuts sign --mode anyone --input "$IN" --output "$WORK/$NAME.shortcut" >"$WORK/log" 2>&1; then
  if grep -qi "icloud" "$WORK/log"; then
    fail "macOS says this Mac isn't signed into iCloud. Open System Settings → Sign in (top of the sidebar), sign in with your Apple ID, then run this command again. (The script never sees your Apple ID.)"
  fi
  sed 's/^/      /' "$WORK/log" >&2
  fail "Signing failed (Apple's message is above)."
fi
[ -s "$WORK/$NAME.shortcut" ] || fail "Signing produced an empty file."
# Signed shortcuts are Apple Encrypted Archives, which start with "AEA1".
if [ "$(head -c 4 "$WORK/$NAME.shortcut")" != "AEA1" ]; then
  say "      Note: the signed file doesn't start with the usual AEA1 header. Try installing it anyway; if iOS refuses, report this."
fi

say "4/4  Saving…"
mkdir -p "$OUT_DIR"
cp "$WORK/$NAME.shortcut" "$OUT"
say ""
say "✓ Signed: $OUT  ($(wc -c <"$OUT" | tr -d ' ') bytes)"
say ""
say "Next, send it to your iPhone:"
say "  • AirDrop: Finder is showing the file — right-click it → Share → AirDrop → your iPhone."
say "    On the iPhone it opens in Shortcuts: tap “Add Shortcut”."
say "  • Or save it to iCloud Drive and open it from the Files app on the iPhone."
say "To make Forge's “Get the shortcut” button work too, upload the file to the repository as"
say "shortcuts/$NAME.shortcut on branch $BRANCH (GitHub → Add file → Upload files)."
open -R "$OUT" 2>/dev/null || true
