# NOTICE — attribution and changes

## Upstream work

This project is a modified version of **anicolao/jaipur** by Alex Nicolaou,
licensed under the GNU General Public License v3.0.

- Upstream source: https://github.com/anicolao/jaipur
- Upstream licence: GPL-3.0 (see `LICENSE`)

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
`rename_and_art.py` in this repo's history — plain shapes and text, no third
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
