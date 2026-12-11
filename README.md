<div align="center">

# Dream of Bianjing · 汴京遗梦

**A Northern Song-dynasty 3D interactive paper-craft pop-up sketchbook built with Three.js, Vue 3, and TypeScript — inspired by *Along the River During the Qingming Festival*.**

<p>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-a64332.svg?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Three.js-0.174-2d3c4b.svg?style=flat-square" alt="Three.js" />
  <img src="https://img.shields.io/badge/Vue-3.5-4f6f5a.svg?style=flat-square" alt="Vue 3" />
  <img src="https://img.shields.io/badge/TypeScript-strict-3178c6.svg?style=flat-square" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-6-646cff.svg?style=flat-square" alt="Vite" />
</p>

<p>
  <strong>English</strong> &nbsp;|&nbsp; <a href="./README.zh-CN.md">简体中文</a>
</p>

<br />

<img src="./docs/screenshots/03-rainbow-bridge.png" alt="Dream of Bianjing — Rainbow Bridge 3D Pop-up Spread" width="100%" />

*Chapter II · Rainbow Bridge spanning the open book spine with die-cut watercolor pop-ups and real contoured silhouette shadows.*

</div>

---

## Visual Showcase

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/01-cover.png" alt="Song Indigo Linen Hardcover" width="100%" />
      <br />
      <sub><strong>Hardcover · Song Indigo Linen</strong><br />Woven linen bookcloth, deckle-edged title slip (<em>汴京遗梦</em>), vermilion silk ribbon &amp; clickable index tabs.</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/02-dawn-suburbs.png" alt="Chapter I — Dawn in the Suburbs" width="100%" />
      <br />
      <sub><strong>Chapter I · Dawn in the Suburbs</strong><br />Weeping willows, timber cottages, donkey caravan, tea pavilion &amp; Bian River boats rising from cold-press paper.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/04-rear-papercraft.png" alt="Rear Paper Craft Inspection View" width="100%" />
      <br />
      <sub><strong>Real Paper Craft · Rear 3/4 Inspection</strong><br />300gsm matte warm-ivory cardstock backs &amp; trigonometrically hinged paper struts that fold flat on every turn.</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/05-sunyang-tavern.png" alt="Chapter III — Sunyang Tavern" width="100%" />
      <br />
      <sub><strong>Chapter III · Sunyang Tavern</strong><br />Two-story wine tavern, open bamboo ceremonial archway (<em>Cai Lou Huan Men</em>), scholar tree &amp; bustling market street.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/06-city-gate.png" alt="Chapter IV — City Gate at Dusk" width="100%" />
      <br />
      <sub><strong>Chapter IV · City Gate &amp; Camel Caravan</strong><br />Double-eaved watchtower, four-camel merchant caravan crossing the center fold, stone bridge &amp; glowing dusk stall.</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/07-cutouts-sheet.png" alt="20 Die-Cut Watercolor Paper Cutouts" width="100%" />
      <br />
      <sub><strong>20 Hand-Cut Watercolor Cutouts</strong><br />Chroma-keyed, de-spilled, and framed with textured 12px warm-ivory die-cut cardstock borders.</sub>
    </td>
  </tr>
</table>

---

## Craftsmanship & Features

- **Real Paper Craft (`PopupCutout.ts`)** — Every one of the 20 die-cut watercolor standees features a matte cold-press front face, a 300gsm cardstock edge core, a procedural grain warm-ivory cardstock back matching the exact alpha silhouette, and 1–2 hinged rectangular paper struts driven by real-time triangle kinematics so every brace folds flat when turning pages.
- **True Contoured Silhouette Shadows** — Custom `MeshDepthMaterial` with cutout alpha maps ensures directional museum studio lighting casts crisp willow, bridge, tavern, and camel silhouettes onto the open spread — never rectangular box shadows.
- **Flexible Curved Pages & Staggered Choreography (`BookRig.ts`)** — High-subdivision (`32 × 14`) pages rest with a subtle book-gutter bow and turn with an S-curved flexible arc. Three-layer pop-up choreography (`background → midground → foreground`) folds down cleanly before each turn and springs upright upon arrival.
- **Tactile Bookbinding Details** — Deep Song indigo woven linen boards (`#2B3946`), curved spine, dynamic left/right page stacks, a swallowtail vermilion silk ribbon bookmark, and 4 clickable Song-palette paper index tabs (`晓行`, `虹桥`, `正店`, `暮归`).
- **Multiply-Blended Classical Calligraphy** — Vertical right-to-left Song-painting inscriptions set in open-source *Ma Shan Zheng* (SIL OFL 1.1) and composited via true Multiply blending so watercolor paper tooth shows through every ink stroke — toggleable on/off in real time.
- **Zero-Asset Procedural Paper Foley (`SoundEngine.ts`)** — Synthesizes subtle watercolor page-turn whooshes and cardstock pop-up rustles via the Web Audio API with zero external audio files.
- **Drop-In Embeddable Architecture** — Built with Vite `base: './'` and a self-contained `<SketchbookStage :asset-base-url="..." />` Vue 3 component ready to run standalone or embed into any host application.

---

## The Four Chapters & Classical Inscriptions

| Chapter | Spread ID | Title | Classical Inscription | Pop-up Cutouts (5 per spread) |
| --- | --- | --- | --- | --- |
| **Cover** | `cover_front` | Song Indigo Linen Hardcover | 汴京遗梦 | Woven linen cover, deckle title slip, silk ribbon & index tabs |
| **Chapter I** | `spread_01_dawn_suburbs` | Dawn in the Suburbs · 城郊晓行与汴河入城 | 沾衣欲湿杏花雨，吹面不寒杨柳风 | Weeping Willow, Cottages, Donkey Caravan, Tea Pavilion, Riverboats |
| **Chapter II** | `spread_02_rainbow_bridge` | Rainbow Bridge · 汴水虹桥与舟车辐辏 | 烟柳画桥，风帘翠幕，参差十万人家 | Riverside Teahouse, Bank Willow, Rainbow Bridge, Cargo Barge, Dock Stall |
| **Chapter III** | `spread_03_sunyang_tavern` | Sunyang Tavern · 孙羊正店与繁华市井 | 且将新火试新茶，诗酒趁年华 | Old Scholar Tree, Market Shop, Pedestrians, Sunyang Tavern, Bamboo Archway |
| **Chapter IV** | `spread_04_city_gate_caravan` | City Gate at Dusk · 城门暮色与驼队出关 | 斜阳古道柳依依，晚市归人踏月迟 | City Watchtower, Camel Caravan, Moat Willow, Stone Bridge, Lantern Stall |

---

## Quick Start

Requires **Node.js 20+** and **pnpm**:

```bash
git clone https://github.com/imelonkid/mk-bianjing-dream.git
cd mk-bianjing-dream
pnpm install
pnpm dev
```

Run tests, strict TypeScript typecheck, and production build:

```bash
pnpm test
pnpm typecheck
pnpm build
pnpm preview
```

---

## Controls & Shortcuts

| Action | Control |
| --- | --- |
| **Turn Pages** | Bottom `上一页 / 下一页` buttons, chapter pills, keyboard `← / →`, or click the 3D cover / right-edge paper index tabs |
| **Free 360° Orbit** | Left-drag to rotate around and behind the book; scroll wheel to zoom |
| **Camera Presets** | `立体视角` (Diorama 3/4), `绕后看纸艺` (Rear paper-craft view), `俯视赏画` (Editorial flat-lay top view), `自动巡游` (Auto orbit) |
| **Craft Toggles** | `立体弹起` (Pop-up standees on/off), `题诗开关` (Calligraphy on/off), `纸声` (Procedural paper foley on/off) |
| **Cutout Inspection** | Hover any 3D standee to feel a subtle tactile lift and read its floating paper label |

---

## Embedding as a Vue 3 Component

`SketchbookStage.vue` resolves `manifest.json` and all textures relative to its `assetBaseUrl` prop (default `'./book'`), allowing clean integration into any Vue 3 site or subpath:

```vue
<script setup lang="ts">
import SketchbookStage from './components/SketchbookStage.vue';
</script>

<template>
  <SketchbookStage asset-base-url="./book" />
</template>
```

---

## Asset Pipeline

Reproducible Python 3 (`Pillow` + `NumPy`) scripts regenerate all calligraphy layers, Multiply-composited spreads, clean no-calligraphy base WebPs, and die-cut pop-up cutouts from `assets-source/`:

```bash
# 1. Render vertical RTL Song calligraphy layers and Multiply-composite cover & 4 spreads
python3 scripts/render_calligraphy.py

# 2. Chroma-key #FF00FF raw cutouts, de-spill edges, add 12px textured ivory die-cut borders,
#    export clean no-calligraphy base WebPs, and generate the contact sheet
python3 scripts/process_cutouts.py
```

All spread metadata, poem texts, and 20 cutout anchor coordinates (`side`, `u`, `v`, `width`, `aspect`, `layer`, `strutCount`) are declared in [`public/book/manifest.json`](./public/book/manifest.json).

---

## Project Structure

```text
mk-bianjing-dream/
├── assets-source/               # Source illustrations, raw cutouts, prompts & open-source font
│   ├── raw/                     # Clean unpainted-sky watercolor masters (cover + 4 spreads)
│   ├── cutouts-raw/             # Isolated #FF00FF magenta-key source cutouts (20 plates)
│   ├── fonts/                   # Ma Shan Zheng TTF + SIL OFL 1.1 license
│   ├── brief.json               # Art direction & style guide
│   ├── prompts.md               # Prompt archive
│   └── contact_sheet.html       # Local review contact sheet
├── docs/
│   └── screenshots/             # Curated live WebGL screenshots for documentation
├── public/
│   └── book/
│       ├── manifest.json        # Book metadata, poem inscriptions & 20 cutout definitions
│       ├── base/                # Clean no-calligraphy base spreads (.webp)
│       ├── pages/               # Multiply-composited spreads & cover (.webp / .png)
│       ├── calligraphy/         # Transparent RGBA calligraphy layers (.png)
│       └── cutouts/             # Die-cut warm-ivory bordered cutouts (.webp / .png)
├── scripts/
│   ├── render_calligraphy.py    # 4x supersampled calligraphy renderer & Multiply compositor
│   └── process_cutouts.py       # Magenta keyer, de-spill, die-cut border & contact sheet builder
└── src/
    ├── components/
    │   └── SketchbookStage.vue  # Reusable 3D stage + editorial Song HUD
    ├── engine/
    │   ├── BookScene.ts         # Studio lighting, OrbitControls, presets & raycasting
    │   ├── BookRig.ts           # Hardcover, curved spine, flexible pages, ribbon & index tabs
    │   ├── PopupCutout.ts       # Cardstock back, hinged paper struts & silhouette shadows
    │   ├── SoundEngine.ts       # Procedural Web Audio paper foley synthesizer
    │   ├── textures.ts          # Procedural paper/linen grain & alpha-map generators
    │   ├── types.ts             # Manifest types, book metrics & curved-page anchor math
    │   └── *.test.ts            # Vitest unit tests (11 specs)
    ├── styles/
    │   └── main.css             # Warm museum studio & frosted-paper toolbar styles
    ├── App.vue
    └── main.ts
```

---

## License & Attribution

- **Code & Project**: Released under the [MIT License](./LICENSE) (`Copyright (c) 2026 imelonkid`).
- **Calligraphy Typeface**: *Ma Shan Zheng* (`assets-source/fonts/MaShanZheng-Regular.ttf`) is licensed under the **SIL Open Font License 1.1** — see [`assets-source/fonts/OFL.txt`](./assets-source/fonts/OFL.txt) and [`assets-source/fonts/README.md`](./assets-source/fonts/README.md) for full attribution.
