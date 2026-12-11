import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { BookRig } from './BookRig';
import type { PopupCutout } from './PopupCutout';
import { SoundEngine } from './SoundEngine';
import { createProceduralTexturePack, type ProceduralTexturePack } from './textures';
import type {
  BookSceneOptions,
  BookSceneState,
  CameraPreset,
  CutoutMeta,
  HoveredCutoutInfo,
} from './types';

export interface CameraPresetConfig {
  position: readonly [number, number, number];
  target: readonly [number, number, number];
}

/**
 * Studio photography camera presets tailored for 34° FOV and 6.4 × 3.6 open book.
 */
export const CAMERA_PRESETS: Record<CameraPreset, CameraPresetConfig> = {
  /** Closed Song indigo hardcover 3/4 hero showcase (framed cleanly above bottom toolbar) */
  cover: {
    position: [0.46, 5.75, 5.65],
    target: [0.0, 0.0, 0.34],
  },
  /** Classic low 3/4 diorama angle showcasing 3-layer pop-ups & contoured shadows */
  diorama: {
    position: [0.35, 3.75, 6.85],
    target: [0.0, 0.48, 0.05],
  },
  /** Dramatic rear 3/4 paper-craft inspection angle showcasing cardstock backs & paper struts */
  rear: {
    position: [-3.25, 3.25, -6.05],
    target: [0.0, 0.56, 0.08],
  },
  /** Editorial flat-lay overhead view for inspecting full 16:9 painting & calligraphy */
  top: {
    position: [0.0, 8.85, 1.35],
    target: [0.0, 0.1, 0.0],
  },
};

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

interface CameraTween {
  active: boolean;
  elapsed: number;
  duration: number;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
}

export class BookScene {
  private readonly container: HTMLElement;
  private readonly onStateChange?: (state: BookSceneState) => void;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly textures: ProceduralTexturePack;
  private readonly rig: BookRig;
  private readonly sound: SoundEngine;

  private readonly floorMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();

  private readonly resizeObserver: ResizeObserver;
  private rafId = 0;
  private lastTime = 0;
  private isDisposed = false;

  private state: BookSceneState;
  private hoveredCutoutInstance: PopupCutout | null = null;
  private hoveredTabSpread: number | null = null;
  private pointerDownPos = { x: 0, y: 0 };

  private cameraTween: CameraTween = {
    active: false,
    elapsed: 0,
    duration: 0.85,
    fromPos: new THREE.Vector3(),
    toPos: new THREE.Vector3(),
    fromTarget: new THREE.Vector3(),
    toTarget: new THREE.Vector3(),
  };

  constructor(options: BookSceneOptions) {
    this.container = options.container;
    this.onStateChange = options.onStateChange;

    const initialSpread = Math.max(
      0,
      Math.min(options.manifest.spreads.length, options.initialSpread ?? 0),
    );
    const initialPreset: CameraPreset = initialSpread === 0 ? 'cover' : 'diorama';

    this.state = {
      currentSpread: initialSpread,
      isFlipping: false,
      popupEnabled: true,
      calligraphyEnabled: true,
      autoOrbit: false,
      soundEnabled: false,
      preset: initialPreset,
      hoveredCutout: null,
    };

    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);

    // 1. Studio Scene & Warm Museum Ivory Backdrop (#F4EFE6)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf4efe6);
    this.scene.fog = new THREE.Fog(0xf4efe6, 18, 36);

    // 2. Camera
    this.camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 60);

    // 3. Renderer (PCFSoftShadowMap + ACESFilmic + SRGB)
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // 4. Warm Museum Studio 3-Point Lighting
    const hemiLight = new THREE.HemisphereLight(0xfffbf2, 0xddd2c0, 1.08);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff6e5, 1.55);
    keyLight.position.set(-3.8, 7.2, 5.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -5.2;
    keyLight.shadow.camera.right = 5.2;
    keyLight.shadow.camera.top = 4.6;
    keyLight.shadow.camera.bottom = -4.6;
    keyLight.shadow.camera.near = 1.0;
    keyLight.shadow.camera.far = 22.0;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.014;
    keyLight.shadow.radius = 2.4;
    this.scene.add(keyLight);

    // Rear / rim craft light illuminating matte warm-ivory cardstock backs & paper struts
    const rimLight = new THREE.DirectionalLight(0xfff8ec, 1.05);
    rimLight.position.set(-1.6, 5.6, -6.2);
    this.scene.add(rimLight);

    // Subtle front fill to keep deep Song indigo linen & foreground cutouts legible
    const fillLight = new THREE.DirectionalLight(0xfff9ef, 0.28);
    fillLight.position.set(3.6, 3.2, 4.5);
    this.scene.add(fillLight);

    // 5. Invisible Shadow-Receiving Studio Tabletop (y = 0)
    const floorGeo = new THREE.PlaneGeometry(36, 36);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.ShadowMaterial({
      color: 0x2a2118,
      opacity: 0.17,
    });
    this.floorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorMesh.position.y = 0;
    this.floorMesh.receiveShadow = true;
    this.scene.add(this.floorMesh);

    // 6. OrbitControls (full 360° orbit to inspect rear cardstock & paper struts)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 14.5;
    this.controls.minPolarAngle = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.475; // never clip below table
    this.controls.autoRotate = false;
    this.controls.autoRotateSpeed = 0.72;
    this.controls.addEventListener('start', this.handleControlsStart);

    // 7. Sound Engine & Procedural Paper Craft Textures & Book Rig
    this.sound = new SoundEngine();
    this.textures = createProceduralTexturePack();
    const maxAnisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.rig = new BookRig({
      manifest: options.manifest,
      assetBaseUrl: options.assetBaseUrl ?? './book',
      textures: this.textures,
      maxAnisotropy,
      initialSpread,
      callbacks: {
        onFlipStart: (_from, to) => {
          this.clearHover();
          this.state.isFlipping = true;
          // Auto-frame cover <-> diorama cleanly on open/close transitions
          if (to === 0 && this.state.preset !== 'cover') {
            this.setCameraPreset('cover');
          } else if (to > 0 && this.state.preset === 'cover') {
            this.setCameraPreset('diorama');
          }
          this.emitState();
        },
        onFlipTurnSound: () => {
          this.sound.playPageTurn();
        },
        onPopupRustleSound: () => {
          this.sound.playPopupRustle();
        },
        onFlipComplete: (spread) => {
          this.state.currentSpread = spread;
          this.state.isFlipping = false;
          this.emitState();
        },
      },
    });
    this.scene.add(this.rig.root);

    // Apply initial camera pose immediately (no initial jump)
    this.applyPresetImmediate(initialPreset);

    // 8. Listeners & ResizeObserver
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);

    this.resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || this.isDisposed) return;
      const w = Math.max(entry.contentRect.width, 1);
      const h = Math.max(entry.contentRect.height, 1);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    });
    this.resizeObserver.observe(this.container);

    // Start render loop
    this.lastTime = performance.now();
    this.emitState();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private getResponsiveDistanceScale(): number {
    const aspect = this.camera.aspect || 16 / 9;
    // Gently pull camera back on portrait/narrow screens so the 16:9 open book fits cleanly
    if (aspect < 1.15) {
      return THREE.MathUtils.clamp(1.38 / Math.max(0.55, aspect), 1.0, 1.95);
    }
    if (aspect < 1.5) {
      return THREE.MathUtils.lerp(1.22, 1.0, (aspect - 1.15) / 0.35);
    }
    return 1.0;
  }

  private getPresetVectors(preset: CameraPreset): { pos: THREE.Vector3; target: THREE.Vector3 } {
    const cfg = CAMERA_PRESETS[preset];
    const target = new THREE.Vector3(cfg.target[0], cfg.target[1], cfg.target[2]);
    const rawPos = new THREE.Vector3(cfg.position[0], cfg.position[1], cfg.position[2]);
    const scale = this.getResponsiveDistanceScale();
    const pos = target.clone().add(rawPos.sub(target).multiplyScalar(scale));
    return { pos, target };
  }

  private applyPresetImmediate(preset: CameraPreset): void {
    const { pos, target } = this.getPresetVectors(preset);
    this.camera.position.copy(pos);
    this.controls.target.copy(target);
    this.controls.update();
    this.cameraTween.active = false;
  }

  private handleControlsStart = (): void => {
    // Yield camera tween immediately when the user grabs the scene to orbit
    this.cameraTween.active = false;
  };

  private updatePointerNdc(event: PointerEvent): DOMRect {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.pointerNdc.y = -((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    return rect;
  }

  private handlePointerMove = (event: PointerEvent): void => {
    if (this.isDisposed) return;
    const rect = this.updatePointerNdc(event);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    // 1. Check clickable index tabs first
    const tabHits = this.raycaster.intersectObjects(this.rig.getIndexTabRaycastTargets(), false);
    const nextTabSpread =
      tabHits.length > 0 ? (tabHits[0].object.userData.targetSpread as number | undefined) ?? null : null;

    if (nextTabSpread !== this.hoveredTabSpread) {
      this.hoveredTabSpread = nextTabSpread;
      this.rig.setHoveredTab(nextTabSpread);
    }

    // 2. Check closed front cover hover (clickable to open!)
    const coverHits =
      nextTabSpread === null
        ? this.raycaster.intersectObjects(this.rig.getFrontCoverRaycastTargets(), false)
        : [];

    // 3. Check active spread 3D pop-up cutouts
    const cutoutTargets = this.rig.getActiveCutoutRaycastTargets();
    const cutoutHits =
      nextTabSpread === null && cutoutTargets.length > 0
        ? this.raycaster.intersectObjects(cutoutTargets, false)
        : [];

    let nextCutoutInstance: PopupCutout | null = null;
    let nextHoveredInfo: HoveredCutoutInfo | null = null;

    if (cutoutHits.length > 0) {
      const hitObj = cutoutHits[0].object;
      const meta = hitObj.userData.cutoutMeta as CutoutMeta | undefined;
      const instance = hitObj.userData.cutoutInstance as PopupCutout | undefined;
      if (meta && instance) {
        nextCutoutInstance = instance;
        nextHoveredInfo = {
          id: meta.id,
          name: meta.name,
          subtitle: meta.subtitle,
          screenX: event.clientX - rect.left,
          screenY: event.clientY - rect.top,
        };
      }
    }

    if (nextCutoutInstance !== this.hoveredCutoutInstance) {
      this.hoveredCutoutInstance?.setHovered(false);
      this.hoveredCutoutInstance = nextCutoutInstance;
      this.hoveredCutoutInstance?.setHovered(true);
    }

    // Cursor feedback
    this.renderer.domElement.style.cursor =
      nextTabSpread !== null || coverHits.length > 0
        ? 'pointer'
        : nextCutoutInstance !== null
          ? 'default'
          : 'grab';

    const prev = this.state.hoveredCutout;
    const changed =
      prev?.id !== nextHoveredInfo?.id ||
      (prev &&
        nextHoveredInfo &&
        (Math.abs(prev.screenX - nextHoveredInfo.screenX) > 2 ||
          Math.abs(prev.screenY - nextHoveredInfo.screenY) > 2));

    if (changed) {
      this.state.hoveredCutout = nextHoveredInfo;
      this.emitState();
    }
  };

  private handlePointerLeave = (): void => {
    this.clearHover();
  };

  private handlePointerDown = (event: PointerEvent): void => {
    this.pointerDownPos = { x: event.clientX, y: event.clientY };
  };

  private handlePointerUp = (event: PointerEvent): void => {
    if (this.isDisposed) return;
    const dist = Math.hypot(
      event.clientX - this.pointerDownPos.x,
      event.clientY - this.pointerDownPos.y,
    );
    if (dist > 6) return; // user was orbiting, not clicking

    this.updatePointerNdc(event);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    // Click an index tab -> jump straight to that spread
    const tabHits = this.raycaster.intersectObjects(this.rig.getIndexTabRaycastTargets(), false);
    if (tabHits.length > 0) {
      const target = tabHits[0].object.userData.targetSpread as number | undefined;
      if (typeof target === 'number') {
        this.goToSpread(target);
        return;
      }
    }

    // Click closed front cover -> open to Spread 1
    const coverHits = this.raycaster.intersectObjects(this.rig.getFrontCoverRaycastTargets(), false);
    if (coverHits.length > 0) {
      this.goToSpread(1);
    }
  };

  private clearHover(): void {
    let dirty = false;
    if (this.hoveredCutoutInstance) {
      this.hoveredCutoutInstance.setHovered(false);
      this.hoveredCutoutInstance = null;
    }
    if (this.hoveredTabSpread !== null) {
      this.hoveredTabSpread = null;
      this.rig.setHoveredTab(null);
    }
    if (this.state.hoveredCutout !== null) {
      this.state.hoveredCutout = null;
      dirty = true;
    }
    if (dirty) {
      this.emitState();
    }
  }

  private emitState(): void {
    this.onStateChange?.({
      ...this.state,
      hoveredCutout: this.state.hoveredCutout ? { ...this.state.hoveredCutout } : null,
    });
  }

  private tick = (now: number): void => {
    if (this.isDisposed) return;
    this.rafId = requestAnimationFrame(this.tick);

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    // 1. Update book rig & pop-up paper craft kinematics
    this.rig.update(dt);

    // 2. Update smooth camera preset tween
    if (this.cameraTween.active) {
      this.cameraTween.elapsed += dt;
      const t = Math.min(1, this.cameraTween.elapsed / this.cameraTween.duration);
      const eased = easeInOutCubic(t);
      this.camera.position.lerpVectors(this.cameraTween.fromPos, this.cameraTween.toPos, eased);
      this.controls.target.lerpVectors(
        this.cameraTween.fromTarget,
        this.cameraTween.toTarget,
        eased,
      );
      if (t >= 1) {
        this.cameraTween.active = false;
      }
    }

    // 3. Update OrbitControls & render
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  // ==================== Public API ====================

  public getState(): BookSceneState {
    return {
      ...this.state,
      hoveredCutout: this.state.hoveredCutout ? { ...this.state.hoveredCutout } : null,
    };
  }

  public goToSpread(index: number): void {
    this.rig.goToSpread(index);
  }

  public nextSpread(): void {
    const next = Math.min(this.rig.getTotalSpreads(), this.rig.getCurrentSpread() + 1);
    this.rig.goToSpread(next);
  }

  public prevSpread(): void {
    const prev = Math.max(0, this.rig.getCurrentSpread() - 1);
    this.rig.goToSpread(prev);
  }

  public setCameraPreset(preset: CameraPreset): void {
    const { pos, target } = this.getPresetVectors(preset);
    this.cameraTween = {
      active: true,
      elapsed: 0,
      duration: 0.85,
      fromPos: this.camera.position.clone(),
      toPos: pos,
      fromTarget: this.controls.target.clone(),
      toTarget: target,
    };
    this.state.preset = preset;
    this.emitState();
  }

  public setPopupEnabled(enabled: boolean): void {
    if (this.state.popupEnabled === enabled) return;
    this.state.popupEnabled = enabled;
    this.rig.setPopupEnabled(enabled);
    if (!enabled) {
      this.clearHover();
    }
    this.emitState();
  }

  public setCalligraphyEnabled(enabled: boolean): void {
    if (this.state.calligraphyEnabled === enabled) return;
    this.state.calligraphyEnabled = enabled;
    this.rig.setCalligraphyEnabled(enabled);
    this.emitState();
  }

  public setAutoOrbit(enabled: boolean): void {
    if (this.state.autoOrbit === enabled) return;
    this.state.autoOrbit = enabled;
    this.controls.autoRotate = enabled;
    this.emitState();
  }

  public setSoundEnabled(enabled: boolean): void {
    if (this.state.soundEnabled === enabled) return;
    this.state.soundEnabled = enabled;
    this.sound.setEnabled(enabled);
    this.emitState();
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;

    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.controls.removeEventListener('start', this.handleControlsStart);
    this.controls.dispose();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerleave', this.handlePointerLeave);
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);

    this.rig.dispose();
    this.textures.dispose();
    this.sound.dispose();
    this.floorMesh.geometry.dispose();
    this.floorMesh.material.dispose();

    this.renderer.dispose();
    dom.remove();
  }
}
