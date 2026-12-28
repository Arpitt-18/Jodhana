# NOTICE - attribution and changes

## Upstream work

This project began as a modified version of **anicolao/jaipur** by **Alex
Nicolaou**, licensed under the GNU General Public License v3.0. The event-sourced
game model, the reducer, the repository layer and the original market screens
all come from that work, and the Bazaar was built on top of them. Thank you.

- Upstream source: https://github.com/anicolao/jaipur
- Upstream licence: GPL-3.0 (see `LICENSE`)
- Original game: *Jaipur*, designed by Sébastien Pauchon, published by
  Space Cowboys. No publisher artwork is included.

## What was changed in this version (2026-12-01)

1. **All player-facing text translated to Hindi** (Devanagari), across
   `src/routes/+page.svelte`, `src/routes/hand/+page.svelte`,
   `src/routes/tt/+page.svelte`, `src/lib/GameSummary.svelte`,
   `src/lib/TabletopTokenMarket.svelte`, and the tie-break sentences in
   `src/lib/score-summary.ts`.
2. **All nine component illustrations replaced** in `static/components/` with
   generated placeholders. No upstream or publisher artwork remains.
3. **Renamed** the project to मोल-भाव / Mol-Bhaav: `package.json` name, page
   titles, `static/manifest.webmanifest`, and `src/app.html` (also `lang="hi"`).
4. **Devanagari font fallbacks** appended to every `font-family` stack.
5. Added `.env.example`, `FIREBASE-SETUP.md` and `deploy-pages.yml.example`.

Code identifiers, file names and internal class names that contain "jaipur"
(such as `src/lib/jaipur-rules.ts`) were deliberately **not** renamed, to avoid
churning imports. They are not visible to players.

## The game itself

The rules are those of **Jaipur**, designed by Sébastien Pauchon and published
by Space Cowboys. Game mechanics are not copyrightable, but the published
artwork, logo, rulebook text and trade dress are. This project ships none of
them. "Jaipur" is a trademark of its publisher; this project uses the name
मोल-भाव instead and is not affiliated with or endorsed by them.

## Assets

Every file in `static/components/` is a generated placeholder produced by
`rename_and_art.py` in this repo's history - plain shapes and text, no third
party imagery. Replace them with your own work.

## Test baselines

The upstream repository shipped 96 Playwright screenshot baselines under
`tests/e2e/*/screenshots/` (about 38 MB). They are **not included** in this
copy: every visible string changed, so every baseline is now stale. Regenerate
them on your own machine after the first successful run:

```bash
npm run test:e2e:update-snapshots
```

The `.spec.ts` files and their scenario folders are untouched and still describe
the same behaviour.

---

## Changes after 2026-12-01

### 2026-12-02 - wording and card ids

1. Goods renamed: `बंधेज का कपड़ा` → **बंधेज**, `मथानिया मिर्ची` → **मिर्ची**,
   `चित्तर पत्थर` → **छित्तर**.
2. The camel card was renamed to ghee: the card id `camel` became **`ghee`**
   throughout the rules engine, event payloads, bot search, CSS classes and
   tests. The artwork file is still `static/components/camel.webp`, mapped by
   `artFile()` in `src/lib/config.ts`.
3. The winning line reads **"{name} से राव जोधा प्रसन्न हुए!"**. An earlier
   draft named a living person; it was replaced with Rao Jodha (d. 1489),
   founder of Jodhpur.
4. Seal artwork is inspired by the historic Marwar flag. It is original
   artwork, not a reproduction of any publisher's or institution's emblem.

### 2026-12-04 - Jodhana Bazaar

5. **New game mode** for three to four players, in `src/lib/multi/engine.ts`
   and `src/routes/multi/+page.svelte`. It has its own rules, its own economy
   and its own state machine; it does not import the classic rule module.
6. **Bots removed from the interface.** The "play against the computer" and
   "add computer opponent" controls are gone. The bot modules remain in the
   repository, unused.
7. Two modes are now named in `MODE_NAMES` (`src/lib/config.ts`):
   **जोधाणा** for two players and **जोधाणा बाज़ार** for three or four.
   The manifest, page titles and home screen use these names.

Everything in this section was authored for this project and is released under
the same GPL-3.0 licence.

`game-bg.webp` - 512 × 512 tiling background used behind the game market.

### 2026-12-05 - one game

14. The two-player classic mode was **removed from the application**. Its
    screens, its rules module, its bots and its tabletop routes are gone; the
    app now opens straight into Jodhana Bazaar.
15. Attribution for the original work is kept here and in `README.md`, as the
    GPL-3.0 requires: the codebase derives from `anicolao/jaipur` by Alex
    Nicolaou, and the deck and market idea are inspired by *Jaipur* by Sébastien
    Pauchon (Space Cowboys). No publisher artwork is included.
16. Player-to-player trade offers were removed from the bazaar. Ghee is now the
    only barter, and it trades with the market only.

## Audio

- **Landing music** (`home.mp3`): "Indians singing in Pushkar" (freesound_community,
  freesound.org). Re-encoded to 96 kbps mono for the web.
- **Event clips** (each plays only while its animation runs, faded out over the
  last second):
  - `mela.mp3` - "Indian Nights Stinger" by kaazoom (Pixabay)
  - `lifafa.mp3` - "Dhol Beats" by misterminocha (Pixabay)
  - `mandi.mp3` - "Indian Beats 3" by pankajsethjmt (Pixabay)
  - `chori.mp3` - "Indian Temple Bell" (freesound_community, freesound.org)
  Trimmed to 8 s and re-encoded to 96 kbps mono.
- **Sound effects** (`card`, `ghee`, `coin`, `buzzer`, `win`): synthesised for
  this project by `scripts/make_sounds.py`. No third-party samples.

---

Made with [Sarvam AI](https://sarvam.ai) by [Aankhe](https://aankhepoetry.in)
(aankhepoetry.in).

Built on the shoulders of [anicolao/jaipur](https://github.com/anicolao/jaipur)
by Alex Nicolaou (GPL-3.0), whose rules engine, event model and market screens
this project started from. The deck and the market idea trace further back to
*Jaipur* by Sébastien Pauchon, published by Space Cowboys. Thank you to both.
