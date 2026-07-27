# Mkrate brand (mobile subset)

Shared visual identity for **Mkrate Mobile**, part of the Mkrate family (Mkrate
Desktop, Mkrate Relay, Mkrate Mobile). This remains the canonical
**documentation asset subset**. The disposable M1 lab includes unapproved Expo
template images solely to exercise native generation; it has no product asset
pipeline or approved packaged icon. The `mkrate-icon-square.svg` here is the
app-icon *source* for a future production client, not the lab's built icon.

The canonical brand sources, full guidelines, palette, license/font notes, and the
authoritative asset manifest with SHA-256 checksums live in the **Mkrate Desktop**
repository under `docs/brand/` (`mkrtc/mkrate`). Keep this subset in sync with that
source; do not fork the palette or geometry here.

## Assets

| File | Use |
|---|---|
| `mkrate-mark.svg` | Full-color five-node "M" orchestration-graph mark |
| `mkrate-mark-mono-light.svg` | White mark for dark backgrounds |
| `mkrate-mark-mono-dark.svg` | Ink mark for light backgrounds |
| `mkrate-wordmark.svg` | Logotype "mkrate" (live Inter SemiBold text — docs only) |
| `mkrate-lockup-horizontal.svg` | Mark + wordmark primary lockup |
| `mkrate-icon-square.svg` | App-icon source (ink squircle, white mark, violet hub) — no text |

## Palette (essentials)

| Token | Hex | Role |
|---|---|---|
| Ink 950 | `#0A0F1F` | Dark neutral / app-icon background / wordmark on light |
| Signal Blue 600 | `#2452FF` | Primary brand color, mark strokes/nodes |
| Node Violet 500 | `#7C5CFF` | The mark's center hub node only |
| White | `#FFFFFF` | Mark/wordmark on dark backgrounds / app-icon foreground |

## Typography

The wordmark/lockup use **Inter SemiBold** (SIL OFL 1.1); no font file is embedded
or vendored. The app-icon source is intentionally text-free.

## License

Brand assets are covered by this repository's [`LICENSE`](../../LICENSE) (Apache-2.0)
and [`NOTICE`](../../NOTICE). Inter is licensed separately under the SIL OFL 1.1.
“Craft”/“Craft Agents” marks belong to their respective owners.
