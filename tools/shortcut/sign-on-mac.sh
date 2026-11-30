#!/bin/sh
# Signs the Forge Health Sync shortcut so iOS will install it.
# Needs a Mac (macOS 12+) signed into iCloud — Apple's `shortcuts sign` refuses to run otherwise,
# which is why this can't happen on a CI server. Nothing else to install.
#
#   sh sign-on-mac.sh                (downloads the generated shortcut from the repository)
#   sh sign-on-mac.sh path/to/Forge-Health-Sync.unsigned.shortcut
set -e
IN="${1:-Forge-Health-Sync.unsigned.shortcut}"
if [ ! -f "$IN" ]; then
  curl -fsSL -o "$IN" https://raw.githubusercontent.com/Sdrucker6637/Workoutsite/main/tools/shortcut/Forge-Health-Sync.unsigned.shortcut
fi
shortcuts sign --mode anyone --input "$IN" --output Forge-Health-Sync.shortcut
echo "Signed: $(pwd)/Forge-Health-Sync.shortcut"
echo "AirDrop it to your iPhone and tap Add Shortcut — or commit it to the repository as"
echo "shortcuts/Forge-Health-Sync.shortcut so Forge's “Get the shortcut” link works."
