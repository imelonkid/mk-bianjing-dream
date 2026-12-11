export interface PageTexturePaths {
  webp: string;
  png: string;
}

export interface CutoutMeta {
  id: string;
  name: string;
  subtitle?: string;
  side: 'left' | 'right' | 'center';
  /** Normalized horizontal coordinate across the full 2-page spread [0..1]. */
  u: number;
  /** Normalized vertical coordinate from top to bottom of the spread [0..1]. */
  v: number;
  /** World-space width of the cutout standee in book units (open spread is 6.4 × 3.6). */
  width: number;
  /** Optional explicit world-space height; falls back to width / aspect or texture aspect. */
  height?: number;
  /** Optional aspect ratio (width / height) of the cutout artwork. */
  aspect?: number;
  /** Depth choreography layer: 1 = background, 2 = midground, 3 = foreground. */
  layer: 1 | 2 | 3;
  /** Gentle backward lean in degrees when fully standing (default 4°). */
  tiltDeg?: number;
  /** Number of rear hinged cardstock paper struts (1 or 2). */
  strutCount?: 1 | 2;
  png: string;
  webp: string;
}

export interface BookSheetEntry {
  id: string;
  title: string;
  poem: string;
  width: number;
  height: number;
  page: PageTexturePaths;
  /** Optional clean no-calligraphy spread WebP for toggling calligraphy on/off. */
  baseImage?: string;
  calligraphy: string;
}

export type CoverEntry = BookSheetEntry;

export interface SpreadEntry extends BookSheetEntry {
  index: number;
  /** Optional short 2-char label for the side index tab (e.g. 晓行, 虹桥). */
  shortLabel?: string;
  /** Die-cut pop-up paper craft cutouts mounted on this spread. */
  cutouts?: CutoutMeta[];
}

/** Backward-compatible alias for SpreadEntry. */
export type SpreadMeta = SpreadEntry;

export interface BookManifest {
  version: number;
  id: string;
  title: string;
  subtitle?: string;
  cover: CoverEntry;
  spreads: SpreadEntry[];
}

export type CameraPreset = 'cover' | 'diorama' | 'rear' | 'top';

export interface HoveredCutoutInfo {
  id: string;
  name: string;
  subtitle?: string;
  screenX: number;
  screenY: number;
}

export interface BookSceneState {
  /** 0 = closed hardcover, 1..N = open spread index. */
  currentSpread: number;
  isFlipping: boolean;
  popupEnabled: boolean;
  calligraphyEnabled: boolean;
  autoOrbit: boolean;
  soundEnabled: boolean;
  preset: CameraPreset;
  hoveredCutout: HoveredCutoutInfo | null;
}

export interface BookSceneOptions {
  container: HTMLElement;
  manifest: BookManifest;
  assetBaseUrl?: string;
  initialSpread?: number;
  onStateChange?: (state: BookSceneState) => void;
}

export interface SketchbookStageProps {
  assetBaseUrl?: string;
  initialItemId?: string;
}

/**
 * Physical dimensions (in Three.js world units) of the open 16:9 sketchbook.
 * Open 2-page spread: 6.40 × 3.60 (exact 16:9).
 */
export const BOOK_METRICS = {
  pageWidth: 3.2,
  pageHeight: 3.6,
  spreadWidth: 6.4,
  coverWidth: 3.34,
  coverHeight: 3.74,
  coverThickness: 0.068,
  pageBlockThickness: 0.24,
  spineRadius: 0.16,
  pageCurveArch: 0.082,
  pageGutterDip: 0.044,
} as const;

export interface PageAnchorPoint {
  x: number;
  y: number;
  z: number;
  /** Normalized distance from spine [0..1] on the corresponding page half. */
  pageT: number;
}

/**
 * Computes the physical curved page surface elevation (local Y above the page
 * block base) at horizontal coordinate x ∈ [-pageWidth, +pageWidth].
 * Shared by the page mesh vertex deformation and every PopupCutout anchor so
 * cutouts and paper struts sit flush on the paper with zero floating or clipping.
 */
export function computePageSurfaceY(
  x: number,
  stackBaseY: number,
  pageWidth: number = BOOK_METRICS.pageWidth,
): number {
  const absX = Math.min(Math.abs(x), pageWidth);
  const t = pageWidth > 0 ? absX / pageWidth : 0;
  const arch = Math.sin(t * Math.PI) * BOOK_METRICS.pageCurveArch * (1 - 0.32 * t);
  const gutterDip = BOOK_METRICS.pageGutterDip * Math.exp(-t * 8.5);
  return stackBaseY + arch - gutterDip;
}

/**
 * Maps a cutout's normalized spread coordinates (u ∈ [0..1], v ∈ [0..1])
 * into world-space book coordinates (x, y, z) sitting flush on the curved page.
 */
export function mapCutoutAnchorToPage(
  cutout: Pick<CutoutMeta, 'side' | 'u' | 'v'>,
  leftStackTopY: number,
  rightStackTopY: number,
): PageAnchorPoint {
  const clampedU = Math.max(0.02, Math.min(0.98, cutout.u));
  const clampedV = Math.max(0.04, Math.min(0.96, cutout.v));

  let x = (clampedU - 0.5) * BOOK_METRICS.spreadWidth;
  if (cutout.side === 'center') {
    x = (clampedU - 0.5) * BOOK_METRICS.spreadWidth;
  }

  const z = (clampedV - 0.5) * BOOK_METRICS.pageHeight;

  let stackBaseY: number;
  if (cutout.side === 'center' || Math.abs(x) < 0.05) {
    stackBaseY = (leftStackTopY + rightStackTopY) * 0.5;
  } else if (x < 0) {
    stackBaseY = leftStackTopY;
  } else {
    stackBaseY = rightStackTopY;
  }

  const y = computePageSurfaceY(x, stackBaseY, BOOK_METRICS.pageWidth);
  const pageT = Math.min(1, Math.abs(x) / BOOK_METRICS.pageWidth);

  return { x, y, z, pageT };
}

/**
 * Safely joins a configurable asset base URL (relative or absolute) with a
 * manifest-relative path while preserving `./` relative resolution.
 */
export function resolveAssetUrl(baseUrl: string, relativePath: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanPath = relativePath.replace(/^\/+/, '');
  if (!cleanBase) {
    return `./${cleanPath}`;
  }
  return `${cleanBase}/${cleanPath}`;
}
