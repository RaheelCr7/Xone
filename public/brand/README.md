# Brand assets

Logo files for the XD Resource Portal, taken from the Xpert Digital website on 2026-12-09.

| File | Use | Source |
| --- | --- | --- |
| `logo.svg` | Full-colour wordmark (gradient mark + "Xpert Digital" in `#0C4F75`) for light surfaces. Paths from the footer SVG, recoloured to match `xd-logo-actual.webp`. | https://xpertdigital.co/xd-assets/footer-logo-white.svg, https://xpertdigital.co/slider-images/xd-logo-actual.webp |
| `logo-white.svg` | White wordmark for the dark sidebar and the login hero. | https://xpertdigital.co/xd-assets/footer-logo-white.svg |
| `logo-mark.svg` | The gradient "xd" mark on its own. Also copied to `src/app/icon.svg` (browser tab). | https://xpertdigital.co/favicon.svg |
| `../../src/app/favicon.ico` | 16/32/48 px fallback favicon rasterised from `logo-mark.svg`. | derived |
| `../../src/app/apple-icon.png` | 180 px home-screen icon: the mark on white. | derived |

Palette (CSS variables on xpertdigital.co): background `#f4f8fa`, foreground `#102633`, ink `#061b27`, muted `#60727d`,
line `#dce8ee`, teal `#09a8b8`, green `#73bf43`. Call-to-action gradient `linear-gradient(100deg, #16a9dd, #10b69a)`.
Mark gradient `#0B9BD4 → #05AC90`. Heading and body font: Poppins (already bundled under `public/fonts`).
The portal's `src/app/globals.css` carries these as `--brand-*`, `--primary` and the `sky-*` scale.
