import * as THREE from 'three';
import {
  extractCutoutAlphaAnalysis,
  type ProceduralTexturePack,
} from './textures';
import { resolveAssetUrl, type CutoutMeta } from './types';

export interface StrutKinematicsResult {
  yA: number;
  zA: number;
  yB: number;
  zB: number;
  midY: number;
  midZ: number;
  braceRotX: number;
  braceLength: number;
}

/**
 * Pure closed-form trigonometry for a fixed-length rigid cardstock easel strut.
 *
 * Local coordinate convention (anchored at cutout's bottom-center hinge):
 * - +Y is upward perpendicular to the page surface.
 * - +Z faces forward toward the diorama viewer (watercolor front face).
 * - -Z faces backward behind the cutout (matte cardstock back & paper struts).
 *
 * At any elevation angle θ ∈ [0, θ_max], the upper end A stays welded to the
 * back of the cutout at distance `attachHeight` from the bottom hinge, while
 * the lower end B glides cleanly along the page surface at `y = floorY` with
 * exact constant physical brace length |AB| = braceLength.
 */
export function computeStrutKinematics(params: {
  elevationRad: number;
  attachHeight: number;
  braceLength: number;
  backOffset?: number;
  floorY?: number;
}): StrutKinematicsResult {
  const {
    elevationRad,
    attachHeight,
    braceLength,
    backOffset = 0.013,
    floorY = 0.004,
  } = params;

  const theta = Math.max(0, Math.min(Math.PI * 0.495, elevationRad));
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);

  const yA = floorY + attachHeight * sinT;
  const zA = -attachHeight * cosT - backOffset * sinT;

  const dy = Math.max(0, yA - floorY);
  const safeLength = Math.max(braceLength, dy + 0.0001);
  const dz = Math.sqrt(Math.max(0, safeLength * safeLength - dy * dy));

  const yB = floorY;
  const zB = zA - dz;

  const midY = (yA + yB) * 0.5;
  const midZ = (zA + zB) * 0.5;
  const braceRotX = Math.atan2(dz, dy);

  return {
    yA,
    zA,
    yB,
    zB,
    midY,
    midZ,
    braceRotX,
    braceLength: safeLength,
  };
}

/**
 * Computes the fixed physical brace length given the fully-open angle θ_max,
 * attachment height on the back of the cutout, and foot distance behind the hinge.
 */
export function computeOpenBraceLength(
  maxElevationRad: number,
  attachHeight: number,
  footBackDist: number,
  backOffset = 0.013,
): number {
  const sinT = Math.sin(maxElevationRad);
  const cosT = Math.cos(maxElevationRad);
  const dy = attachHeight * sinT;
  const zA = -attachHeight * cosT - backOffset * sinT;
  const dz = Math.max(0.08, Math.abs(zA - -footBackDist));
  return Math.hypot(dy, dz);
}

/**
 * Finds an opaque pixel anchor on the cutout silhouette near (targetU, targetHeightNorm)
 * that maximizes solid vertical column coverage from the bottom edge up to the
 * attachment point. This keeps rear paper struts tucked cleanly behind solid
 * pillars/trunks (e.g. Cai Lou archway columns, willow trunk) so struts never
 * peek through open doorways or delicate foliage gaps from the front view.
 */
export function findOpaqueStrutAnchor(
  sampleAlpha: (u: number, heightNorm: number) => number,
  targetU: number,
  targetHeightNorm = 0.54,
  alphaThreshold = 140,
  uBounds?: readonly [number, number],
): { u: number; heightNorm: number } {
  const minU = uBounds ? uBounds[0] : 0.12;
  const maxU = uBounds ? uBounds[1] : 0.88;

  const isPointSolid = (u: number, h: number): boolean =>
    sampleAlpha(u, h) >= alphaThreshold &&
    sampleAlpha(Math.max(0.02, u - 0.02), h) >= alphaThreshold &&
    sampleAlpha(Math.min(0.98, u + 0.02), h) >= alphaThreshold;

  const columnSolidity = (u: number, topH: number): number => {
    const steps = 9;
    let solid = 0;
    const minH = 0.08;
    for (let i = 0; i < steps; i++) {
      const h = minH + ((topH - minH) * i) / (steps - 1);
      if (sampleAlpha(u, h) >= alphaThreshold) {
        solid++;
      }
    }
    return solid / steps;
  };

  let bestScore = -Infinity;
  let best: { u: number; heightNorm: number } | null = null;

  const heightCandidates = [0.54, 0.48, 0.42, 0.6, 0.36, 0.3, 0.24];
  const uStep = 0.03;

  for (let u = minU; u <= maxU + 1e-6; u += uStep) {
    const clampedU = Math.min(maxU, u);
    for (const h of heightCandidates) {
      if (!isPointSolid(clampedU, h)) continue;

      const solidity = columnSolidity(clampedU, h);
      const uPenalty = Math.abs(clampedU - targetU) * 1.4;
      const hPenalty = Math.abs(h - targetHeightNorm) * 0.9;
      // Strongly prefer 100%-opaque vertical columns (solid pillars / trunks)
      const fullColumnBonus = solidity >= 0.99 ? 1.5 : 0;
      const score = solidity * 3.5 + fullColumnBonus - uPenalty - hPenalty;

      if (score > bestScore) {
        bestScore = score;
        best = { u: clampedU, heightNorm: h };
      }
    }
  }

  if (best) return best;

  // Fallback: stay inside requested bounds at a lower sturdy height
  return {
    u: Math.max(minU, Math.min(maxU, targetU)),
    heightNorm: Math.min(targetHeightNorm, 0.32),
  };
}

interface StrutAssembly {
  xLocal: number;
  uNorm: number;
  attachHeightNorm: number;
  attachHeight: number;
  footBackDist: number;
  braceLength: number;
  strutWidth: number;
  braceMesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  topTabMesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  footTabMesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
}

/** Smooth elastic paper-spring easeOutBack clamped safely so cutouts never flip past vertical. */
function easeOutPaperSpring(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const c1 = 1.15;
  const c3 = c1 + 1;
  const eased = 1 + c3 * Math.pow(clamped - 1, 3) + c1 * Math.pow(clamped - 1, 2);
  return Math.max(0, Math.min(1.035, eased));
}

export class PopupCutout {
  public readonly meta: CutoutMeta;
  public readonly group: THREE.Group;

  private readonly panelGroup: THREE.Group;
  private readonly strutsGroup: THREE.Group;
  private readonly frontMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly edgeCoreMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly backMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;

  private readonly frontMat: THREE.MeshStandardMaterial;
  private readonly edgeCoreMat: THREE.MeshStandardMaterial;
  private readonly backMat: THREE.MeshStandardMaterial;
  private readonly strutMat: THREE.MeshStandardMaterial;
  private depthMat: THREE.MeshDepthMaterial | null = null;

  private frontTexture: THREE.Texture | null = null;
  private alphaMap: THREE.CanvasTexture | null = null;
  private struts: StrutAssembly[] = [];

  private width: number;
  private height: number;
  private readonly maxElevationRad: number;
  private openProgress = 0;
  private hoverTarget = 0;
  private hoverCurrent = 0;
  private basePositionY = 0;
  private isLoaded = false;
  private isDisposed = false;

  private readonly maxFootBackAllowance: number;

  constructor(
    meta: CutoutMeta,
    textures: ProceduralTexturePack,
    maxFootBackAllowance = 1.65,
  ) {
    this.meta = meta;
    this.width = meta.width;
    const initialAspect = meta.aspect && meta.aspect > 0 ? meta.aspect : 1.15;
    this.height = meta.height ?? meta.width / initialAspect;
    this.maxFootBackAllowance = Math.max(0.14, maxFootBackAllowance);

    const tiltDeg = meta.tiltDeg ?? 4.5;
    this.maxElevationRad = THREE.MathUtils.degToRad(Math.max(70, Math.min(89, 90 - tiltDeg)));

    this.group = new THREE.Group();
    this.group.name = `cutout:${meta.id}`;
    this.group.visible = false; // stays hidden until texture loads cleanly

    this.panelGroup = new THREE.Group();
    this.panelGroup.name = `cutout-panel:${meta.id}`;
    this.group.add(this.panelGroup);

    this.strutsGroup = new THREE.Group();
    this.strutsGroup.name = `cutout-struts:${meta.id}`;
    this.group.add(this.strutsGroup);

    // 1. Front watercolor artwork face (matte cold-press paper, FrontSide)
    this.frontMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.0,
      alphaTest: 0.42,
      side: THREE.FrontSide,
      emissive: new THREE.Color(0x3a2c1c),
      emissiveIntensity: 0,
    });

    // 2. 300gsm cardstock thickness core edge pass (z = -0.006)
    this.edgeCoreMat = new THREE.MeshStandardMaterial({
      color: 0xf2ece0,
      roughness: 0.94,
      metalness: 0.0,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
    });

    // 3. Matte warm-ivory cardstock back (z = -0.012, BackSide with procedural paper grain)
    this.backMat = new THREE.MeshStandardMaterial({
      color: 0xfaf6ee,
      map: textures.cardstockColor,
      bumpMap: textures.cardstockBump,
      bumpScale: 0.006,
      roughness: 0.92,
      metalness: 0.0,
      emissive: new THREE.Color(0x4a4236),
      emissiveIntensity: 0.14,
      alphaTest: 0.42,
      side: THREE.BackSide,
    });

    // 4. Hinged rectangular paper struts material (#F7F2E8 crisp matte cardstock)
    this.strutMat = new THREE.MeshStandardMaterial({
      color: 0xf7f2e8,
      map: textures.cardstockColor,
      bumpMap: textures.cardstockBump,
      bumpScale: 0.005,
      roughness: 0.92,
      metalness: 0.0,
    });

    const planeGeo = this.createStandingPlaneGeometry(this.width, this.height);

    this.frontMesh = new THREE.Mesh(planeGeo, this.frontMat);
    this.frontMesh.position.z = 0;
    this.frontMesh.castShadow = true;
    this.frontMesh.receiveShadow = true;
    this.frontMesh.userData.cutoutMeta = meta;
    this.frontMesh.userData.cutoutInstance = this;
    this.panelGroup.add(this.frontMesh);

    this.edgeCoreMesh = new THREE.Mesh(planeGeo, this.edgeCoreMat);
    this.edgeCoreMesh.position.z = -0.006;
    this.edgeCoreMesh.castShadow = false;
    this.edgeCoreMesh.receiveShadow = true;
    this.panelGroup.add(this.edgeCoreMesh);

    this.backMesh = new THREE.Mesh(planeGeo, this.backMat);
    this.backMesh.position.z = -0.012;
    this.backMesh.castShadow = false;
    this.backMesh.receiveShadow = true;
    this.backMesh.userData.cutoutMeta = meta;
    this.backMesh.userData.cutoutInstance = this;
    this.panelGroup.add(this.backMesh);

    this.buildStruts();
    this.setOpenProgress(0);
  }

  private createStandingPlaneGeometry(width: number, height: number): THREE.PlaneGeometry {
    const geo = new THREE.PlaneGeometry(width, height, 1, 1);
    // Anchor bottom-center hinge edge right at y = 0
    geo.translate(0, height * 0.5, 0);
    return geo;
  }

  private clearStruts(): void {
    for (const s of this.struts) {
      this.strutsGroup.remove(s.braceMesh, s.topTabMesh, s.footTabMesh);
      s.braceMesh.geometry.dispose();
      s.topTabMesh.geometry.dispose();
      s.footTabMesh.geometry.dispose();
    }
    this.struts = [];
  }

  private buildStruts(customAnchors?: Array<{ u: number; heightNorm: number }>): void {
    this.clearStruts();

    const count: 1 | 2 = this.meta.strutCount ?? (this.width >= 1.3 ? 2 : 1);
    const defaultAnchors =
      count === 2
        ? [
            { u: 0.27, heightNorm: 0.54 },
            { u: 0.73, heightNorm: 0.54 },
          ]
        : [{ u: 0.5, heightNorm: 0.55 }];

    const anchors = customAnchors && customAnchors.length === count ? customAnchors : defaultAnchors;
    const strutWidth =
      count === 2
        ? THREE.MathUtils.clamp(this.width * 0.078, 0.075, 0.14)
        : THREE.MathUtils.clamp(this.width * 0.105, 0.085, 0.16);

    for (const anchor of anchors) {
      const xLocal = (anchor.u - 0.5) * this.width;
      const attachHeight = THREE.MathUtils.clamp(
        this.height * anchor.heightNorm,
        0.18,
        Math.min(this.height * 0.72, 1.05),
      );
      const rawFootDist = THREE.MathUtils.clamp(attachHeight * 0.74, 0.2, 0.62);
      // Respect rear clearance to both the top page edge and any cutout directly behind
      const footBackDist = Math.max(0.14, Math.min(rawFootDist, this.maxFootBackAllowance));
      const braceLength = computeOpenBraceLength(
        this.maxElevationRad,
        attachHeight,
        footBackDist,
      );

      const braceGeo = new THREE.BoxGeometry(strutWidth, braceLength, 0.0085);
      const braceMesh = new THREE.Mesh(braceGeo, this.strutMat);
      braceMesh.castShadow = true;
      braceMesh.receiveShadow = true;

      const topTabGeo = new THREE.BoxGeometry(strutWidth * 1.06, 0.075, 0.005);
      const topTabMesh = new THREE.Mesh(topTabGeo, this.strutMat);
      topTabMesh.receiveShadow = true;

      const footTabGeo = new THREE.BoxGeometry(strutWidth * 1.12, 0.005, 0.105);
      const footTabMesh = new THREE.Mesh(footTabGeo, this.strutMat);
      footTabMesh.receiveShadow = true;

      this.strutsGroup.add(braceMesh, topTabMesh, footTabMesh);
      this.struts.push({
        xLocal,
        uNorm: anchor.u,
        attachHeightNorm: anchor.heightNorm,
        attachHeight,
        footBackDist,
        braceLength,
        strutWidth,
        braceMesh,
        topTabMesh,
        footTabMesh,
      });
    }
  }

  private resizePlanes(newHeight: number): void {
    if (Math.abs(newHeight - this.height) < 0.005) return;
    this.height = newHeight;
    const oldGeo = this.frontMesh.geometry;
    const newGeo = this.createStandingPlaneGeometry(this.width, this.height);
    this.frontMesh.geometry = newGeo;
    this.edgeCoreMesh.geometry = newGeo;
    this.backMesh.geometry = newGeo;
    oldGeo.dispose();
  }

  /**
   * Loads the die-cut cutout texture (.webp with .png fallback), extracts its
   * exact alphaMap for the matte cardstock back + contoured shadow depth material,
   * and refines paper strut attachment points onto solid opaque regions.
   */
  public loadTexture(
    loader: THREE.TextureLoader,
    assetBaseUrl: string,
    maxAnisotropy: number,
  ): Promise<boolean> {
    const webpUrl = resolveAssetUrl(assetBaseUrl, this.meta.webp);
    const pngUrl = resolveAssetUrl(assetBaseUrl, this.meta.png);

    return new Promise<boolean>((resolve) => {
      const onLoaded = (tex: THREE.Texture) => {
        if (this.isDisposed) {
          tex.dispose();
          resolve(false);
          return;
        }

        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = maxAnisotropy;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;

        this.frontTexture?.dispose();
        this.frontTexture = tex;
        this.frontMat.map = tex;
        this.frontMat.needsUpdate = true;

        const img = tex.image as HTMLImageElement | undefined;
        if (img && (img.naturalWidth || img.width)) {
          const analysis = extractCutoutAlphaAnalysis(img);

          this.alphaMap?.dispose();
          this.alphaMap = analysis.alphaMap;

          // Apply pixel-accurate alpha silhouette to cardstock back & 300gsm edge core
          this.backMat.alphaMap = analysis.alphaMap;
          this.backMat.needsUpdate = true;
          this.edgeCoreMat.alphaMap = analysis.alphaMap;
          this.edgeCoreMat.needsUpdate = true;

          // TRUE Contoured Soft Shadows via customDepthMaterial (never rectangular box shadows!)
          this.depthMat?.dispose();
          this.depthMat = new THREE.MeshDepthMaterial({
            depthPacking: THREE.RGBADepthPacking,
            alphaMap: analysis.alphaMap,
            alphaTest: 0.42,
            side: THREE.DoubleSide,
          });
          this.frontMesh.customDepthMaterial = this.depthMat;

          // Use actual image naturalAspect so artwork never stretches; meta.height overrides if set
          const resolvedHeight = this.meta.height ?? this.width / analysis.naturalAspect;
          this.resizePlanes(THREE.MathUtils.clamp(resolvedHeight, 0.35, 2.35));

          // Anchor rear paper struts behind solid vertical pillars/trunks
          const count: 1 | 2 = this.meta.strutCount ?? (this.width >= 1.3 ? 2 : 1);
          const targets: Array<{ u: number; h: number; bounds: readonly [number, number] }> =
            count === 2
              ? [
                  { u: 0.26, h: 0.52, bounds: [0.1, 0.45] },
                  { u: 0.74, h: 0.52, bounds: [0.55, 0.9] },
                ]
              : [{ u: 0.5, h: 0.52, bounds: [0.14, 0.86] }];
          const refinedAnchors = targets.map((t) =>
            findOpaqueStrutAnchor(analysis.sampleAlpha, t.u, t.h, 140, t.bounds),
          );
          this.buildStruts(refinedAnchors);
        }

        this.isLoaded = true;
        this.group.visible = this.openProgress > 0.005;
        this.applyOpenKinematics();
        resolve(true);
      };

      loader.load(
        webpUrl,
        onLoaded,
        undefined,
        () => {
          if (this.isDisposed) {
            resolve(false);
            return;
          }
          loader.load(
            pngUrl,
            onLoaded,
            undefined,
            () => {
              // Missing cutout asset: stay cleanly hidden without crashing WebGL
              this.isLoaded = false;
              this.group.visible = false;
              resolve(false);
            },
          );
        },
      );
    });
  }

  public setBaseAnchor(x: number, y: number, z: number): void {
    this.basePositionY = y;
    this.group.position.set(x, y + this.hoverCurrent * 0.028, z);
  }

  /**
   * Sets normalized pop-up open progress p ∈ [0..1] (0 = flat on page, 1 = standing upright).
   * Applies gentle layer stagger + elastic paper spring easeOutBack and solves exact
   * trigonometric kinematics for every rear paper strut.
   */
  public setOpenProgress(progress: number, useSpring = true): void {
    this.openProgress = Math.max(0, Math.min(1, progress));
    if (this.isLoaded) {
      this.group.visible = this.openProgress > 0.008;
    }
    this.applyOpenKinematics(useSpring);
  }

  public getOpenProgress(): number {
    return this.openProgress;
  }

  private applyOpenKinematics(useSpring = true): void {
    const shaped = useSpring ? easeOutPaperSpring(this.openProgress) : this.openProgress;
    // Clamp slightly below 90° so panel never tilts past vertical even at spring overshoot
    const elevationRad = Math.min(Math.PI * 0.492, shaped * this.maxElevationRad);
    const panelRotX = elevationRad - Math.PI * 0.5;
    this.panelGroup.rotation.x = panelRotX;

    // Show struts cleanly as the cutout rises off the page
    const strutsVisible = this.openProgress > 0.04;
    this.strutsGroup.visible = strutsVisible;
    if (!strutsVisible) return;

    for (const s of this.struts) {
      const k = computeStrutKinematics({
        elevationRad,
        attachHeight: s.attachHeight,
        braceLength: s.braceLength,
      });

      s.braceMesh.position.set(s.xLocal, k.midY, k.midZ);
      s.braceMesh.rotation.set(k.braceRotX, 0, 0);

      // Top folded glue tab lies flush against cutout cardstock back at A
      s.topTabMesh.position.set(s.xLocal, k.yA, k.zA + 0.002);
      s.topTabMesh.rotation.set(panelRotX, 0, 0);

      // Bottom glued foot tab rests flat on the page behind hinge B
      s.footTabMesh.position.set(s.xLocal, k.yB + 0.002, k.zB - 0.048);
      s.footTabMesh.rotation.set(0, 0, 0);
    }
  }

  public setHovered(hovered: boolean): void {
    this.hoverTarget = hovered ? 1 : 0;
  }

  public updateHover(dt: number): void {
    const rate = Math.min(1, dt * 11);
    const next = this.hoverCurrent + (this.hoverTarget - this.hoverCurrent) * rate;
    if (Math.abs(next - this.hoverCurrent) > 0.0005) {
      this.hoverCurrent = next;
      this.group.position.y = this.basePositionY + this.hoverCurrent * 0.028;
      this.frontMat.emissiveIntensity = this.hoverCurrent * 0.14;
    }
  }

  public getRaycastTargets(): THREE.Object3D[] {
    if (!this.isLoaded || !this.group.visible || this.openProgress < 0.25) {
      return [];
    }
    return [this.frontMesh, this.backMesh];
  }

  public dispose(): void {
    this.isDisposed = true;
    this.clearStruts();
    this.frontMesh.geometry.dispose();
    this.frontMat.dispose();
    this.edgeCoreMat.dispose();
    this.backMat.dispose();
    this.strutMat.dispose();
    this.depthMat?.dispose();
    this.frontTexture?.dispose();
    this.alphaMap?.dispose();
  }
}
