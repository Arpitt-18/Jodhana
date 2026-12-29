#!/usr/bin/env bash
# Build the iOS app. Needs macOS with Xcode (this cannot run on Linux).
#
#   ./ios/build.sh                 # simulator build (no signing needed)
#   ./ios/build.sh device          # signed for a connected iPhone
#   ./ios/build.sh archive         # .ipa for TestFlight / App Store
#
# For "device" and "archive", set your team first:
#   export TEAM_ID=XXXXXXXXXX     # from developer.apple.com > Membership
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT="$(cd "$ROOT/.." && pwd)"
MODE="${1:-simulator}"

if [ "$(uname)" != "Darwin" ]; then
  echo "iOS builds need macOS with Xcode - this script only runs on a Mac." >&2
  exit 1
fi

# 1. the built site goes into the app bundle as www/
if [ ! -f "$PROJECT/build/index.html" ]; then
  echo "build/ not found - run 'npm run build' in the project root first" >&2
  exit 1
fi
rm -rf "$ROOT/Jodhana/www"
cp -r "$PROJECT/build" "$ROOT/Jodhana/www"

# 2. the Xcode project (XcodeGen) - skipped if one is already there
if [ ! -d "$ROOT/Jodhana.xcodeproj" ]; then
  if command -v xcodegen >/dev/null 2>&1; then
    (cd "$ROOT" && xcodegen generate)
  else
    echo "no Jodhana.xcodeproj and no xcodegen." >&2
    echo "Install it: brew install xcodegen   (or create the project by hand in Xcode)" >&2
    exit 1
  fi
fi

cd "$ROOT"

case "$MODE" in
  simulator)
    xcodebuild -project Jodhana.xcodeproj -scheme Jodhana \
      -sdk iphonesimulator -configuration Debug \
      -destination 'generic/platform=iOS Simulator' \
      -derivedDataPath build-sim build
    echo "Simulator build done. Open the project in Xcode and press Run."
    ;;
  device)
    : "${TEAM_ID:?set TEAM_ID to your Apple team id}"
    xcodebuild -project Jodhana.xcodeproj -scheme Jodhana \
      -sdk iphoneos -configuration Debug \
      -destination 'generic/platform=iOS' \
      DEVELOPMENT_TEAM="$TEAM_ID" -allowProvisioningUpdates \
      -derivedDataPath build-device build
    echo "Device build done. Install the .app from build-device/Build/Products/Debug-iphoneos/"
    ;;
  archive)
    : "${TEAM_ID:?set TEAM_ID to your Apple team id}"
    xcodebuild -project Jodhana.xcodeproj -scheme Jodhana \
      -sdk iphoneos -configuration Release \
      -destination 'generic/platform=iOS' \
      DEVELOPMENT_TEAM="$TEAM_ID" -allowProvisioningUpdates \
      -archivePath "$ROOT/Jodhana.xcarchive" archive
    xcodebuild -exportArchive \
      -archivePath "$ROOT/Jodhana.xcarchive" \
      -exportOptionsPlist "$ROOT/ExportOptions.plist" \
      -exportPath "$ROOT/export"
    echo "IPA: $ROOT/export/Jodhana.ipa"
    ;;
  *)
    echo "usage: $0 [simulator|device|archive]" >&2
    exit 1
    ;;
esac
