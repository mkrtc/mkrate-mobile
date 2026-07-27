# Mkrate brand (mobile subset)

Mkrate Mobile uses the same visual system as Mkrate Desktop. The approved logo is the white **kraken** on the abyss (`#0A0F1F`) rounded-square plate.

The exact synchronized source is [`mkrate-icon-1024.png`](./mkrate-icon-1024.png), SHA-256 `941584a70cef656815c36e6ab48885579f8c428f6847e81edfbf5e7b970b41b6`.

The authoritative brand guidelines and manifest remain in the Mkrate Desktop repository under `docs/brand/`. Do not fork the logo bytes, palette, or derivative rules in mobile.

## Assets

| File | Use |
|---|---|
| `mkrate-icon-1024.png` | Exact approved source raster |
| `mkrate-icon-square.svg` | Self-contained wrapper around the exact source PNG |
| `mkrate-mark.svg` | Full primary app mark |
| `mkrate-mark-mono-light.svg` | White kraken silhouette |
| `mkrate-mark-mono-dark.svg` | Ink kraken silhouette |
| `mkrate-wordmark.svg` | Lowercase `mkrate` wordmark (live Inter text, docs only) |
| `mkrate-lockup-horizontal.svg` | Primary icon + wordmark lockup |

## M1 Expo lab derivatives

The disposable M1 lab now uses approved logo derivatives so physical previews represent Mkrate accurately; this does not make the lab a production app scaffold.

- `assets/icon.png`: opaque 1024×1024 base icon for platform masking.
- `assets/mkrate-icon-square.png`: 256×256 UI-prototype image.
- Android adaptive background: solid `#0A0F1F`.
- Android adaptive foreground/monochrome: derived white kraken only, centered inside the established safe area.
- Splash/favicon assets are deterministic derivatives of the same source.

Private product/runtime status and M1/M2 boundaries are unaffected by the branding update.

## Usage

Do not redraw, trace, recolor, mirror, crop, or simplify the kraken. The PNG source is authoritative. The former five-node “M” graph is retired from Mkrate product identity.

Brand assets are covered by this repository's [`LICENSE`](../../LICENSE) and [`NOTICE`](../../NOTICE). Inter remains separately licensed under SIL OFL 1.1.
