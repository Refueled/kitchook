# KitchooK! visual identity

## Editorial design preview

The recipe is the subject. The cookbook should feel comfortable to read at arm’s length in a kitchen, while the editor should make a long recipe easy to find, compare and change. Use whitespace and fine dividers to group content. Reserve elevated surfaces for overlays, not every row or label. Give recipes without photographs as much care as recipes with them.

This preview uses local theme overrides on top of `@kitchook/brand`. It does not change the defaults of the published package. Keep the package’s self-hosted font and focus contracts intact.

## Wordmark and type

- Preserve the full **KitchooK!** wordmark, including both capital Ks. Set it in the self-hosted DM Sans Variable face via `--font-wordmark`. Keep the exclamation mark distinct with heavier weight and a warm accent.
- Use a traditional serif stack (Georgia and local fallbacks) for editorial headings, including recipe names. Use a legible sans serif for controls, labels and supporting information. Extra font downloads are not required.
- Let long titles and translated labels wrap. Keep ingredient quantities and cooking instructions easy to scan, without forcing body text into narrow columns on phones.

## Color roles

| Role | Light reference | Use |
| --- | --- | --- |
| Paper | `#faf8f2` | Warm background for the cookbook and studio |
| Ink | `#202f28` | Primary copy and headings |
| Pine | `#174d3b` | Primary actions and links |
| Sage | `#e1ecdf` | Selection or quiet emphasis, paired with ink |
| Apricot | `#f5b989` | Small illustrative accents, not text on light paper |
| Burnt orange | `#a24924` | Warm accent text on light paper |

Adapt foregrounds and fills together in dark mode. Never rely on color alone to convey a warning, selection, unsaved change or publication state. Do not substitute decorative borders or drop shadows for visible keyboard focus.

## Interaction

- Keep touch targets usable, focus visible and forms readable at narrow widths and high zoom. A sticky action bar must not obscure the last field or prevent navigation.
- Use a single coherent focus treatment around composite controls such as search. Preserve keyboard access and focus restoration on dismissal of dialogs and disclosures.
- Honor `prefers-reduced-motion`. Avoid changing the position of a control while it is being activated. Keep navigation, toolbars and other non-recipe controls out of printed recipes.
