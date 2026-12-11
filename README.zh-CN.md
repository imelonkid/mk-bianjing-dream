<div align="center">

# 汴京遗梦 · Dream of Bianjing

**一部以北宋风物与《清明上河图》水彩手账美学为灵感的开源 3D 立体纸艺交互手账本，基于 Three.js、Vue 3 与 TypeScript 打造。**

<p>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-a64332.svg?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Three.js-0.174-2d3c4b.svg?style=flat-square" alt="Three.js" />
  <img src="https://img.shields.io/badge/Vue-3.5-4f6f5a.svg?style=flat-square" alt="Vue 3" />
  <img src="https://img.shields.io/badge/TypeScript-strict-3178c6.svg?style=flat-square" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-6-646cff.svg?style=flat-square" alt="Vite" />
</p>

<p>
  <a href="./README.md">English</a> &nbsp;|&nbsp; <strong>简体中文</strong>
</p>

<br />

<img src="./docs/screenshots/03-rainbow-bridge.png" alt="汴京遗梦 — 汴水虹桥 3D 立体跨页" width="100%" />

*跨页二 · 汴水虹桥飞跨书脊中缝，手绘水彩纸雕逐层立起，并向冷压纸面投下真实剪影柔光投影。*

</div>

---

## 实机渲染画廊

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/01-cover.png" alt="宋风靛青亚麻精装封面" width="100%" />
      <br />
      <sub><strong>精装封面 · 宋风靛青亚麻布面</strong><br />靛青织纹硬壳封面、手撕毛边题签（《汴京遗梦》）、朱红丝带书签与可点击索引纸签。</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/02-dawn-suburbs.png" alt="跨页一 · 城郊晓行与汴河入城" width="100%" />
      <br />
      <sub><strong>跨页一 · 城郊晓行与汴河入城</strong><br />岸边垂柳、青瓦村舍、晓行商旅、河畔茶亭与汴河乌篷五处水彩纸雕错落弹起。</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/04-rear-papercraft.png" alt="绕后看纸艺视角" width="100%" />
      <br />
      <sub><strong>真实纸艺结构 · 绕后 3/4 细观视角</strong><br />300gsm 暖象牙色哑光卡纸背面与三角铰链折叠纸质支撑条，翻页时随立片同步折平。</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/05-sunyang-tavern.png" alt="跨页三 · 孙羊正店与繁华市井" width="100%" />
      <br />
      <sub><strong>跨页三 · 孙羊正店与繁华市井</strong><br />重楼正店、镂空竹扎彩楼欢门、街口古槐与临街铺面重现北宋繁华烟火。</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/screenshots/06-city-gate.png" alt="跨页四 · 城门暮色与驼队出关" width="100%" />
      <br />
      <sub><strong>跨页四 · 城门暮色与驼队出关</strong><br />重檐城楼、穿缝而出的西域驼队、城濠石桥与暮色暖灯小摊层次分明。</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/screenshots/07-cutouts-sheet.png" alt="20 处模切白边水彩纸雕总览" width="100%" />
      <br />
      <sub><strong>全部 20 处手剪模切水彩纸雕</strong><br />精准洋红抠图与去溢色处理，配以 12px 暖白冷压卡纸模切描边。</sub>
    </td>
  </tr>
</table>

---

## 纸艺细节与核心特性

- **真实立体纸艺结构（`PopupCutout.ts`）** — 全部 20 处手绘水彩立片均包含冷压水彩正面、300gsm 卡纸厚度边芯、与轮廓完全吻合的暖象牙色哑光卡纸背面，以及 1–2 根基于精确三角运动学计算的铰链纸质支撑条（Paper Struts），随翻页自动折平与立起，零穿模零悬浮。
- **真实剪影轮廓投影** — 通过自定义透明通道 `MeshDepthMaterial`，在温暖博物馆摄影棚灯光下投射出柳丝、虹桥、重檐与驼队的真实剪影软阴影，告别生硬矩形黑影。
- **柔性曲面书页与三层编排（`BookRig.ts`）** — `32 × 14` 高细分书页自然呈现书槽微弧，翻页过程具备柔性 S 形卷曲动画；前景、中景、远景三层纸雕按时序先收拢、再翻页、再弹性弹起。
- **实体装帧与书签细节** — 靛青亚麻精装硬壳（`#2B3946` 程序化织纹）、圆弧书脊、随页码动态增减的左右书页厚度块、燕尾朱红丝带书签，以及书口右侧 4 枚可点击宋色索引纸签（`晓行` / `虹桥` / `正店` / `暮归`）。
- **宋画正片叠底题跋** — 选用开源马善政毛笔楷书（SIL OFL 1.1）竖排右起排版，以 Multiply 正片叠底合成让纸纹自然透出墨痕，并支持实时切换「题诗开关」。
- **零外部音频的程序化纸声（`SoundEngine.ts`）** — 使用 Web Audio API 实时合成水彩纸翻页摩挲声与卡纸弹起轻响，无需加载外部 MP3。
- **即插即用的 Vue 3 组件封装** — Vite 采用 `base: './'` 相对路径构建，核心舞台组件 `<SketchbookStage :asset-base-url="..." />` 可独立部署或直接嵌入任意 Vue 3 项目。

---

## 四卷篇章与宋画题诗

| 篇章 | 标识 | 标题 | 题诗 | 立体纸雕（每跨页 5 处） |
| --- | --- | --- | --- | --- |
| **封面** | `cover_front` | 精装正面封面 · 宋风靛青亚麻布面 | 汴京遗梦 | 靛青亚麻硬壳、毛边题签、丝带书签与索引纸签 |
| **卷一** | `spread_01_dawn_suburbs` | 城郊晓行与汴河入城 | 沾衣欲湿杏花雨，吹面不寒杨柳风 | 岸边垂柳、汴郊村舍、晓行商旅、河畔茶亭、汴河乌篷 |
| **卷二** | `spread_02_rainbow_bridge` | 汴水虹桥与舟车辐辏 | 烟柳画桥，风帘翠幕，参差十万人家 | 桥头茶肆、河岸老柳、汴水虹桥、放桅漕船、码头货摊 |
| **卷三** | `spread_03_sunyang_tavern` | 孙羊正店与繁华市井 | 且将新火试新茶，诗酒趁年华 | 街口古槐、临街铺面、市井行人、孙羊正店、彩楼欢门 |
| **卷四** | `spread_04_city_gate_caravan` | 城门暮色与驼队出关 | 斜阳古道柳依依，晚市归人踏月迟 | 汴京城楼、西域驼队、护城垂柳、城濠石桥、暮市灯摊 |

---

## 快速开始

确保本地已安装 **Node.js 20+** 与 **pnpm**：

```bash
git clone https://github.com/imelonkid/mk-bianjing-dream.git
cd mk-bianjing-dream
pnpm install
pnpm dev
```

运行单元测试、严格 TypeScript 类型检查与生产构建：

```bash
pnpm test
pnpm typecheck
pnpm build
pnpm preview
```

---

## 交互控制与快捷键

| 功能 | 操作方式 |
| --- | --- |
| **翻页与跳章** | 点击底部「上一页 / 下一页」、章节胶囊、键盘 `← / →` 方向键，或直接点击 3D 封面 / 书口索引纸签 |
| **360° 自由赏鉴** | 鼠标左键拖拽任意旋转（可绕至书后细观卡纸结构），滚轮平滑缩放 |
| **摄影机预设** | `立体视角`（3/4 立体书）、`绕后看纸艺`（书后卡纸与支撑条）、`俯视赏画`（平展全卷）、`自动巡游`（缓速环绕） |
| **工艺开关** | `立体弹起`（纸雕收起/立起）、`题诗开关`（书法题跋显隐）、`纸声`（程序化纸张音效） |
| **纸雕注记** | 鼠标悬停于任意立体纸雕时触发轻微纸片浮起并展示中文名称与短注 |

---

## 作为 Vue 3 组件嵌入

`SketchbookStage.vue` 会根据 `assetBaseUrl` 属性（默认 `'./book'`）自动解析 `manifest.json` 与全部贴图路径，方便集成至任意静态子路径或宿主网站：

```vue
<script setup lang="ts">
import SketchbookStage from './components/SketchbookStage.vue';
</script>

<template>
  <SketchbookStage asset-base-url="./book" />
</template>
```

---

## 视觉资产生产流水线

仓库内置完整可复现的 Python 3（`Pillow` + `NumPy`）资产脚本，可由 `assets-source/` 重新生成全部书法图层、合成跨页、无字底图与模切纸雕：

```bash
# 1. 渲染 4× 超采样竖排书法透明图层，并以 Multiply 正片叠底合成封面与四幅跨页
python3 scripts/render_calligraphy.py

# 2. 对洋红底 (#FF00FF) 原始纸雕执行精准抠图、去溢色、添加 12px 暖白卡纸模切描边，
#    同时导出无字底图 WebP 与深灰棋盘格审图联系表
python3 scripts/process_cutouts.py
```

全书元数据、题诗文本以及 20 处纸雕的锚点坐标（`side`、`u`、`v`、`width`、`aspect`、`layer`、`strutCount`）统一声明于 [`public/book/manifest.json`](./public/book/manifest.json)。

---

## 项目目录结构

```text
mk-bianjing-dream/
├── assets-source/               # 原始画稿、纸雕原图、Prompt 档案与开源字体
│   ├── raw/                     # 原始无字水彩扫描底稿（封面 + 4 跨页）
│   ├── cutouts-raw/             # 洋红底 (#FF00FF) 独立纸雕原图（20 张）
│   ├── fonts/                   # 马善政毛笔楷书 TTF 及 SIL OFL 1.1 授权文件
│   ├── brief.json               # 视觉风格指南与资产简报
│   ├── prompts.md               # 提示词档案
│   └── contact_sheet.html       # 本地审图联系表
├── docs/
│   └── screenshots/             # 文档展示用实机 WebGL 渲染截图
├── public/
│   └── book/
│       ├── manifest.json        # 书籍元数据、题诗文本与 20 处立体纸雕配置
│       ├── base/                # 无题字底图 (.webp)，供题诗开关切换
│       ├── pages/               # 正片叠底合成后的封面与跨页 (.webp / .png)
│       ├── calligraphy/         # 独立透明底书法图层 (.png)
│       └── cutouts/             # 模切白边透明纸雕贴图 (.webp / .png)
├── scripts/
│   ├── render_calligraphy.py    # 宋画题跋排版与正片叠底合成脚本
│   └── process_cutouts.py       # 洋红抠图、去溢色、模切白边与联系表生成脚本
└── src/
    ├── components/
    │   └── SketchbookStage.vue  # 可复用 3D 舞台组件与宋风编辑式浮层 UI
    ├── engine/
    │   ├── BookScene.ts         # 摄影棚三点布光、轨道控制、预设视角与射线拾取
    │   ├── BookRig.ts           # 硬壳封面、书脊、柔性翻页、丝带书签与索引纸签
    │   ├── PopupCutout.ts       # 哑光卡纸背面、铰链纸质支撑条与剪影投影
    │   ├── SoundEngine.ts       # Web Audio 程序化纸声合成器
    │   ├── textures.ts          # 程序化纸纹/亚麻纹与透明通道贴图生成器
    │   ├── types.ts             # 清单类型、书本物理尺寸与曲面锚点映射
    │   └── *.test.ts            # Vitest 单元测试（11 项用例）
    ├── styles/
    │   └── main.css             # 暖象牙博物馆背景与磨砂纸感工具栏样式
    ├── App.vue
    └── main.ts
```

---

## 开源协议与字体鸣谢

- **项目与代码**：采用 [MIT License](./LICENSE) 开源（`Copyright (c) 2026 imelonkid`）。
- **书法字体**：马善政毛笔楷书（`assets-source/fonts/MaShanZheng-Regular.ttf`）遵循 **SIL Open Font License 1.1** 协议，详见 [`assets-source/fonts/OFL.txt`](./assets-source/fonts/OFL.txt) 与 [`assets-source/fonts/README.md`](./assets-source/fonts/README.md)。
