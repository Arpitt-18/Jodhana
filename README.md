# जोधाणा - Jodhana

दो खेल, एक बाज़ार। ब्राउज़र में सीधे खेलें, दोस्तों के साथ।

Two games, one bazaar. Play in the browser with your friends.

---

## दो मोड / Two modes

| मोड | खिलाड़ी | यह क्या है |
| --- | --- | --- |
| **जोधाणा** | 2 | क्लासिक व्यापारिक कार्ड खेल - माल खरीदो, बदलो, और प्रतिद्वंद्वी से पहले दो मुहरें जीतो |
| **जोधाणा बाज़ार** | 3–4 | खुला बाज़ार - सिक्के, बदलती कीमतें, और आपसी सौदे |

**Jodhana** is the two-player trading card game: a shared market of
five cards, declining token ladders, and two seals to win the match.

**Jodhana Bazaar** is the three-to-four player market game: everyone starts with
coins, prices rise and fall with how much of each good sits in the bazaar, ghee
pots are barter currency, and players trade directly with each other.

Both modes share one Firebase project and one room-code system, so the same
deployment hosts both.

---

## यह क्या है / What this is

The **Classic** mode began as a Hindi reskin of the open-source Jaipur
implementation by Alex Nicolaou (`anicolao/jaipur`, GPL-3.0). All player-facing
text was translated to Hindi, the nine illustrations were replaced with
placeholders, and the names were changed throughout.

The **Bazaar** mode is new: a different game with its own rules engine, its own
economy and its own screens. It does not share the classic rule module.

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
| `seal.webp` | मुहर जोधा री |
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
| `src/routes/+page.svelte` | Classic: lobby, market, hand, status messages |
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

## बाज़ार के नियम / Bazaar rules, briefly

- **Setup:** 3 players → 24 coins, 3 pots and 2 cards each. 4 players → 18
  coins, 2 pots and 2 cards each. Bazaar opens with 5 cards.
- **Prices:** each good has two prices, भाव and महँगा. Three copies in the
  bazaar make a good cheap; fewer make it dear.
- **Buy:** any number of cards in one action, each at the price shown.
- **Sell:** into the bazaar, at the price shown *before* your cards land, minus
  a two-coin dalal's cut (नमकीन is sold in the open market, no broker needed).
  Your own sale
  moves the price. Half price if the bazaar overflows.
- **Trade:** offer another player cards and pots for a kind you want; they
  accept or decline.
- **Round:** everyone acts once, then the bazaar refills to 10 cards. Sales can
  push it above 10; the cap only governs refills.
- **End:** after a fixed number of rounds, or when the deck runs dry (with a
  40-round safety cap).
- **Score:** coins, plus the market value of the goods still in your hand, plus
  5 for holding the most pots.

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
node scripts/simulate.mjs 500          # 500 games, fixed 12 rounds
node scripts/simulate.mjs 200 deck     # 200 games, deck-exhaustion mode
```
