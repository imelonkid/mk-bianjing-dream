import { describe, expect, it } from 'vitest';
import { CAMERA_PRESETS } from './BookScene';
import {
  computeOpenBraceLength,
  computeStrutKinematics,
  findOpaqueStrutAnchor,
} from './PopupCutout';
import {
  BOOK_METRICS,
  computePageSurfaceY,
  mapCutoutAnchorToPage,
  type CameraPreset,
} from './types';

describe('BOOK_METRICS and curved page anchor mapping', () => {
  it('maintains exact 16:9 open spread geometry', () => {
    expect(BOOK_METRICS.spreadWidth / BOOK_METRICS.pageHeight).toBeCloseTo(16 / 9, 5);
    expect(BOOK_METRICS.pageWidth * 2).toBeCloseTo(BOOK_METRICS.spreadWidth, 5);
  });

  it('computes a symmetric curved page surface with spine gutter dip and gentle arch', () => {
    const baseY = 0.2;
    const atSpine = computePageSurfaceY(0, baseY);
    const midLeft = computePageSurfaceY(-BOOK_METRICS.pageWidth * 0.4, baseY);
    const midRight = computePageSurfaceY(BOOK_METRICS.pageWidth * 0.4, baseY);
    const outerEdge = computePageSurfaceY(BOOK_METRICS.pageWidth, baseY);

    expect(midLeft).toBeCloseTo(midRight, 6);
    expect(atSpine).toBeLessThan(baseY);
    expect(midLeft).toBeGreaterThan(baseY);
    expect(outerEdge).toBeCloseTo(baseY, 3);
  });

  it('maps left, center, and right cutout anchors accurately onto the 6.4 × 3.6 spread', () => {
    const leftTopY = 0.16;
    const rightTopY = 0.24;

    const leftAnchor = mapCutoutAnchorToPage({ side: 'left', u: 0.25, v: 0.75 }, leftTopY, rightTopY);
    const centerAnchor = mapCutoutAnchorToPage(
      { side: 'center', u: 0.5, v: 0.64 },
      leftTopY,
      rightTopY,
    );
    const rightAnchor = mapCutoutAnchorToPage(
      { side: 'right', u: 0.75, v: 0.5 },
      leftTopY,
      rightTopY,
    );

    expect(leftAnchor.x).toBeCloseTo(-1.6, 5);
    expect(leftAnchor.z).toBeCloseTo(0.9, 5);
    expect(leftAnchor.y).toBeCloseTo(computePageSurfaceY(-1.6, leftTopY), 5);

    expect(centerAnchor.x).toBeCloseTo(0, 5);
    expect(centerAnchor.y).toBeCloseTo(computePageSurfaceY(0, (leftTopY + rightTopY) * 0.5), 5);

    expect(rightAnchor.x).toBeCloseTo(1.6, 5);
    expect(rightAnchor.z).toBeCloseTo(0, 5);
    expect(rightAnchor.y).toBeCloseTo(computePageSurfaceY(1.6, rightTopY), 5);
  });
});

describe('PopupCutout trigonometric paper-strut kinematics', () => {
  it('preserves exact rigid cardstock brace length and keeps foot flush on page across all angles', () => {
    const maxElevationRad = (85.5 * Math.PI) / 180;
    const attachHeight = 0.68;
    const footBackDist = 0.48;
    const floorY = 0.004;
    const braceLength = computeOpenBraceLength(maxElevationRad, attachHeight, footBackDist);

    for (const frac of [0, 0.15, 0.35, 0.6, 0.85, 1.0]) {
      const k = computeStrutKinematics({
        elevationRad: maxElevationRad * frac,
        attachHeight,
        braceLength,
        floorY,
      });

      // Foot B stays strictly flush on the page surface (zero floating, zero clipping)
      expect(k.yB).toBeCloseTo(floorY, 6);
      // Attachment A never drops below floorY
      expect(k.yA).toBeGreaterThanOrEqual(floorY - 1e-6);
      // Foot B is always behind attachment A (-Z direction)
      expect(k.zB).toBeLessThan(k.zA);
      // Rigid cardstock length invariance: |AB| === braceLength
      const actualLen = Math.hypot(k.yA - k.yB, k.zA - k.zB);
      expect(actualLen).toBeCloseTo(braceLength, 5);
    }
  });

  it('folds completely flat onto the page when elevationRad = 0', () => {
    const maxElevationRad = (85 * Math.PI) / 180;
    const attachHeight = 0.6;
    const braceLength = computeOpenBraceLength(maxElevationRad, attachHeight, 0.44);

    const flat = computeStrutKinematics({
      elevationRad: 0,
      attachHeight,
      braceLength,
      floorY: 0.004,
    });

    expect(flat.yA).toBeCloseTo(0.004, 6);
    expect(flat.yB).toBeCloseTo(0.004, 6);
    expect(flat.braceRotX).toBeCloseTo(Math.PI / 2, 5);
  });

  it('relocates strut anchor out of transparent arch gaps onto solid opaque cardstock', () => {
    // Simulated arch cutout: transparent in upper center (u ∈ [0.35..0.65], h ∈ [0.3..0.65]), opaque piers on sides
    const sampleArchAlpha = (u: number, h: number) => {
      if (u > 0.36 && u < 0.64 && h > 0.3 && h < 0.68) return 0;
      return 255;
    };

    const anchor = findOpaqueStrutAnchor(sampleArchAlpha, 0.5, 0.55);
    expect(sampleArchAlpha(anchor.u, anchor.heightNorm)).toBeGreaterThanOrEqual(140);
  });

  it('prefers full-height solid vertical pillars over hollow archway lintels', () => {
    // Simulated Cai Lou archway: solid top lintel (h >= 0.45), open doorway below center (u ∈ [0.32..0.68], h < 0.45), solid pillars on sides
    const sampleArchway = (u: number, h: number) => {
      if (u > 0.32 && u < 0.68 && h < 0.45) return 0;
      if (u < 0.12 || u > 0.88) return 0;
      return 255;
    };

    const leftAnchor = findOpaqueStrutAnchor(sampleArchway, 0.36, 0.52, 140, [0.1, 0.45]);
    const rightAnchor = findOpaqueStrutAnchor(sampleArchway, 0.64, 0.52, 140, [0.55, 0.9]);

    // Struts must tuck behind the solid side pillars (outside open doorway [0.32..0.68])
    expect(leftAnchor.u).toBeLessThanOrEqual(0.32);
    expect(rightAnchor.u).toBeGreaterThanOrEqual(0.68);
  });
});

describe('CAMERA_PRESETS definitions', () => {
  it('defines all four required studio presets with valid non-degenerate viewpoints', () => {
    const required: CameraPreset[] = ['cover', 'diorama', 'rear', 'top'];

    for (const key of required) {
      const cfg = CAMERA_PRESETS[key];
      expect(cfg).toBeDefined();
      expect(cfg.position).toHaveLength(3);
      expect(cfg.target).toHaveLength(3);
      // Camera always stays above the studio table (y > 0)
      expect(cfg.position[1]).toBeGreaterThan(0);
    }

    // Diorama looks from front (+Z), rear looks from behind (-Z) to showcase cardstock backs & paper struts
    expect(CAMERA_PRESETS.diorama.position[2]).toBeGreaterThan(0);
    expect(CAMERA_PRESETS.rear.position[2]).toBeLessThan(0);
    // Top view looks predominantly from above
    expect(CAMERA_PRESETS.top.position[1]).toBeGreaterThan(CAMERA_PRESETS.diorama.position[1]);
  });
});
