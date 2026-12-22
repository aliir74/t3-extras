#!/bin/bash
# Builds this interface and puts it into the T3 Code desktop app on this Mac.
#   scripts/extras-install.sh             check, build, install
#   scripts/extras-install.sh --rollback  put the previous build back
# The app watches apps/web/dist and reloads itself, so the build runs elsewhere and is swapped in whole.
set -euo pipefail
cd "$(dirname "$0")/../apps/web"
vp=node_modules/.bin/vp

swap() { # $1 becomes dist; the old dist is left in dist-old
  rm -rf dist-old
  mv dist dist-old
  mv "$1" dist || { mv dist-old dist; echo "Install failed; the old build is back." >&2; exit 1; }
}

if [ "${1:-}" = "--rollback" ]; then
  [ -f dist-prev/index.html ] || { echo "No previous build to go back to." >&2; exit 1; }
  swap dist-prev
  mv dist-old dist-prev
  echo "Previous build is back. Run this again to undo."
  exit 0
fi

"$vp" lint src/extras
"$vp" test run --project unit src/extras
rm -rf dist-next
"$vp" build --outDir dist-next
[ -f dist-next/index.html ] && grep -rqs "data-x-" dist-next/assets || {
  echo "The build has no extras in it. Nothing was installed." >&2
  exit 1
}
swap dist-next
rm -rf dist-prev
mv dist-old dist-prev
echo "Installed. T3 Code reloads by itself. To undo: scripts/extras-install.sh --rollback"
