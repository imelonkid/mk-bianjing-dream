import * as THREE from 'three';
import { PopupCutout } from './PopupCutout';
import {
  createFittedCoverTexture,
  createIndexTabTexture,
  type ProceduralTexturePack,
} from './textures';
import {
  BOOK_METRICS,
  computePageSurfaceY,
  mapCutoutAnchorToPage,
  resolveAssetUrl,
  type BookManifest,
  type SpreadEntry,
} from './types';

const INDEX_TAB_STYLE: Array<{ label: string; color: string }> = [
  { label: '晓行', color: '#718E7E' }, // Song celadon
  { label: '虹桥', color: '#B3854E' }, // Song warm ochre
  { label: '正店', color: '#A14639' }, // Song vermilion
  { label: '暮归', color: '#475B70' }, // Song slate indigo
];

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

interface SpreadTextureSlot {
  withCalligraphy: THREE.Texture | null;
  baseNoCalligraphy: THREE.Texture | null;
  loadingWithCalligraphy: boolean;
  loadingBase: boolean;
}

interface IndexTabItem {
  spreadIndex: number;
  mesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
  baseZ: number;
  sideSign: 1 | -1;
  currentX: number;
  targetX: number;
  hovered: boolean;
}

type FlipPhase = 'idle' | 'fold-down' | 'turning' | 'pop-up';

interface FlipAnimation {
  phase: FlipPhase;
  elapsed: number;
  fromSpread: number;
  toSpread: number;
  direction: 1 | -1;
  fromCover: boolean;
  toCover: boolean;
  swappedUnderlying: boolean;
}

export interface BookRigCallbacks {
  onFlipStart?: (fromSpread: number, toSpread: number) => void;
  onFlipTurnSound?: () => void;
  onPopupRustleSound?: () => void;
  onFlipComplete?: (currentSpread: number) => void;
}

export class BookRig {
  public readonly root: THREE.Group;

  private readonly manifest: BookManifest;
  private readonly assetBaseUrl: string;
  private readonly textures: ProceduralTexturePack;
  private readonly loader: THREE.TextureLoader;
  private readonly maxAnisotropy: number;
  private readonly callbacks: BookRigCallbacks;

  // Hardcover & structure
  private readonly backCoverMesh: THREE.Mesh;
  private readonly spineGroup: THREE.Group;
  private readonly frontCoverPivot: THREE.Group;
  private readonly frontCoverArtMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly frontCoverArtMat: THREE.MeshStandardMaterial;
  private readonly leftStackMesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial[]>;
  private readonly rightStackMesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial[]>;

  // Resting open curved pages
  private readonly leftPageMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly rightPageMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly leftPageMat: THREE.MeshStandardMaterial;
  private readonly rightPageMat: THREE.MeshStandardMaterial;

  // Flexible animated turning page
  private readonly turningLeafGroup: THREE.Group;
  private readonly turningFrontGeo: THREE.PlaneGeometry;
  private readonly turningBackGeo: THREE.PlaneGeometry;
  private readonly turningFrontMat: THREE.MeshStandardMaterial;
  private readonly turningBackMat: THREE.MeshStandardMaterial;
  private readonly turningLeafCols = 32;
  private readonly turningLeafRows = 14;

  // Physical craft accessories
  private readonly ribbonMesh: THREE.Mesh;
  private readonly indexTabs: IndexTabItem[] = [];
  private readonly tabTextures: THREE.CanvasTexture[] = [];

  // Pop-up cutouts per spread (keyed by 1-based spread index)
  private readonly cutoutsRoot: THREE.Group;
  private readonly spreadCutoutGroups = new Map<number, THREE.Group>();
  private readonly spreadCutouts = new Map<number, PopupCutout[]>();

  // Texture cache per spread (1-based)
  private readonly spreadTextures = new Map<number, SpreadTextureSlot>();
  private coverFittedTexture: THREE.CanvasTexture | null = null;
  private readonly disposableGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];

  // Book state
  private currentSpread = 0; // 0 = closed cover, 1..N = open spreads
  private displayedLeftSpread = 1;
  private displayedRightSpread = 1;
  private popupEnabled = true;
  private calligraphyEnabled = true;
  private popupMasterProgress = 1; // smoothly tracks popupEnabled (0 or 1)
  private openCoverFactor = 0; // 0 = closed, 1 = fully open

  private flip: FlipAnimation = {
    phase: 'idle',
    elapsed: 0,
    fromSpread: 0,
    toSpread: 0,
    direction: 1,
    fromCover: false,
    toCover: false,
    swappedUnderlying: false,
  };

  private isDisposed = false;

  constructor(options: {
    manifest: BookManifest;
    assetBaseUrl: string;
    textures: ProceduralTexturePack;
    maxAnisotropy: number;
    initialSpread?: number;
    callbacks?: BookRigCallbacks;
  }) {
    this.manifest = options.manifest;
    this.assetBaseUrl = options.assetBaseUrl;
    this.textures = options.textures;
    this.maxAnisotropy = options.maxAnisotropy;
    this.callbacks = options.callbacks ?? {};
    this.loader = new THREE.TextureLoader();

    this.root = new THREE.Group();
    this.root.name = 'bianjing-book-rig';

    const { coverWidth, coverHeight, coverThickness, pageWidth, pageHeight, pageBlockThickness } =
      BOOK_METRICS;

    // Shared woven indigo linen material
    const linenMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.linenColor,
      bumpMap: this.textures.linenBump,
      bumpScale: 0.016,
      roughness: 0.87,
      metalness: 0.02,
    });
    const endpaperMat = new THREE.MeshStandardMaterial({
      color: 0xf0e8d9,
      map: this.textures.endpaperColor,
      roughness: 0.94,
      metalness: 0.0,
    });
    const pageEdgeMat = new THREE.MeshStandardMaterial({
      color: 0xf4ede0,
      map: this.textures.pageEdgeColor,
      roughness: 0.92,
      metalness: 0.0,
    });
    const pageTopMat = new THREE.MeshStandardMaterial({
      color: 0xf5efe4,
      map: this.textures.cardstockColor,
      roughness: 0.93,
      metalness: 0.0,
    });
    this.disposableMaterials.push(linenMat, endpaperMat, pageEdgeMat, pageTopMat);

    // 1. Back hardcover board (rests flush on y = 0, spans x ∈ [0, coverWidth])
    const backBoardGeo = new THREE.BoxGeometry(coverWidth, coverThickness, coverHeight);
    this.disposableGeometries.push(backBoardGeo);
    this.backCoverMesh = new THREE.Mesh(backBoardGeo, linenMat);
    this.backCoverMesh.position.set(coverWidth * 0.5, coverThickness * 0.5, 0);
    this.backCoverMesh.castShadow = true;
    this.backCoverMesh.receiveShadow = true;
    this.root.add(this.backCoverMesh);

    // Back inside endpaper
    const backEndpaperGeo = new THREE.PlaneGeometry(coverWidth - 0.14, coverHeight - 0.14);
    backEndpaperGeo.rotateX(-Math.PI / 2);
    this.disposableGeometries.push(backEndpaperGeo);
    const backEndpaper = new THREE.Mesh(backEndpaperGeo, endpaperMat);
    backEndpaper.position.set(coverWidth * 0.5 - 0.02, coverThickness + 0.002, 0);
    backEndpaper.receiveShadow = true;
    this.root.add(backEndpaper);

    // 2. Curved woven linen spine connecting back and front boards
    this.spineGroup = new THREE.Group();
    const spineGeo = new THREE.CylinderGeometry(
      BOOK_METRICS.spineRadius,
      BOOK_METRICS.spineRadius,
      coverHeight,
      20,
      1,
      false,
      Math.PI,
      Math.PI,
    );
    spineGeo.rotateX(Math.PI / 2);
    this.disposableGeometries.push(spineGeo);
    const spineMesh = new THREE.Mesh(spineGeo, linenMat);
    spineMesh.scale.set(0.68, 1.0, 1.0);
    spineMesh.castShadow = true;
    spineMesh.receiveShadow = true;
    this.spineGroup.add(spineMesh);
    this.spineGroup.position.set(0, coverThickness + pageBlockThickness * 0.5, 0);
    this.root.add(this.spineGroup);

    // 3. Front hardcover pivot (hinged along spine x = 0)
    this.frontCoverPivot = new THREE.Group();
    this.frontCoverPivot.position.set(0, coverThickness + pageBlockThickness, 0);
    this.root.add(this.frontCoverPivot);

    const frontBoardGeo = new THREE.BoxGeometry(coverWidth, coverThickness, coverHeight);
    frontBoardGeo.translate(coverWidth * 0.5, coverThickness * 0.5, 0);
    this.disposableGeometries.push(frontBoardGeo);
    const frontBoardMesh = new THREE.Mesh(frontBoardGeo, linenMat);
    frontBoardMesh.castShadow = true;
    frontBoardMesh.receiveShadow = true;
    frontBoardMesh.userData.isFrontCover = true;
    this.frontCoverPivot.add(frontBoardMesh);

    // Front cover artwork face (top of board when closed)
    this.frontCoverArtMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.textures.linenColor,
      bumpMap: this.textures.linenBump,
      bumpScale: 0.012,
      roughness: 0.86,
      metalness: 0.02,
    });
    this.disposableMaterials.push(this.frontCoverArtMat);
    const frontArtGeo = new THREE.PlaneGeometry(coverWidth - 0.015, coverHeight - 0.015);
    frontArtGeo.rotateX(-Math.PI / 2);
    frontArtGeo.translate(coverWidth * 0.5, coverThickness + 0.002, 0);
    this.disposableGeometries.push(frontArtGeo);
    this.frontCoverArtMesh = new THREE.Mesh(frontArtGeo, this.frontCoverArtMat);
    this.frontCoverArtMesh.receiveShadow = true;
    this.frontCoverArtMesh.userData.isFrontCover = true;
    this.frontCoverPivot.add(this.frontCoverArtMesh);

    // Front inside endpaper (faces UP when book is open!)
    const frontEndpaperGeo = new THREE.PlaneGeometry(coverWidth - 0.14, coverHeight - 0.14);
    frontEndpaperGeo.rotateX(Math.PI / 2);
    frontEndpaperGeo.translate(coverWidth * 0.5 - 0.02, -0.002, 0);
    this.disposableGeometries.push(frontEndpaperGeo);
    const frontEndpaper = new THREE.Mesh(frontEndpaperGeo, endpaperMat);
    frontEndpaper.receiveShadow = true;
    this.frontCoverPivot.add(frontEndpaper);

    // 4. Dynamic Left & Right Page Stacks
    const stackMaterials = [
      pageEdgeMat, // +x
      pageEdgeMat, // -x
      pageTopMat, // +y
      pageTopMat, // -y
      pageEdgeMat, // +z
      pageEdgeMat, // -z
    ];
    const stackGeo = new THREE.BoxGeometry(pageWidth, 1, pageHeight);
    this.disposableGeometries.push(stackGeo);

    this.leftStackMesh = new THREE.Mesh(stackGeo, stackMaterials);
    this.leftStackMesh.castShadow = true;
    this.leftStackMesh.receiveShadow = true;
    this.root.add(this.leftStackMesh);

    this.rightStackMesh = new THREE.Mesh(stackGeo, stackMaterials);
    this.rightStackMesh.castShadow = true;
    this.rightStackMesh.receiveShadow = true;
    this.root.add(this.rightStackMesh);

    // 5. Curved Resting Left & Right Open Pages (high-subdivision 32 × 14)
    this.leftPageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
      bumpMap: this.textures.cardstockBump,
      bumpScale: 0.004,
    });
    this.rightPageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
      bumpMap: this.textures.cardstockBump,
      bumpScale: 0.004,
    });
    this.disposableMaterials.push(this.leftPageMat, this.rightPageMat);

    const leftPageGeo = this.createCurvedRestingPageGeometry('left');
    const rightPageGeo = this.createCurvedRestingPageGeometry('right');
    this.disposableGeometries.push(leftPageGeo, rightPageGeo);

    this.leftPageMesh = new THREE.Mesh(leftPageGeo, this.leftPageMat);
    this.leftPageMesh.receiveShadow = true;
    this.root.add(this.leftPageMesh);

    this.rightPageMesh = new THREE.Mesh(rightPageGeo, this.rightPageMat);
    this.rightPageMesh.receiveShadow = true;
    this.root.add(this.rightPageMesh);

    // 6. Flexible Curved Turning Leaf (double-sided 32 × 14)
    this.turningLeafGroup = new THREE.Group();
    this.turningLeafGroup.visible = false;
    this.root.add(this.turningLeafGroup);

    this.turningFrontGeo = new THREE.PlaneGeometry(
      pageWidth,
      pageHeight,
      this.turningLeafCols,
      this.turningLeafRows,
    );
    this.turningBackGeo = new THREE.PlaneGeometry(
      pageWidth,
      pageHeight,
      this.turningLeafCols,
      this.turningLeafRows,
    );
    this.remapTurningLeafUVs(this.turningFrontGeo, false);
    this.remapTurningLeafUVs(this.turningBackGeo, true);
    this.disposableGeometries.push(this.turningFrontGeo, this.turningBackGeo);

    this.turningFrontMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.91,
      metalness: 0.0,
      side: THREE.FrontSide,
    });
    this.turningBackMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.91,
      metalness: 0.0,
      side: THREE.BackSide,
    });
    this.disposableMaterials.push(this.turningFrontMat, this.turningBackMat);

    const turningFrontMesh = new THREE.Mesh(this.turningFrontGeo, this.turningFrontMat);
    turningFrontMesh.castShadow = true;
    turningFrontMesh.receiveShadow = true;
    const turningBackMesh = new THREE.Mesh(this.turningBackGeo, this.turningBackMat);
    turningBackMesh.castShadow = true;
    turningBackMesh.receiveShadow = true;
    this.turningLeafGroup.add(turningFrontMesh, turningBackMesh);

    // 7. Silk Swallowtail Ribbon Bookmark emerging from bottom of spine
    this.ribbonMesh = this.createSilkRibbonBookmark();
    this.root.add(this.ribbonMesh);

    // 8. Clickable Song-Palette Paper Index Tabs (晓行, 虹桥, 正店, 暮归)
    this.buildIndexTabs();

    // 9. Pop-up Cutouts Container & Instances
    this.cutoutsRoot = new THREE.Group();
    this.cutoutsRoot.name = 'popup-cutouts-root';
    this.root.add(this.cutoutsRoot);
    this.buildAllSpreadCutouts();

    // Preload front cover & spread textures
    this.loadCoverTexture();
    this.preloadAllSpreads();

    // Initialize book pose immediately
    const initial = Math.max(
      0,
      Math.min(this.manifest.spreads.length, options.initialSpread ?? 0),
    );
    this.currentSpread = initial;
    this.openCoverFactor = initial === 0 ? 0 : 1;
    this.displayedLeftSpread = Math.max(1, initial);
    this.displayedRightSpread = Math.max(1, initial);
    this.syncBookGeometryPose();
    this.syncDisplayedPageTextures();
    this.syncCutoutVisibilityForSpread(initial, initial === 0 ? 0 : 1);
  }

  private createCurvedRestingPageGeometry(side: 'left' | 'right'): THREE.PlaneGeometry {
    const { pageWidth, pageHeight } = BOOK_METRICS;
    const geo = new THREE.PlaneGeometry(pageWidth, pageHeight, 32, 14);
    geo.rotateX(-Math.PI / 2);
    geo.translate(side === 'left' ? -pageWidth * 0.5 : pageWidth * 0.5, 0, 0);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      pos.setY(i, computePageSurfaceY(x, 0, pageWidth));

      const rawU = uv.getX(i);
      uv.setX(i, side === 'left' ? rawU * 0.5 : 0.5 + rawU * 0.5);
    }

    pos.needsUpdate = true;
    uv.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }

  private remapTurningLeafUVs(geo: THREE.PlaneGeometry, isBackFace: boolean): void {
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      // PlaneGeometry starts with u ∈ [0..1] where 0 = spine, 1 = outer fore-edge
      const t = uv.getX(i);
      uv.setX(i, isBackFace ? 0.5 - 0.5 * t : 0.5 + 0.5 * t);
    }
    uv.needsUpdate = true;
  }

  private updateTurningLeafVertices(progress: number, pivotY: number): void {
    const { pageWidth, pageHeight } = BOOK_METRICS;
    const p = Math.max(0, Math.min(1, progress));
    const baseAngle = p * Math.PI;
    const turnBell = Math.sin(p * Math.PI);

    const cols = this.turningLeafCols;
    const rows = this.turningLeafRows;
    const frontPos = this.turningFrontGeo.attributes.position as THREE.BufferAttribute;
    const backPos = this.turningBackGeo.attributes.position as THREE.BufferAttribute;

    let idx = 0;
    for (let r = 0; r <= rows; r++) {
      // r = 0 is top edge (-pageHeight/2), r = rows is bottom edge (+pageHeight/2)
      const vFrac = r / rows;
      const s = vFrac * 2 - 1; // -1 (top) to +1 (bottom)
      const z = s * (pageHeight * 0.5);

      for (let c = 0; c <= cols; c++) {
        const t = c / cols; // 0 (spine) to 1 (fore-edge)
        const dist = t * pageWidth;

        // Realistic flexible watercolor paper curl: outer edge lags, lower corner leads
        const trailingBend = -turnBell * 0.42 * t * t;
        const cornerLead = turnBell * 0.13 * s * t;
        const theta = Math.max(0, Math.min(Math.PI, baseAngle + trailingBend + cornerLead));

        const x = dist * Math.cos(theta);
        const restArch = computePageSurfaceY(dist, 0, pageWidth) + 0.008;
        const airLift = turnBell * 0.12 * Math.sin(t * Math.PI);
        const y = pivotY + dist * Math.sin(theta) + (1 - turnBell) * restArch + airLift;

        // Tiny normal separation between front and back leaf faces to eliminate Z-fighting
        const nx = -Math.sin(theta);
        const ny = Math.cos(theta);
        const eps = 0.0012;

        frontPos.setXYZ(idx, x + nx * eps, y + ny * eps, z);
        backPos.setXYZ(idx, x - nx * eps, y - ny * eps, z);
        idx++;
      }
    }

    frontPos.needsUpdate = true;
    backPos.needsUpdate = true;
    this.turningFrontGeo.computeVertexNormals();
    this.turningBackGeo.computeVertexNormals();
  }

  private createSilkRibbonBookmark(): THREE.Mesh {
    // 2D flat ribbon profile with classic V-notched swallowtail end
    const rw = 0.11;
    const length = 0.78;
    const notch = 0.13;

    const shape = new THREE.Shape();
    shape.moveTo(-rw * 0.5, 0);
    shape.lineTo(rw * 0.5, 0);
    shape.lineTo(rw * 0.5, length);
    shape.lineTo(0, length - notch);
    shape.lineTo(-rw * 0.5, length);
    shape.closePath();

    const geo = new THREE.ShapeGeometry(shape, 8);
    // Lay onto XZ plane extending from spine bottom (+Z) onto studio table with gentle drape
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const rx = pos.getX(i);
      const ry = pos.getY(i); // 0 at spine edge -> length at swallowtail tip
      const frac = ry / length;
      const drapeX = rx + Math.sin(frac * Math.PI * 0.85) * 0.09;
      const drapeY =
        0.012 +
        (1 - frac) * (1 - frac) * 0.075 +
        Math.sin(frac * Math.PI) * 0.012;
      const drapeZ = BOOK_METRICS.coverHeight * 0.5 - 0.04 + ry;
      pos.setXYZ(i, drapeX, drapeY, drapeZ);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    this.disposableGeometries.push(geo);

    const mat = new THREE.MeshStandardMaterial({
      color: 0x8f342d, // Deep Song vermilion-crimson silk
      roughness: 0.48,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
    this.disposableMaterials.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = 'silk-ribbon-bookmark';
    return mesh;
  }

  private buildIndexTabs(): void {
    const spreads = this.manifest.spreads;
    const count = Math.max(1, spreads.length);
    const tabW = 0.34;
    const tabH = 0.62;
    const tabT = 0.014;
    const zSpan = BOOK_METRICS.pageHeight * 0.64;

    spreads.forEach((spread, idx) => {
      const style = INDEX_TAB_STYLE[idx % INDEX_TAB_STYLE.length];
      const label = spread.shortLabel ?? style.label;
      const tex = createIndexTabTexture(label, style.color);
      this.tabTextures.push(tex);

      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex,
        roughness: 0.88,
        metalness: 0.0,
      });
      this.disposableMaterials.push(mat);

      const geo = new THREE.BoxGeometry(tabW, tabT, tabH);
      this.disposableGeometries.push(geo);

      const mesh = new THREE.Mesh(geo, mat);
      const frac = count > 1 ? idx / (count - 1) : 0.5;
      const baseZ = -zSpan * 0.5 + frac * zSpan;
      mesh.position.set(BOOK_METRICS.pageWidth + 0.08, BOOK_METRICS.coverThickness + 0.09, baseZ);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.targetSpread = spread.index;
      mesh.userData.tabLabel = label;

      this.root.add(mesh);
      this.indexTabs.push({
        spreadIndex: spread.index,
        mesh,
        baseZ,
        sideSign: 1,
        currentX: BOOK_METRICS.pageWidth + 0.08,
        targetX: BOOK_METRICS.pageWidth + 0.08,
        hovered: false,
      });
    });
  }

  private buildAllSpreadCutouts(): void {
    for (const spread of this.manifest.spreads) {
      const group = new THREE.Group();
      group.name = `spread-cutouts:${spread.index}`;
      group.visible = false;
      this.cutoutsRoot.add(group);
      this.spreadCutoutGroups.set(spread.index, group);

      const list: PopupCutout[] = [];
      const cutouts = spread.cutouts ?? [];
      const { leftTopY, rightTopY } = this.getStackTopHeights(spread.index);

      const anchors = cutouts.map((meta) => ({
        meta,
        anchor: mapCutoutAnchorToPage(meta, leftTopY, rightTopY),
      }));

      for (const { meta, anchor } of anchors) {
        // Compute rear clearance so paper struts stay on-page AND never clip cutouts behind
        const roomToTopEdge = Math.max(0.28, (anchor.z - -BOOK_METRICS.pageHeight * 0.48) * 0.45);
        let rearClearance = roomToTopEdge;
        for (const other of anchors) {
          if (other.meta.id === meta.id) continue;
          const dz = anchor.z - other.anchor.z;
          const horizontalOverlap =
            Math.abs(anchor.x - other.anchor.x) < (meta.width + other.meta.width) * 0.48;
          if (dz > 0.02 && horizontalOverlap) {
            rearClearance = Math.min(rearClearance, Math.max(0.14, dz - 0.07));
          }
        }

        const cutout = new PopupCutout(meta, this.textures, rearClearance);
        cutout.setBaseAnchor(anchor.x, anchor.y + 0.004, anchor.z);
        group.add(cutout.group);
        list.push(cutout);

        // Fire-and-forget async texture load (gracefully stays hidden if asset missing)
        void cutout.loadTexture(this.loader, this.assetBaseUrl, this.maxAnisotropy);
      }

      this.spreadCutouts.set(spread.index, list);
    }
  }

  private getStackTopHeights(spreadIndex: number): {
    leftThickness: number;
    rightThickness: number;
    leftTopY: number;
    rightTopY: number;
  } {
    const total = BOOK_METRICS.pageBlockThickness;
    const count = Math.max(1, this.manifest.spreads.length);
    if (spreadIndex <= 0) {
      return {
        leftThickness: 0.002,
        rightThickness: total,
        leftTopY: BOOK_METRICS.coverThickness,
        rightTopY: BOOK_METRICS.coverThickness + total,
      };
    }
    const frac = (spreadIndex - 0.5) / count;
    const leftThickness = Math.max(0.03, total * frac);
    const rightThickness = Math.max(0.03, total * (1 - frac));
    return {
      leftThickness,
      rightThickness,
      leftTopY: BOOK_METRICS.coverThickness + leftThickness,
      rightTopY: BOOK_METRICS.coverThickness + rightThickness,
    };
  }

  private loadCoverTexture(): void {
    const cover = this.manifest.cover;
    const webpUrl = resolveAssetUrl(this.assetBaseUrl, cover.page.webp);
    const pngUrl = resolveAssetUrl(this.assetBaseUrl, cover.page.png);
    const coverAspect = BOOK_METRICS.coverWidth / BOOK_METRICS.coverHeight;

    const onImage = (img: HTMLImageElement) => {
      if (this.isDisposed) return;
      this.coverFittedTexture?.dispose();
      this.coverFittedTexture = createFittedCoverTexture(img, coverAspect, this.maxAnisotropy);
      this.frontCoverArtMat.map = this.coverFittedTexture;
      this.frontCoverArtMat.needsUpdate = true;
    };

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => onImage(img);
    img.onerror = () => {
      const fallback = new Image();
      fallback.crossOrigin = 'anonymous';
      fallback.onload = () => onImage(fallback);
      fallback.src = pngUrl;
    };
    img.src = webpUrl;
  }

  private preloadAllSpreads(): void {
    for (const spread of this.manifest.spreads) {
      this.ensureSpreadTextures(spread);
    }
  }

  private ensureSpreadTextures(spread: SpreadEntry): SpreadTextureSlot {
    let slot = this.spreadTextures.get(spread.index);
    if (!slot) {
      slot = {
        withCalligraphy: null,
        baseNoCalligraphy: null,
        loadingWithCalligraphy: false,
        loadingBase: false,
      };
      this.spreadTextures.set(spread.index, slot);
    }

    if (!slot.withCalligraphy && !slot.loadingWithCalligraphy) {
      slot.loadingWithCalligraphy = true;
      const webpUrl = resolveAssetUrl(this.assetBaseUrl, spread.page.webp);
      const pngUrl = resolveAssetUrl(this.assetBaseUrl, spread.page.png);

      const onTex = (tex: THREE.Texture) => {
        if (this.isDisposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = this.maxAnisotropy;
        slot!.withCalligraphy = tex;
        slot!.loadingWithCalligraphy = false;
        this.syncDisplayedPageTextures();
      };

      this.loader.load(webpUrl, onTex, undefined, () => {
        this.loader.load(pngUrl, onTex, undefined, () => {
          slot!.loadingWithCalligraphy = false;
        });
      });
    }

    if (spread.baseImage && !slot.baseNoCalligraphy && !slot.loadingBase) {
      slot.loadingBase = true;
      const baseUrl = resolveAssetUrl(this.assetBaseUrl, spread.baseImage);
      this.loader.load(
        baseUrl,
        (tex) => {
          if (this.isDisposed) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = this.maxAnisotropy;
          slot!.baseNoCalligraphy = tex;
          slot!.loadingBase = false;
          this.syncDisplayedPageTextures();
        },
        undefined,
        () => {
          slot!.loadingBase = false;
        },
      );
    }

    return slot;
  }

  private getSpreadTexture(spreadIndex: number): THREE.Texture | null {
    const slot = this.spreadTextures.get(spreadIndex);
    if (!slot) return null;
    if (!this.calligraphyEnabled && slot.baseNoCalligraphy) {
      return slot.baseNoCalligraphy;
    }
    return slot.withCalligraphy ?? slot.baseNoCalligraphy;
  }

  private syncDisplayedPageTextures(): void {
    const leftTex = this.getSpreadTexture(this.displayedLeftSpread);
    const rightTex = this.getSpreadTexture(this.displayedRightSpread);

    if (leftTex && this.leftPageMat.map !== leftTex) {
      this.leftPageMat.map = leftTex;
      this.leftPageMat.needsUpdate = true;
    }
    if (rightTex && this.rightPageMat.map !== rightTex) {
      this.rightPageMat.map = rightTex;
      this.rightPageMat.needsUpdate = true;
    }
  }

  private syncBookGeometryPose(): void {
    const { coverWidth, coverThickness, pageWidth, pageBlockThickness } = BOOK_METRICS;
    const open = this.openCoverFactor; // 0 = closed, 1 = fully open

    // Center the closed book horizontally (-coverWidth/2) and center open spread at x = 0
    this.root.position.x = -coverWidth * 0.5 * (1 - open);

    // Front cover swings 0 -> +π around +Z, pivot lowering smoothly so open board rests flush on y=0
    this.frontCoverPivot.rotation.z = open * Math.PI;
    this.frontCoverPivot.position.y =
      coverThickness + pageBlockThickness * (1 - open);

    // Spine shifts smoothly down to cradle the open binding
    this.spineGroup.position.y =
      coverThickness + pageBlockThickness * (0.5 - 0.34 * open);
    this.spineGroup.scale.set(1, 1 - 0.35 * open, 1);

    // Left & right page stacks
    const effectiveSpread = this.flip.phase === 'turning' ? this.flip.toSpread : this.currentSpread;
    const stacks = this.getStackTopHeights(open < 0.15 ? 0 : Math.max(1, effectiveSpread));

    const leftVisible = open > 0.22;
    this.leftStackMesh.visible = leftVisible;
    this.leftPageMesh.visible = leftVisible;

    if (leftVisible) {
      const hLeft = stacks.leftThickness * Math.min(1, (open - 0.22) / 0.5);
      this.leftStackMesh.scale.set(1, Math.max(0.01, hLeft), 1);
      this.leftStackMesh.position.set(
        -pageWidth * 0.5,
        coverThickness + hLeft * 0.5,
        0,
      );
      this.leftPageMesh.position.set(0, coverThickness + hLeft + 0.004, 0);
    }

    const hRight =
      open < 0.22
        ? pageBlockThickness
        : THREE.MathUtils.lerp(pageBlockThickness, stacks.rightThickness, open);
    this.rightStackMesh.scale.set(1, Math.max(0.01, hRight), 1);
    this.rightStackMesh.position.set(
      pageWidth * 0.5,
      coverThickness + hRight * 0.5,
      0,
    );
    this.rightPageMesh.visible = open > 0.05;
    this.rightPageMesh.position.set(0, coverThickness + hRight + 0.004, 0);

    // Update index tab positions (stay neatly tucked along right/left fore-edge)
    const activeSpread = this.currentSpread;
    for (const tab of this.indexTabs) {
      const onLeft = open > 0.65 && activeSpread > 0 && tab.spreadIndex < activeSpread;
      tab.sideSign = onLeft ? -1 : 1;
      const isCurrent = tab.spreadIndex === activeSpread;
      const baseEdge = pageWidth + 0.06;
      const outBonus = (isCurrent ? 0.055 : 0) + (tab.hovered ? 0.045 : 0);
      tab.targetX = tab.sideSign * (baseEdge + outBonus);

      const stackTop = onLeft ? coverThickness + stacks.leftThickness : coverThickness + hRight;
      const tabFraction = (tab.spreadIndex - 0.5) / Math.max(1, this.manifest.spreads.length);
      const tabY = Math.max(
        coverThickness + 0.025,
        stackTop - 0.02 - (1 - tabFraction) * 0.04,
      );
      tab.mesh.position.y = tabY;
      tab.mesh.position.z = tab.baseZ;
    }

    // Re-anchor current spread cutouts tightly to curved page top
    if (this.currentSpread > 0) {
      this.reanchorSpreadCutouts(this.currentSpread, coverThickness + stacks.leftThickness, coverThickness + hRight);
    }
  }

  private reanchorSpreadCutouts(spreadIndex: number, leftTopY: number, rightTopY: number): void {
    const cutouts = this.spreadCutouts.get(spreadIndex);
    if (!cutouts) return;
    for (const c of cutouts) {
      const anchor = mapCutoutAnchorToPage(c.meta, leftTopY, rightTopY);
      c.setBaseAnchor(anchor.x, anchor.y + 0.004, anchor.z);
    }
  }

  private syncCutoutVisibilityForSpread(spreadIndex: number, progress: number): void {
    for (const [idx, group] of this.spreadCutoutGroups.entries()) {
      const active = idx === spreadIndex && spreadIndex > 0;
      group.visible = active;
      if (active) {
        const list = this.spreadCutouts.get(idx) ?? [];
        const effective = this.popupEnabled ? progress : 0;
        for (const c of list) {
          c.setOpenProgress(effective, true);
        }
      }
    }
  }

  /**
   * Smoothly navigates to spreadIndex (0 = closed cover, 1..N = open spread).
   */
  public goToSpread(targetSpread: number): boolean {
    const clamped = Math.max(0, Math.min(this.manifest.spreads.length, Math.round(targetSpread)));
    if (clamped === this.currentSpread && this.flip.phase === 'idle') {
      return false;
    }
    if (this.flip.phase !== 'idle' && clamped === this.flip.toSpread) {
      return false;
    }

    const fromSpread = this.flip.phase === 'idle' ? this.currentSpread : this.flip.toSpread;
    const direction: 1 | -1 = clamped >= fromSpread ? 1 : -1;
    const fromCover = fromSpread === 0;
    const toCover = clamped === 0;

    this.flip = {
      phase: fromCover || !this.popupEnabled ? 'turning' : 'fold-down',
      elapsed: 0,
      fromSpread,
      toSpread: clamped,
      direction,
      fromCover,
      toCover,
      swappedUnderlying: false,
    };

    this.callbacks.onFlipStart?.(fromSpread, clamped);

    if (this.flip.phase === 'turning') {
      this.beginTurningPhase();
    } else {
      this.callbacks.onPopupRustleSound?.();
    }

    return true;
  }

  private beginTurningPhase(): void {
    this.flip.phase = 'turning';
    this.flip.elapsed = 0;
    this.flip.swappedUnderlying = false;

    // Ensure outgoing cutouts are completely tucked flat
    if (this.flip.fromSpread > 0) {
      this.syncCutoutVisibilityForSpread(this.flip.fromSpread, 0);
      const oldGroup = this.spreadCutoutGroups.get(this.flip.fromSpread);
      if (oldGroup) oldGroup.visible = false;
    }

    this.callbacks.onFlipTurnSound?.();

    const { fromSpread, toSpread, fromCover, toCover, direction } = this.flip;

    if (fromCover && !toCover) {
      // Opening cover directly to spread `toSpread`
      this.displayedLeftSpread = toSpread;
      this.displayedRightSpread = toSpread;
      this.syncDisplayedPageTextures();
      this.turningLeafGroup.visible = false;
      return;
    }

    if (toCover) {
      this.turningLeafGroup.visible = false;
      return;
    }

    // Open-to-open spread turn using flexible turning leaf
    const forward = direction === 1;
    const frontTex = this.getSpreadTexture(forward ? fromSpread : toSpread);
    const backTex = this.getSpreadTexture(forward ? toSpread : fromSpread);

    this.turningFrontMat.map = frontTex;
    this.turningFrontMat.needsUpdate = true;
    this.turningBackMat.map = backTex;
    this.turningBackMat.needsUpdate = true;

    if (forward) {
      // Right page lifts off -> reveal destination right half underneath immediately
      this.displayedLeftSpread = fromSpread;
      this.displayedRightSpread = toSpread;
    } else {
      // Left page lifts off -> reveal destination left half underneath immediately
      this.displayedLeftSpread = toSpread;
      this.displayedRightSpread = fromSpread;
    }
    this.syncDisplayedPageTextures();

    const stacks = this.getStackTopHeights(fromSpread);
    const pivotY = BOOK_METRICS.coverThickness + Math.max(stacks.leftThickness, stacks.rightThickness) + 0.008;
    this.updateTurningLeafVertices(forward ? 0 : 1, pivotY);
    this.turningLeafGroup.visible = true;
  }

  private finishTurningPhase(): void {
    const { toSpread, toCover } = this.flip;
    this.turningLeafGroup.visible = false;
    this.currentSpread = toSpread;

    if (toCover) {
      this.openCoverFactor = 0;
      this.syncBookGeometryPose();
      this.syncCutoutVisibilityForSpread(0, 0);
      this.flip.phase = 'idle';
      this.callbacks.onFlipComplete?.(0);
      return;
    }

    this.openCoverFactor = 1;
    this.displayedLeftSpread = toSpread;
    this.displayedRightSpread = toSpread;
    this.syncDisplayedPageTextures();
    this.syncBookGeometryPose();

    if (this.popupEnabled) {
      this.popupMasterProgress = 1;
      this.flip.phase = 'pop-up';
      this.flip.elapsed = 0;
      this.syncCutoutVisibilityForSpread(toSpread, 0);
      this.callbacks.onPopupRustleSound?.();
    } else {
      this.popupMasterProgress = 0;
      this.syncCutoutVisibilityForSpread(toSpread, 0);
      this.flip.phase = 'idle';
      this.callbacks.onFlipComplete?.(toSpread);
    }
  }

  public update(dt: number): void {
    const safeDt = Math.min(dt, 0.05);

    // 1. Update page-turn state machine
    if (this.flip.phase === 'fold-down') {
      const duration = 0.24;
      this.flip.elapsed += safeDt;
      const t = Math.min(1, this.flip.elapsed / duration);
      const p = 1 - easeInOutCubic(t);
      const list = this.spreadCutouts.get(this.flip.fromSpread) ?? [];
      for (const c of list) {
        c.setOpenProgress(p, false);
      }
      if (t >= 1) {
        this.beginTurningPhase();
      }
    } else if (this.flip.phase === 'turning') {
      const { fromCover, toCover, direction, fromSpread, toSpread } = this.flip;
      const duration = fromCover || toCover ? 0.88 : 0.78;
      this.flip.elapsed += safeDt;
      const t = Math.min(1, this.flip.elapsed / duration);
      const eased = easeInOutCubic(t);

      if (fromCover && !toCover) {
        this.openCoverFactor = eased;
        this.syncBookGeometryPose();
      } else if (toCover) {
        this.openCoverFactor = 1 - eased;
        this.syncBookGeometryPose();
      } else {
        const stacks = this.getStackTopHeights(
          Math.round(THREE.MathUtils.lerp(fromSpread, toSpread, eased)),
        );
        const pivotY =
          BOOK_METRICS.coverThickness +
          Math.max(stacks.leftThickness, stacks.rightThickness) +
          0.008;
        const leafP = direction === 1 ? eased : 1 - eased;
        this.updateTurningLeafVertices(leafP, pivotY);
      }

      if (t >= 1) {
        this.finishTurningPhase();
      }
    } else if (this.flip.phase === 'pop-up') {
      const duration = 0.62;
      this.flip.elapsed += safeDt;
      const t = Math.min(1, this.flip.elapsed / duration);
      const list = this.spreadCutouts.get(this.currentSpread) ?? [];

      // Staggered depth-layer choreography: layer 1 (bg) -> layer 2 (mid) -> layer 3 (fg)
      for (const c of list) {
        const delay = (c.meta.layer - 1) * 0.14;
        const localT = Math.max(0, Math.min(1, (t - delay) / (1 - delay)));
        c.setOpenProgress(easeOutCubic(localT), true);
      }

      if (t >= 1) {
        for (const c of list) {
          c.setOpenProgress(1, true);
        }
        this.flip.phase = 'idle';
        this.callbacks.onFlipComplete?.(this.currentSpread);
      }
    } else if (this.currentSpread > 0) {
      // Smoothly animate live popupEnabled toggle when idle
      const target = this.popupEnabled ? 1 : 0;
      if (Math.abs(this.popupMasterProgress - target) > 0.001) {
        const step = safeDt * 2.8;
        this.popupMasterProgress =
          target > this.popupMasterProgress
            ? Math.min(target, this.popupMasterProgress + step)
            : Math.max(target, this.popupMasterProgress - step);
        const list = this.spreadCutouts.get(this.currentSpread) ?? [];
        for (const c of list) {
          const delay = (c.meta.layer - 1) * 0.1;
          const localP = Math.max(
            0,
            Math.min(1, (this.popupMasterProgress - delay) / (1 - delay)),
          );
          c.setOpenProgress(localP, target === 1);
        }
      }
    }

    // 2. Smoothly slide index tabs & hover cutouts
    const tabLerp = Math.min(1, safeDt * 12);
    for (const tab of this.indexTabs) {
      tab.currentX += (tab.targetX - tab.currentX) * tabLerp;
      tab.mesh.position.x = tab.currentX;
    }

    if (this.currentSpread > 0 && this.flip.phase === 'idle') {
      const list = this.spreadCutouts.get(this.currentSpread) ?? [];
      for (const c of list) {
        c.updateHover(safeDt);
      }
    }
  }

  public setPopupEnabled(enabled: boolean): void {
    if (this.popupEnabled === enabled) return;
    this.popupEnabled = enabled;
    if (this.flip.phase === 'idle' && this.currentSpread > 0) {
      this.callbacks.onPopupRustleSound?.();
    }
  }

  public setCalligraphyEnabled(enabled: boolean): void {
    if (this.calligraphyEnabled === enabled) return;
    this.calligraphyEnabled = enabled;
    this.syncDisplayedPageTextures();
  }

  public setHoveredTab(spreadIndex: number | null): void {
    for (const tab of this.indexTabs) {
      tab.hovered = tab.spreadIndex === spreadIndex;
    }
    this.syncBookGeometryPose();
  }

  public getCurrentSpread(): number {
    return this.currentSpread;
  }

  public getTotalSpreads(): number {
    return this.manifest.spreads.length;
  }

  public isFlipping(): boolean {
    return this.flip.phase !== 'idle';
  }

  public getActiveCutoutRaycastTargets(): THREE.Object3D[] {
    if (this.currentSpread <= 0 || this.flip.phase !== 'idle' || !this.popupEnabled) {
      return [];
    }
    const list = this.spreadCutouts.get(this.currentSpread) ?? [];
    const targets: THREE.Object3D[] = [];
    for (const c of list) {
      targets.push(...c.getRaycastTargets());
    }
    return targets;
  }

  public getActiveCutouts(): PopupCutout[] {
    if (this.currentSpread <= 0) return [];
    return this.spreadCutouts.get(this.currentSpread) ?? [];
  }

  public getIndexTabRaycastTargets(): THREE.Object3D[] {
    return this.indexTabs.map((t) => t.mesh);
  }

  public getFrontCoverRaycastTargets(): THREE.Object3D[] {
    if (this.currentSpread !== 0 || this.flip.phase !== 'idle') return [];
    return [this.frontCoverArtMesh];
  }

  public dispose(): void {
    this.isDisposed = true;
    for (const list of this.spreadCutouts.values()) {
      for (const c of list) c.dispose();
    }
    this.spreadCutouts.clear();

    for (const slot of this.spreadTextures.values()) {
      slot.withCalligraphy?.dispose();
      slot.baseNoCalligraphy?.dispose();
    }
    this.spreadTextures.clear();

    this.coverFittedTexture?.dispose();
    for (const tex of this.tabTextures) tex.dispose();
    for (const geo of this.disposableGeometries) geo.dispose();
    for (const mat of this.disposableMaterials) mat.dispose();
  }
}
