# Amazon Flight

[**Fly it**](https://inquilinekea.github.io/amazon-rainforest-macaw/)

An interactive 3D flight simulator: fly a scarlet macaw (or black kite, or great hornbill) down an Amazon river — rainforest, clay licks, weather, a highway and a river city — with an optional ayahuasca mode. Pure static [Three.js](https://threejs.org) site, no build step.

**Play:** open `index.html` from any static host (e.g. GitHub Pages), click to start.

**AI-assisted work.** The code and this README were written by the Devin coding
agent between 2026-12-13 and 2026-12-25; apart from this disclosure, every commit that
carries content is the agent's. The human contribution was the specification. The third-party
assets are not the agent's work and are credited in
[assets/CREDITS.txt](assets/CREDITS.txt).

## Controls

| Key | Action |
|---|---|
| W/S or ↑/↓ | climb / descend |
| A/D or ←/→ | bank / turn (or drag the mouse) |
| Space | flap hard; take off when perched |
| Shift | slow glide |
| C / X | call the flock / release it |
| L | land on a branch or clay lick / take off |
| 1 / 2 / 3 | scarlet macaw / black kite / hornbill |
| T | ayahuasca mode |
| Z | zen autopilot |
| V | weather (clear, mist, rain, storm) |
| M / H / G | sound / hide UI / graphics quality |

## Running locally

Any static file server works, e.g.:

```bash
python3 -m http.server 8123
# open http://localhost:8123
```

## Credits

Tree scans, foliage, bark and sky: Poly Haven (CC0). Scarlet macaw model derived from a Sketchfab model by s8819296 (CC BY 4.0). Full details in [assets/CREDITS.txt](assets/CREDITS.txt).
