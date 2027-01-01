---
name: campus-atlas-design
description: The visual identity of the campus heatmap app, a game-style campus newspaper. Use for any UI, map style, colour, typography or animation work.
---

# The Campus Chronicle

The app is a campus newspaper, like the in-game papers that spin onto the screen. This replaces the earlier survey-map theme.

## Tokens
- Newsprint `#E8DFC8` (dim `#D9CFB6` in dark mode), ink `#1D1A15`, faded ink `#4F483C`, stamp red `#8F2418`, wooden desk `#3A2B20`.
- Fonts via `next/font/google`: UnifrakturMaguntia (masthead only), Playfair Display (headlines), Old Standard TT (body).

## Signature elements
- The page is a sheet of paper on a desk, and spins in when opened.
- Headlines change with the data ("Canteen overrun at lunch!").
- Crowds are halftone dots: heavier dots mean more people, with a word label too.
- Status messages land as rubber stamps.
- Features read as classified ads, privacy as a public notice.

## Rules
- Columns on desktop, one column on phones with the headline and map first.
- Square corners, ink rules and double rules. No gradient buttons, glass or soft cards.
- On the live map, recolour MapLibre to newsprint and ink, and keep attribution visible.
- Text contrast at least 4.5:1, touch targets at least 44px, honour `prefers-reduced-motion`.
