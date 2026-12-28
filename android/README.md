# जोधाणा बाज़ार - Android app

The app opens on a small menu with the two ways to play kept apart:

1. **ऑनलाइन खेल** - the game from the internet (`https://jodhana.aankhepoetry.in`),
   backed by Firebase. Anyone with the room code can join from anywhere.
2. **ऑफ़लाइन खेल (यही WiFi)** - no internet. One phone is the host: the app runs
   a small HTTP server on it and serves the whole game. The others install the
   same app, type the host's address (e.g. `192.168.1.5:8080`) and play. A plain
   browser can join that address too - nothing to install for guests.

## What is in here

| File | What it does |
| --- | --- |
| `src/com/jodhana/lan/MainActivity.java` | the menu (online / offline), the host + join screens, the WebView |
| `src/com/jodhana/lan/LanServer.java` | the HTTP server: static assets + `/api` relay |
| `AndroidManifest.xml` | INTERNET permission, cleartext allowed (LAN is http) |
| `build-apk.sh` | builds the APK without Gradle: aapt2 → javac → d8 → zipalign → apksigner |
| `res/` | app label + launcher icons |

The built site (`build/`) is copied into `assets/www/` at build time, so the
APK is self-contained - about 5 MB.

## Build

Needs JDK 17 and the Android SDK (build-tools 34, platform android-34).

```bash
npm run build                      # builds the site into build/
export JAVA_HOME=/path/to/jdk-17
export ANDROID_HOME=/path/to/android-sdk
bash android/build-apk.sh          # -> Jodhana-lan.apk
```

On a machine with a small RAM, give the JVM a smaller heap:

```bash
export JAVA_TOOL_OPTIONS="-XX:CompressedClassSpaceSize=64m -XX:ReservedCodeCacheSize=64m -Xmx768m"
```

The script signs with a debug key (`android/debug.keystore`, created on first
run). For a real release, replace it with your own keystore.

## Use

1. Install `Jodhana-lan.apk` on every phone that wants to play.
2. One phone: **ऑफ़लाइन खेल → मेज़बान बनो**. It starts the server and opens the
   game; the lobby shows its address, e.g. `http://192.168.1.5:8080`.
3. The others: **ऑफ़लाइन खेल → पता डालो → जुड़ो**. (Or just open that address
   in a phone browser - the game loads from the host phone.)
4. Host creates a room, reads out the 5-letter code, the others type it in.

The host's phone must stay awake and on the same WiFi; it is the server.
For a game over the internet, use **ऑनलाइन खेल** instead - that one needs no
WiFi and no host.

## Laptop instead of a phone

The same protocol runs in Node, so a laptop can host:

```bash
npm run build
npm run lan          # prints http://<laptop-ip>:8080
```

## Protocol

Two calls, no auth. A device keeps a random id in `localStorage` (`lan-<random>`).

```
GET  /api/ping                       -> { ok: true, url: "http://192.168.1.5:8080" }
GET  /api/rooms/{code}               -> { exists: bool }
GET  /api/rooms/{code}/events        -> { events: GameEvent[] }
POST /api/rooms/{code}/events        -> append { type, payload, actorUid, clientSeq }
```

`GameEvent` is the same shape the Firestore repository stores, so the engine and
the reducer are untouched: the web app just swaps the repository
(`src/lib/lan.ts`) when it sees `/api/ping` answer.

Clients poll every 600 ms - a card game does not need more, and polling is
what a plain `ServerSocket` can do without any library.
