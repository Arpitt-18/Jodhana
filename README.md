# जोधाणा बाज़ार - Jodhana Bazaar

दो से पाँच खिलाड़ियों का बाज़ार कार्ड खेल। ब्राउज़र में सीधे खेलें, दोस्तों के साथ।

A two-to-five player market card game. Play in the browser with your friends.

---

## यह क्या है / What this is

**जोधाणा बाज़ार** is an original game: six goods, a shared market whose prices
move with supply, ghee pots as barter currency, and a fixed twelve-round match.

It began life as a Hindi reskin of the open-source Jaipur implementation by
Alex Nicolaou ([`anicolao/jaipur`](https://github.com/anicolao/jaipur), GPL-3.0),
and the deck, the card ids and the market idea are inspired by *Jaipur*,
designed by Sébastien Pauchon and published by Space Cowboys. The Bazaar rules,
the price system, the coins and every screen are new work for this project.

This project is not affiliated with Space Cowboys or with any publisher.

Card ids (`diamond`, `gold`, `silver`, `cloth`, `spice`, `leather`, `ghee`) and
all numerals stay in Latin script by design, so the card labels stay readable
while the interface is in Devanagari.

See `NOTICE.md` for the full list of changes and the attribution.

---

## चलाना / Running it

```bash
npm install
cp .env.example .env      # then fill in your Firebase values
npm run dev               # http://127.0.0.1:5185
```

Both modes need Firebase, because game state lives in Firestore. See
[`FIREBASE-SETUP.md`](FIREBASE-SETUP.md). Without it the page loads but cannot
create or join rooms.

There are no bots: every opponent is a real person.

---

## कला बदलना / Swapping the art

Replace these nine files in `static/components/`. Keep the filenames and keep
them **512 × 512** WebP.

| File | Used for |
| --- | --- |
| `diamond.webp` | सोना cards and tokens |
| `gold.webp` | चाँदी cards and tokens |
| `silver.webp` | छित्तर cards and tokens |
| `cloth.webp` | बंधेज cards and tokens |
| `spice.webp` | मिर्ची cards and tokens |
| `leather.webp` | नमकीन cards and tokens |
| `camel.webp` | घी की बरनी cards and the herd |
| `seal.webp` | मुहर - हर जीते खेल का निशान |
| `lifafa.webp` | लिफ़ाफ़ा event card |
| `mela.webp` | मेला event card |
| `mandi.webp` | मंदी event card |
| `chori.webp` | चोरी event card |
| `card-back.webp` | Deck back, hidden hands, bonus tokens |
| `coin.webp` | Coin icon in Jodhana Bazaar |

The card id for ghee is `ghee`, but the artwork file is still `camel.webp`.
`artFile()` in `src/lib/config.ts` maps one to the other - rename the file and
delete that one line if you prefer.

**Do not use the published Jaipur artwork, logo or card layouts.** Those belong
to the publisher. Draw or commission your own.

---

## टेक्स्ट बदलना / Editing the text

There is no i18n layer: the Hindi strings are inline in the `.svelte` files.

| Where | What |
| --- | --- |
| `src/lib/config.ts` | Game title, mode names, seal, goods labels |
| `src/routes/+page.svelte` | Landing: name, create a game, join by code |
| `src/routes/multi/+page.svelte` | Bazaar: lobby, market, trades, scoring |
| `src/lib/GameSummary.svelte` | Round and match summaries |
| `src/routes/hand/+page.svelte` | Phone hand controller |
| `src/routes/tt/+page.svelte` | Shared tabletop mode |
| `src/lib/score-summary.ts` | Tie-break sentences |

Devanagari comes from `@fontsource/mukta` (body) and
`@fontsource/tiro-devanagari-hindi` (headings), imported in
`+layout.svelte`. To swap them, change `--font-body` and `--font-display` in
`theme.css` and add the matching `@fontsource` import.

---

## नियम / Rules, briefly

- **Setup:** 2 players → 26 coins each. 3 players → 24. 4 players → 18. 5 players → 15. Everyone
  gets 2 cards, and the bazaar opens with 4.
- **Prices:** each good has two prices, भाव and महँगा. Three copies in the
  bazaar make a good cheap; fewer make it dear.
- **Buy:** any number of cards in one action, each at the price shown.
- **Sell:** into the bazaar, at the price shown *before* your cards land, minus
  the dalal's cut: नमकीन 0, बंधेज 1, मिर्ची 1, चाँदी 1, सोना 1, छित्तर 2.
- **Ghee:** a free barter card, six of them in the deck. You take one at a time,
  but you may hold several. Tap the ghee mark on any bazaar card to spend one pot
  and take that card. It cannot be sold, and it never passes to another player.
- **Round:** everyone acts once. Then the whole bazaar goes back into the deck,
  the deck is reshuffled, and 8 fresh cards come out.
- **Event cards (optional):** the host picks in the lobby whether the four event
  cards are in play; a plain game leaves them out entirely.
- **Event cards:** four cards - लिफ़ाफ़ा, मेला, मंदी, चोरी - sit out of the deal.
  They only enter the deck at a round reshuffle. If one lands in the bazaar it
  fires at once and leaves the game:
  - **लिफ़ाफ़ा** - every player gets 5 coins
  - **मेला** - every good sells at bhav for that round
  - **मंदी** - the last two goods in the bazaar go back to the deck
  - **चोरी** - anyone holding more than 7 cards loses all their coins
- **End:** after 12 rounds. Every game is the same length.
- **Score:** coins, plus what your unsold goods are worth. Three or more of the
  same good counts at bhaav; fewer counts at mahanga.
- **Turn order:** the player holding the most goods cards goes first, ties broken
  by fewest coins.

The whole engine is in `src/lib/multi/engine.ts` and is pure: the same event
list always reduces to the same state, and the deck is shuffled from a seed
derived from the room code.

---

## प्रकाशन / Publishing on GitHub Pages

`adapter-static` is configured and the base path is read from
`PUBLIC_BASE_PATH`:

- Project site (`username.github.io/jodhana`) → `PUBLIC_BASE_PATH=/jodhana`
- Custom domain or user site → leave it empty

Copy `deploy-pages.yml.example` to `.github/workflows/deploy-pages.yml`. The
repo's original `ci-and-deploy.yml` expects Nix and Bun; delete it or set that
up separately.

**Add your domain to Firebase** (Authentication → Settings → Authorized
domains), or anonymous sign-in is rejected on the live site.

---

## बदलना आसान है / Where to customise

| क्या बदलना है / What | कहाँ / Where |
| --- | --- |
| रंग, फ़ॉन्ट, कोना, छाया | **`src/theme.css`** |
| खेल के नाम, मोड के नाम, मुहर, माल के नाम | **`src/lib/config.ts`** |
| कार्ड की तस्वीरें | **`static/components/`** - नौ WebP फ़ाइलें |
| बाज़ार के नियम और कीमतें | **`src/lib/multi/engine.ts`** - `PRICES`, `SETUP`, `CARD_COUNTS` |

`src/theme.css` is imported once in `src/routes/+layout.svelte`, so every page
inherits it.

`config.ts` holds `GAME_TITLE`, `MODE_NAMES`, `SEAL`, `BOT_LABELS` and
`CARD_LABELS`. Rename a good there and every screen, log line and
screen-reader label follows automatically.

**Never rename the ids** (`diamond`, `gold`, `silver`, `cloth`, `spice`,
`leather`, `ghee`) - those strings are the data model for both games. Change
only the right-hand side.

`game-bg.webp` - 512 × 512 tiling background used behind the game market.

---

## बॉट से खेल चलाना / Running games with bots

`scripts/simulate.mjs` plays three-player games with simple bots and prints
balance statistics - runtime, win margin, stagnation, and how much of each good
changed hands.

```bash
node scripts/simulate.mjs 500          # 500 games of 12 rounds
```

---

## खेल का डेटा / Game telemetry

Every finished game writes one anonymous record to `telemetry/{gameId}`. The
host's client writes it once, when the game ends; nothing is written during
play, and a failed write never disturbs the game.

What a record holds:

| Field | Meaning |
| --- | --- |
| `players`, `rounds`, `roundReached` | table size and how far it got |
| `durationMs` | start of the game to the final whistle |
| `seats[]` | per seat: `score`, `coins`, `hand`, `cards`, `ghee`, and the first 8 characters of the anonymous uid |
| `winnerSeat`, `margin`, `tie` | who won and by how much |
| `actions` | count per event type |
| `goods` | per good: `bought`, `sold`, `bartered` |
| `dalalPaid` | total commission paid |

No name, email or password is stored. The uid is the anonymous Firebase id,
truncated to eight characters, which is enough to spot a repeat player across
games but does not identify anyone.

**Reading it.** Client reads are closed by design, so open the Firebase console
and look at the `telemetry` collection.

### डेटा निकालना / Getting the data out

**1. One or two records** - open the console, click a document, copy the fields.
Fine for a quick look, useless for a hundred games.

**2. The whole collection, as JSON.** Firestore's built-in export needs a Cloud
Storage bucket, which is a paid-plan feature, so use the app's own SDK instead:

- in `firestore.rules`, temporarily change
  `allow read: if false;` to `allow read: if signedIn();` and publish
- run:

```bash
node scripts/dump-telemetry.mjs
node scripts/telemetry-report.mjs telemetry.json
```

- put the rule back to `if false` and publish again

The dump reads the same six `VITE_FIREBASE_*` values the app uses, from `.env`.

**3. Raw event logs**, if you ever need a whole game replayed - the console can
show `games/{code}/events`, and the same temporary read rule opens it to a
script. There is no dump script for it because the telemetry record already
summarises what those events produced.

The report prints games, duration, winner score, margin, ties, actions per
game, per-good movement, seat win rates and first-seat advantage.

**Publishing the rules.** The `telemetry` block in `firestore.rules` must be
published in the console before records will save; until then the write is
denied and silently dropped.

---

Made with [Sarvam AI](https://sarvam.ai) by [Aankhe](https://aankhen.in)
(aankhen.in).

Built on the shoulders of [anicolao/jaipur](https://github.com/anicolao/jaipur)
by Alex Nicolaou (GPL-3.0), whose rules engine, event model and market screens
this project started from. The deck and the market idea trace further back to
*Jaipur* by Sébastien Pauchon, published by Space Cowboys. Thank you to both.

---

## LAN / WiFi खेल

The game also runs without internet: the Android app (`android/`) starts a tiny
HTTP server on the phone, and everyone on the same WiFi opens
`http://<phone-ip>:8080` in their browser.

- `src/lib/lan.ts` - the LAN repository (same interface as the Firestore one)
- `scripts/lan-server.mjs` - the same server in Node, for a laptop (`npm run lan`)
- `android/` - the Android app: menu (ऑनलाइन / ऑफ़लाइन), WebView + `LanServer.java`,
  built by `android/build-apk.sh`
- `ios/` - the iOS app (Swift, needs Xcode on a Mac): same menu, WKWebView +
  `LanServer.swift`, see `ios/README.md`

The page notices it is being served by a LAN server (`GET /api/ping`) and swaps
Firebase for the local relay. The engine and the reducer do not change.
