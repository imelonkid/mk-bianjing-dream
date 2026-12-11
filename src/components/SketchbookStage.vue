<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, type CSSProperties } from 'vue';
import {
  BookScene,
  resolveAssetUrl,
  type BookManifest,
  type BookSceneState,
  type CameraPreset,
  type SketchbookStageProps,
} from '../engine';

const props = withDefaults(defineProps<SketchbookStageProps>(), {
  assetBaseUrl: './book',
  initialItemId: 'cover_front',
});

interface ChapterNavItem {
  index: number;
  pillLabel: string;
  kicker: string;
  title: string;
  poem: string;
}

const CHAPTER_SHORT_NAMES = ['晓行', '虹桥', '正店', '暮归'];
const CHAPTER_NUMERALS = ['一', '二', '三', '四'];

const hostRef = ref<HTMLDivElement | null>(null);
const manifest = ref<BookManifest | null>(null);
const isLoading = ref<boolean>(true);
const errorText = ref<string | null>(null);
const webglUnavailable = ref<boolean>(false);

const sceneState = ref<BookSceneState>({
  currentSpread: 0,
  isFlipping: false,
  popupEnabled: true,
  calligraphyEnabled: true,
  autoOrbit: false,
  soundEnabled: false,
  preset: 'cover',
  hoveredCutout: null,
});

let bookScene: BookScene | null = null;

function checkWebGLSupport(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl')),
    );
  } catch {
    return false;
  }
}

const chapters = computed<ChapterNavItem[]>(() => {
  if (!manifest.value) return [];
  const coverItem: ChapterNavItem = {
    index: 0,
    pillLabel: '封面',
    kicker: `00 / 宋韵精装 · ${manifest.value.title}`,
    title: manifest.value.title,
    poem: manifest.value.subtitle ?? '北宋风物交互式立体水彩手账本',
  };

  const spreadItems: ChapterNavItem[] = manifest.value.spreads.map((spread, idx) => {
    const num = idx + 1;
    const shortName = spread.shortLabel ?? CHAPTER_SHORT_NAMES[idx] ?? `卷${num}`;
    const numeral = CHAPTER_NUMERALS[idx] ?? String(num);
    const cutoutCount = spread.cutouts?.length ?? 0;
    const cleanTitle = spread.title.replace(/^跨页\s*\d+\s*·\s*/, '');
    const chapterShortTitle =
      num === 1
        ? '城郊晓行'
        : num === 2
          ? '汴水虹桥'
          : num === 3
            ? '孙羊正店'
            : num === 4
              ? '城门暮归'
              : shortName;

    return {
      index: num,
      pillLabel: `${numeral}·${shortName}`,
      kicker:
        cutoutCount > 0
          ? `0${num} / ${chapterShortTitle} · ${cutoutCount} 处立体纸雕`
          : `0${num} / ${chapterShortTitle}`,
      title: cleanTitle,
      poem: spread.poem,
    };
  });

  return [coverItem, ...spreadItems];
});

const activeChapter = computed<ChapterNavItem | null>(() => {
  return chapters.value[sceneState.value.currentSpread] ?? chapters.value[0] ?? null;
});

const maxSpreadIndex = computed<number>(() => manifest.value?.spreads.length ?? 0);

const tooltipStyle = computed<CSSProperties>(() => {
  const hovered = sceneState.value.hoveredCutout;
  if (!hovered) return {};
  return {
    left: `${Math.round(hovered.screenX)}px`,
    top: `${Math.round(hovered.screenY)}px`,
  };
});

function resolveInitialSpread(data: BookManifest): number {
  if (!props.initialItemId || props.initialItemId === data.cover.id) {
    return 0;
  }
  const foundIdx = data.spreads.findIndex((s) => s.id === props.initialItemId);
  return foundIdx >= 0 ? foundIdx + 1 : 0;
}

function disposeScene() {
  if (bookScene) {
    bookScene.dispose();
    bookScene = null;
  }
}

async function mountBook() {
  disposeScene();
  errorText.value = null;
  isLoading.value = true;

  if (!checkWebGLSupport()) {
    webglUnavailable.value = true;
    isLoading.value = false;
    return;
  }
  webglUnavailable.value = false;

  try {
    const manifestUrl = resolveAssetUrl(props.assetBaseUrl, 'manifest.json');
    const res = await fetch(manifestUrl);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as BookManifest;
    manifest.value = data;

    const container = hostRef.value;
    if (!container) return;

    const initialSpread = resolveInitialSpread(data);
    bookScene = new BookScene({
      container,
      manifest: data,
      assetBaseUrl: props.assetBaseUrl,
      initialSpread,
      onStateChange: (next) => {
        sceneState.value = next;
      },
    });
    sceneState.value = bookScene.getState();
  } catch (err) {
    errorText.value = `无法加载手账本清单：${err instanceof Error ? err.message : String(err)}`;
  } finally {
    isLoading.value = false;
  }
}

function goToSpread(index: number) {
  bookScene?.goToSpread(index);
}

function prevSpread() {
  bookScene?.prevSpread();
}

function nextSpread() {
  bookScene?.nextSpread();
}

function selectCameraPreset(preset: CameraPreset) {
  if (!bookScene) return;
  if (sceneState.value.autoOrbit) {
    bookScene.setAutoOrbit(false);
  }
  bookScene.setCameraPreset(preset);
}

function toggleAutoOrbit() {
  bookScene?.setAutoOrbit(!sceneState.value.autoOrbit);
}

function togglePopup() {
  bookScene?.setPopupEnabled(!sceneState.value.popupEnabled);
}

function toggleCalligraphy() {
  bookScene?.setCalligraphyEnabled(!sceneState.value.calligraphyEnabled);
}

function toggleSound() {
  bookScene?.setSoundEnabled(!sceneState.value.soundEnabled);
}

function handleKeyDown(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null;
  if (
    target &&
    (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
  ) {
    return;
  }
  if (event.key === 'ArrowRight') {
    event.preventDefault();
    nextSpread();
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault();
    prevSpread();
  }
}

watch(
  () => props.assetBaseUrl,
  () => {
    void mountBook();
  },
);

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown);
  void mountBook();
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeyDown);
  disposeScene();
});
</script>

<template>
  <section class="sketchbook-stage" aria-label="汴京遗梦 3D 立体水彩手账本舞台">
    <div ref="hostRef" class="stage-canvas-host" />

    <!-- Top-left Editorial Chapter Header -->
    <header v-if="activeChapter && !webglUnavailable && !errorText" class="stage-editorial">
      <div class="editorial-kicker">{{ activeChapter.kicker }}</div>
      <h1 class="editorial-title">{{ activeChapter.title }}</h1>
      <p class="editorial-poem">{{ activeChapter.poem }}</p>
    </header>

    <!-- Subtle interaction cue -->
    <div v-if="manifest && !webglUnavailable && !errorText" class="stage-hint">
      拖拽 360° 赏鉴 · 滚轮缩放 · ← / → 翻页
    </div>

    <!-- Hovered 3D Cutout Floating Paper-Tag Tooltip -->
    <div
      v-if="sceneState.hoveredCutout"
      class="cutout-tooltip"
      :style="tooltipStyle"
      role="status"
      aria-live="polite"
    >
      <span class="cutout-tooltip-dot" aria-hidden="true" />
      <span class="cutout-tooltip-name">{{ sceneState.hoveredCutout.name }}</span>
      <span v-if="sceneState.hoveredCutout.subtitle" class="cutout-tooltip-sub">
        · {{ sceneState.hoveredCutout.subtitle }}
      </span>
    </div>

    <!-- Loading / Error / WebGL Fallback Overlay -->
    <div
      v-if="webglUnavailable || errorText || isLoading"
      class="stage-overlay"
      :class="{ 'is-blocking': webglUnavailable || Boolean(errorText) }"
    >
      <div class="stage-card">
        <template v-if="webglUnavailable">
          <h2 class="stage-card-title is-error">当前浏览器不支持 WebGL 3D 渲染</h2>
          <p class="stage-card-desc">
            《汴京遗梦》需要 WebGL 支持以呈现立体纸艺书页与光影效果。请启用硬件加速或换用新版 Chrome、Safari、Edge 或 Firefox 打开。
          </p>
        </template>
        <template v-else-if="errorText">
          <h2 class="stage-card-title is-error">画卷未能展开</h2>
          <p class="stage-card-desc">{{ errorText }}</p>
        </template>
        <template v-else>
          <h2 class="stage-card-title">正在展开《汴京遗梦》</h2>
          <p class="stage-card-desc">正在载入冷压水彩书页与立体纸雕…</p>
        </template>
      </div>
    </div>

    <!-- Bottom Frosted Warm-Paper Floating Toolbar -->
    <div v-if="manifest && !webglUnavailable && !errorText" class="stage-toolbar-wrap">
      <div class="stage-toolbar" role="toolbar" aria-label="手账本交互控制栏">
        <!-- Page Step & Chapter Pills -->
        <div class="toolbar-group" aria-label="翻页与篇章切换">
          <button
            type="button"
            class="tool-btn tool-btn-step"
            :disabled="sceneState.currentSpread <= 0 || sceneState.isFlipping"
            @click="prevSpread"
          >
            上一页
          </button>

          <button
            v-for="chapter in chapters"
            :key="chapter.index"
            type="button"
            class="tool-btn"
            :class="{ 'is-active': sceneState.currentSpread === chapter.index }"
            :disabled="sceneState.isFlipping && sceneState.currentSpread !== chapter.index"
            @click="goToSpread(chapter.index)"
          >
            {{ chapter.pillLabel }}
          </button>

          <button
            type="button"
            class="tool-btn tool-btn-step"
            :disabled="sceneState.currentSpread >= maxSpreadIndex || sceneState.isFlipping"
            @click="nextSpread"
          >
            下一页
          </button>
        </div>

        <span class="toolbar-divider" aria-hidden="true" />

        <!-- Camera Presets & Auto Orbit -->
        <div class="toolbar-group" aria-label="摄影机视角">
          <button
            type="button"
            class="tool-btn"
            :class="{ 'is-active': !sceneState.autoOrbit && sceneState.preset === 'diorama' }"
            @click="selectCameraPreset('diorama')"
          >
            立体视角
          </button>
          <button
            type="button"
            class="tool-btn"
            :class="{ 'is-active': !sceneState.autoOrbit && sceneState.preset === 'rear' }"
            @click="selectCameraPreset('rear')"
          >
            绕后看纸艺
          </button>
          <button
            type="button"
            class="tool-btn"
            :class="{ 'is-active': !sceneState.autoOrbit && sceneState.preset === 'top' }"
            @click="selectCameraPreset('top')"
          >
            俯视赏画
          </button>
          <button
            type="button"
            class="tool-btn"
            :class="{ 'is-toggle-on': sceneState.autoOrbit }"
            :aria-pressed="sceneState.autoOrbit"
            @click="toggleAutoOrbit"
          >
            自动巡游
          </button>
        </div>

        <span class="toolbar-divider" aria-hidden="true" />

        <!-- Paper Craft Toggles -->
        <div class="toolbar-group" aria-label="纸艺与书画开关">
          <button
            type="button"
            class="tool-btn"
            :class="{ 'is-toggle-on': sceneState.popupEnabled }"
            :aria-pressed="sceneState.popupEnabled"
            @click="togglePopup"
          >
            立体弹起
          </button>
          <button
            type="button"
            class="tool-btn"
            :class="{ 'is-toggle-on': sceneState.calligraphyEnabled }"
            :aria-pressed="sceneState.calligraphyEnabled"
            @click="toggleCalligraphy"
          >
            题诗开关
          </button>
          <button
            type="button"
            class="tool-btn"
            :class="{ 'is-toggle-on': sceneState.soundEnabled }"
            :aria-pressed="sceneState.soundEnabled"
            @click="toggleSound"
          >
            纸声
          </button>
        </div>
      </div>
    </div>
  </section>
</template>
