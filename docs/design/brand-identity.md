# Brand identity

Wealth Tracker's identity is the **A1 "Soft Tonal" mark**, implemented in the app. This page covers the mark, its files, and the use rules. Colours are in [design-system.md](design-system.md). Decisions and open items are in [STATUS.md](STATUS.md).

## Source

- `brand/12-brand-direction-guide.pdf`: the original brand package (Layered Identity, direction 02). It is the reference for palette roles and rules.
- The package logos were traced from a raster board and are not used. A1 keeps their geometry and redraws the strokes as tonal facets.

## The mark

- Two close navy tones (`#0B2D4B`, `#21415A` on light) form the W and T strokes. The second tone creates the texture.
- Champagne cap `#D7AE61` (gold). It is the only gold in the identity.
- Flat fills only. No gradients, bevels, shadows or outlines.
- Works at 16 px as a single-tone variant. Check any change at 16 and 32 px.
- The T is a short slanted stroke, so it reads at large sizes but not at 16 px. Maintainer chose A1 knowing this. An upright-T variant was tried in round 2 and not selected.

## Files (`brand/final/`)

| File                                                           | Use                                                                             |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `logo-a1-soft-tonal.svg`                                       | Primary mark on light surfaces                                                  |
| `logo-a1-on-dark.svg`                                          | Mark on dark surfaces (ivory and `#CBD3D9` pair, same gold)                     |
| `logo-a1-mono-navy.svg`, `logo-a1-mono-ivory.svg`              | Single-colour use (one-colour print, engraving, stamps)                         |
| `lockup-a1-horizontal.svg`, `lockup-a1-horizontal-on-dark.svg` | Mark with outlined WEALTH / TRACKER wordmark (Montserrat 700 / 400). No tagline |
| `app-icon-a1.svg`, `app-icon-a1-maskable.svg`                  | Sources for `public/` icons (ivory mark on midnight tile)                       |

The app itself renders the mark inline from `src/ui/brandMark.ts` and colours it with `--logo-1`, `--logo-2`, `--logo-gold`. The header uses the mark with the live `h1` text, not the lockup.

Generated from the same paths: `public/icon.svg`, `public/icon-maskable.svg`, favicons (16 and 32 px, single tone), apple-touch and Android/PWA PNGs, `favicon.ico`, `manifest.json`.

## Use rules

- Keep the mark flat. Put tonal blocks behind it, not inside it.
- Gold appears only in the cap, in the logo. Never as text on light surfaces (1.9:1 on ivory).
- Don't add a tagline. The package has two conflicting ones; the app and lockups use none.
- Montserrat appears only inside logo artwork, never in the UI.
- Don't recolour the mark outside the palette above; use the mono files instead.
