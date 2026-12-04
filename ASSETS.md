# Component artwork

`static/components/` currently holds **placeholders**, not finished art. Each is
a 512 × 512 WebP with a coloured field, a double border and the component name.

Replace them one for one, keeping the filenames:

| File | Used for | Suggested subject |
| --- | --- | --- |
| `diamond.webp` | Diamond cards and tokens | cut stones |
| `gold.webp` | Gold cards and tokens | ingots or coins |
| `silver.webp` | Silver cards and tokens | ingots or a vessel |
| `cloth.webp` | Cloth cards and tokens | folded bolts of fabric |
| `spice.webp` | Spice cards and tokens | chilli, cardamom, cinnamon |
| `leather.webp` | Leather cards and tokens | rolled hides |
| `camel.webp` | Camel cards and herd | a single camel |
| `seal.webp` | Seal of Excellence | a medallion or seal |
| `card-back.webp` | Deck, hidden hands, bonus tokens | a repeating pattern |

Requirements: 512 × 512, square, WebP or PNG, no text baked in if the label is
already drawn by the UI. Keep the file size modest (under ~40 KB each is plenty
for this size).

## Copyright

Do **not** use the published Jaipur component art, logo, ornamental frames or
card layouts. Those belong to Space Cowboys / the game's publisher. Use original
work - drawn, commissioned, photographed by you, or generated.

The upstream repository used OpenAI image generation with a stated art
direction. If you do the same, write down the prompt and date in this file, as
the original author did, so the provenance of every asset is on the record.

`coin.webp` - 512 × 512 coin icon used beside coin counts in Jodhana Bazaar.

`game-bg.webp` - 512 × 512 tiling background used behind the game market.
