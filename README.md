# जोधाणा — Jodhana

दो खिलाड़ियों का व्यापारिक कार्ड खेल, ब्राउज़र में। माल खरीदो, गायों से
बदलो, और प्रतिद्वंद्वी से पहले दो विजय-मुहरें कमाओ।

A two-player trading card game in the browser, with a Hindi interface.

---

## यह क्या है / What this is

This is a Hindi-language reskin of the open-source Jaipur implementation by
Alex Nicolaou (`anicolao/jaipur`, GPL-3.0). **All player-facing text has been
translated to Hindi.** The nine component illustrations that shipped with the
original have been replaced with clean placeholders so you can drop in your
own artwork. See `NOTICE.md` for exactly what changed.

Card names (Diamond, Gold, Silver, Cloth, Spice, Leather, Camel) and all
numerals stay in Latin script by design, so the card labels remain readable
while the surrounding interface is in Devanagari.

## चलाना / Running it

```bash
npm install
cp .env.example .env      # then fill in your Firebase values
npm run dev               # http://127.0.0.1:5185
```

Online two-player rooms need a Firebase project — see
[`FIREBASE-SETUP.md`](FIREBASE-SETUP.md). Without it the page loads but
cannot create or join rooms.

Single-player against the built-in computer opponent still needs Firebase,
because the game state lives in Firestore.

## कला बदलना / Swapping the art

Replace these nine files in `static/components/`. Keep the filenames and keep
them **512 × 512**, WebP (PNG also works if you update nothing else).

| File | Used for |
| --- | --- |
| `diamond.webp` | Diamond cards and tokens |
| `gold.webp` | Gold cards and tokens |
| `silver.webp` | Silver cards and tokens |
| `cloth.webp` | Cloth cards and tokens |
| `spice.webp` | Spice cards and tokens |
| `leather.webp` | Leather cards and tokens |
| `camel.webp` | Camel cards and the herd |
| `seal.webp` | Seal of Excellence |
| `card-back.webp` | Deck back, hidden hands, bonus tokens |

Nothing in the code needs editing — the app loads these by filename through
`src/lib/PieceArt.svelte`.

**Do not use the published Jaipur artwork, logo or card layouts.** Those belong
to the game's publisher. Draw or commission your own, or generate original art.

## टेक्स्ट बदलना / Editing the text

There is no i18n layer: the Hindi strings are inline in the `.svelte` files.

| Where | What |
| --- | --- |
| `src/routes/+page.svelte` | Main table: lobby, market, hand, status messages |
| `src/lib/GameSummary.svelte` | Round and match summaries |
| `src/routes/hand/+page.svelte` | Phone hand controller |
| `src/routes/tt/+page.svelte` | Shared tabletop mode |
| `src/lib/score-summary.ts` | Tie-break sentences |

Devanagari font fallbacks (`Noto Sans/Serif Devanagari`, `Nirmala UI`, `Mangal`)
have been appended to every `font-family` stack. The bundled Latin fonts have no
Devanagari glyphs, so the browser falls through to those.

## प्रकाशन / Publishing on GitHub Pages

`adapter-static` is already configured, and the base path is read from
`PUBLIC_BASE_PATH`:

- Project site (`username.github.io/mol-bhaav`) → `PUBLIC_BASE_PATH=/mol-bhaav`
- User site (`username.github.io`) → leave it empty

Copy `deploy-pages.yml.example` to `.github/workflows/deploy-pages.yml` for a
minimal npm-based build. The repo's original `ci-and-deploy.yml` expects Nix and
Bun and runs the full Playwright suite; either set that up or use the simple one.

**Also add your Pages domain to Firebase** (Authentication → Settings →
Authorized domains), or anonymous sign-in will be rejected on the live site.

## बदलना आसान है / Where to customise

तीन जगहें, बस। Everything a designer or translator needs is in three places:

| क्या बदलना है / What | कहाँ / Where |
| --- | --- |
| रंग, फ़ॉन्ट, कोना, छाया | **`src/theme.css`** — एक ही फ़ाइल में सारे `--variables` |
| खेल का नाम, मुहर का नाम, माल के नाम, बॉट के नाम | **`src/lib/config.ts`** |
| कार्ड की तस्वीरें | **`static/components/`** — नौ WebP फ़ाइलें, नाम वही रखें |

`src/theme.css` is imported once in `src/routes/+layout.svelte`, so every page
inherits it. Change `--indigo` and the whole game shifts colour; change
`--font-body` and the typography changes everywhere. Nothing else needs editing.

`src/lib/config.ts` holds `GAME_TITLE`, `GAME_TAGLINE`, `SEAL.name`,
`SEAL.plural`, `BOT_LABELS` and `CARD_LABELS`. Rename the seal or a good there
and every screen, log line and screen-reader label follows automatically —
`cardLabel()` reads from it.

**Never rename the ids** (`diamond`, `gold`, `silver`, `cloth`, `spice`,
`leather`, `camel`) in `CARD_LABELS`, or the `value` attributes on the bot
options. Those strings are the data model and the rules engine keys off them.
Change only the right-hand side.

### Typography

Devanagari comes from `@fontsource/mukta` (body) and
`@fontsource/tiro-devanagari-hindi` (headings), installed as dependencies and
imported in `+layout.svelte`. To swap them, change `--font-body` and
`--font-display` in `theme.css` and add the matching `@fontsource` import.

## लाइसेंस / Licence

GPL-3.0-only, inherited from the upstream project. If you publish this, it must
stay GPL-3.0 and the source must stay available. See `NOTICE.md`.

"Jaipur" is a trademark of the board game's publisher. This project is not
affiliated with or endorsed by them, and ships no publisher artwork.
