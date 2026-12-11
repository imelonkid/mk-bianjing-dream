# CLAUDE.md — mk-bianjing-dream（《汴京遗梦》）

本项目为面向开源社区的宋风 3D 交互式水彩手账本前端工程与创意资产仓库。

## 边界（强制）

- **职责范围**：`mk-bianjing-dream` 仅负责开源的 3D 交互式手账本前端（`Vue 3 + Vite + TypeScript + Three.js`）、视觉资产与书法合成脚本（`scripts/`）以及原始创意画稿与提示词档案（`assets-source/`）。
- **展陈集成归属**：线上展陈集成、宿主页面嵌入与站点发布归属 `mk-banana-cook`，不在本仓库实现宿主业务逻辑或部署脚本。
- **公开仓库零敏感信息**：本仓库为公开开源仓库，严禁提交任何主机 IP、端口号、内网域名/私有 URL、运维面板入口、凭据、密钥、Token 或内部运维文档。
- **技术与嵌入约束**：
  - 前端采用 `Vue 3 + Vite + TypeScript (strict) + Three.js`，`vite.config.ts` 保持 `base: './'` 相对路径构建，以支持独立运行及任意子路径嵌入。
  - 核心组件 `SketchbookStage.vue` 必须通过 `assetBaseUrl` prop 解析静态书页与书法图层路径，不得硬编码绝对站点域名。
  - 遵循 `melon-baseline` v6 公开仓库基线约定。

## 目录结构

- `src/`：Vue 3 + TypeScript + Three.js 前端源码
  - `src/components/SketchbookStage.vue`：3D 手账本舞台组件（接收 `assetBaseUrl`）
  - `src/engine/types.ts`：清单与渲染引擎类型定义
  - `src/styles/main.css`：宋风纸面与博物馆展陈基础样式
- `public/book/`：运行时静态资源目录
  - `manifest.json`：书本元数据、封面与跨页索引、题诗文本
  - `pages/`：合成后书页贴图（`.webp` / `.png`）
  - `calligraphy/`：独立透明底书法图层（`.png`）
- `assets-source/`：原始未题字画稿（`raw/`）、视觉简报（`brief.json`）、提示词清单（`prompts.md`）、审图联系表（`contact_sheet.html`）与开源字体（`fonts/`）
- `scripts/`：书法渲染与书页合成脚本

## 常用命令

```bash
pnpm install      # 安装依赖
pnpm dev          # 启动本地开发服务器
pnpm typecheck    # TypeScript 类型检查
pnpm build        # 生产构建（输出至 dist/）
pnpm test         # 运行 Vitest 单元测试
```
