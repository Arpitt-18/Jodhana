# जोधाणा बाज़ार - iOS app

The same app as `android/`, written in Swift for iPhone and iPad: a SwiftUI menu
with **ऑनलाइन खेल** and **ऑफ़लाइन खेल (यही WiFi)**, a WKWebView, and an embedded
HTTP server (`LanServer.swift`) that serves the built site and the `/api` relay
from the phone. Same protocol as the Android app and `scripts/lan-server.mjs`.

## What is in here

| File | What it does |
| --- | --- |
| `Jodhana/JodhanaApp.swift` | the app: menu, offline host/join screens, WebView |
| `Jodhana/LanServer.swift` | the HTTP server: static `www/` + `/api` relay |
| `Jodhana/Info.plist` | display name, ATS for plain-http LAN, local-network text |
| `Jodhana/Assets.xcassets` | app icon (card cover) |
| `project.yml` | XcodeGen spec - generates `Jodhana.xcodeproj` |
| `build.sh` | builds simulator / device / archive from the terminal |
| `ExportOptions.plist` | export settings for the archive (`.ipa`) |

## Build (needs a Mac with Xcode)

An iOS app cannot be built on Linux - it needs macOS and Xcode. Steps:

```bash
npm run build                      # builds the site into build/
bash ios/build.sh                  # copies build/ -> ios/Jodhana/www, makes the project, simulator build
```

`build.sh` uses [XcodeGen](https://github.com/yonaskolb/XcodeGen) if
`Jodhana.xcodeproj` doesn't exist yet: `brew install xcodegen`.

Then open `ios/Jodhana.xcodeproj` in Xcode, pick your iPhone (or a simulator),
set your signing team and press Run. For a phone you need a team:

```bash
export TEAM_ID=XXXXXXXXXX
bash ios/build.sh device           # debug build for a connected iPhone
bash ios/build.sh archive          # Release .ipa for TestFlight / App Store
```

Without XcodeGen you can create the project by hand: Xcode > File > New >
Project > iOS App (SwiftUI, name `Jodhana`), delete the generated
`ContentView.swift`, add the three files from `ios/Jodhana/`, add `www/` as a
**folder reference** (blue folder), and copy the Info.plist keys.

## Installing on a phone

- **Free Apple ID** (Xcode > Settings > Accounts): the app runs on your phone
  for 7 days, then you re-run from Xcode.
- **Paid Apple Developer** (99 USD/year): TestFlight + App Store, or a
  distribution certificate for ad-hoc installs.

## Use

1. Install the app on the host phone and open it.
2. **ऑफ़लाइन खेल → मेज़बान बनो** - the app starts the server and opens the game.
3. Everyone else on the same WiFi: either the same app with **ऑफ़लाइन खेल → पता
   डालो → जुड़ो** (e.g. `192.168.1.5:8080`), or a plain browser at that address.
4. The host's phone must stay awake and on the same WiFi.

## Notes

- `NSAppTransportSecurity` allows plain http because the LAN server is http.
- `NSLocalNetworkUsageDescription` is the text iOS shows when asking for the
  local network permission (required since iOS 14).
- The built site is copied to `ios/Jodhana/www` by `build.sh` - it is generated,
  do not commit it (already in `.gitignore`).
