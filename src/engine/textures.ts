import * as THREE from 'three';

/** Deterministic fast PRNG for reproducible organic paper grain. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ProceduralTexturePack {
  cardstockColor: THREE.CanvasTexture;
  cardstockBump: THREE.CanvasTexture;
  linenColor: THREE.CanvasTexture;
  linenBump: THREE.CanvasTexture;
  pageEdgeColor: THREE.CanvasTexture;
  endpaperColor: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Generates warm cold-press 300gsm watercolor cardstock color & bump textures.
 */
function createCardstockTextures(): { color: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const colorCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rand = mulberry32(104729);

  if (cCtx && bCtx) {
    const cImg = cCtx.createImageData(size, size);
    const bImg = bCtx.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        // Soft cold-press tooth + fine organic fibers
        const wave =
          Math.sin(x * 0.21 + y * 0.08) * 2.2 +
          Math.cos(y * 0.19 - x * 0.07) * 2.0;
        const grain = (rand() - 0.5) * 11 + wave;
        const fiber = rand() > 0.985 ? -8 : 0;

        // Warm matte cream cardstock base (#EFEAE0 -> 239, 234, 224)
        cImg.data[idx] = Math.max(0, Math.min(255, Math.round(240 + grain + fiber)));
        cImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(235 + grain * 0.95 + fiber)));
        cImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(225 + grain * 0.9 + fiber * 0.8)));
        cImg.data[idx + 3] = 255;

        const bumpVal = Math.max(0, Math.min(255, Math.round(128 + grain * 4.5 + fiber * 3)));
        bImg.data[idx] = bumpVal;
        bImg.data[idx + 1] = bumpVal;
        bImg.data[idx + 2] = bumpVal;
        bImg.data[idx + 3] = 255;
      }
    }
    cCtx.putImageData(cImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);

    // Subtle delicate paper pulp fibers
    cCtx.strokeStyle = 'rgba(182, 168, 146, 0.16)';
    cCtx.lineWidth = 0.7;
    for (let i = 0; i < 90; i++) {
      const fx = rand() * size;
      const fy = rand() * size;
      const angle = rand() * Math.PI * 2;
      const len = 4 + rand() * 10;
      cCtx.beginPath();
      cCtx.moveTo(fx, fy);
      cCtx.lineTo(fx + Math.cos(angle) * len, fy + Math.sin(angle) * len);
      cCtx.stroke();
    }
  }

  const color = new THREE.CanvasTexture(colorCanvas);
  color.colorSpace = THREE.SRGBColorSpace;
  color.wrapS = THREE.RepeatWrapping;
  color.wrapT = THREE.RepeatWrapping;
  color.repeat.set(2, 2);

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(2, 2);

  return { color, bump };
}

/**
 * Generates deep Song indigo woven linen bookcloth color & bump textures (#2B3946).
 */
function createLinenTextures(): { color: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 256;
  const colorCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rand = mulberry32(99173);

  if (cCtx && bCtx) {
    const cImg = cCtx.createImageData(size, size);
    const bImg = bCtx.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const warp = Math.sin((x / 3) * Math.PI * 2);
        const weft = Math.sin((y / 3) * Math.PI * 2);
        const weave = ((x + y) % 6 < 3 ? warp : weft) * 7.5;
        const slub = Math.sin(x * 0.12) * Math.cos(y * 0.09) * 3.0;
        const noise = (rand() - 0.5) * 8;
        const delta = weave + slub + noise;

        // Song indigo linen (#2B3946 -> 43, 57, 70)
        cImg.data[idx] = Math.max(0, Math.min(255, Math.round(43 + delta * 0.85)));
        cImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(57 + delta * 0.92)));
        cImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(70 + delta)));
        cImg.data[idx + 3] = 255;

        const bumpVal = Math.max(0, Math.min(255, Math.round(128 + weave * 8 + noise * 3)));
        bImg.data[idx] = bumpVal;
        bImg.data[idx + 1] = bumpVal;
        bImg.data[idx + 2] = bumpVal;
        bImg.data[idx + 3] = 255;
      }
    }
    cCtx.putImageData(cImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);
  }

  const color = new THREE.CanvasTexture(colorCanvas);
  color.colorSpace = THREE.SRGBColorSpace;
  color.wrapS = THREE.RepeatWrapping;
  color.wrapT = THREE.RepeatWrapping;
  color.repeat.set(3, 3);

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(3, 3);

  return { color, bump };
}

/**
 * Generates stacked-paper horizontal striations for page block fore-edges.
 */
function createPageEdgeTexture(): THREE.CanvasTexture {
  const width = 128;
  const height = 256;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(4111);

  if (ctx) {
    ctx.fillStyle = '#ECE4D5';
    ctx.fillRect(0, 0, width, height);

    for (let y = 0; y < height; y += 3) {
      const shade = 216 + Math.floor(rand() * 24);
      ctx.fillStyle = `rgb(${shade}, ${shade - 8}, ${shade - 20})`;
      ctx.fillRect(0, y, width, 1.5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Generates warm rice-paper endpaper texture with subtle flecked gold-ochre specks.
 */
function createEndpaperTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(7331);

  if (ctx) {
    ctx.fillStyle = '#EAE2D2';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 240; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 0.6 + rand() * 1.5;
      ctx.fillStyle =
        rand() > 0.78
          ? 'rgba(180, 148, 96, 0.24)'
          : 'rgba(155, 140, 118, 0.16)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

export function createProceduralTexturePack(): ProceduralTexturePack {
  const cardstock = createCardstockTextures();
  const linen = createLinenTextures();
  const pageEdgeColor = createPageEdgeTexture();
  const endpaperColor = createEndpaperTexture();

  return {
    cardstockColor: cardstock.color,
    cardstockBump: cardstock.bump,
    linenColor: linen.color,
    linenBump: linen.bump,
    pageEdgeColor,
    endpaperColor,
    dispose() {
      cardstock.color.dispose();
      cardstock.bump.dispose();
      linen.color.dispose();
      linen.bump.dispose();
      pageEdgeColor.dispose();
      endpaperColor.dispose();
    },
  };
}

/**
 * Creates a crisp vertical Song-palette paper index tab texture (e.g. 晓行, 虹桥).
 */
export function createIndexTabTexture(label: string, bgHex: string): THREE.CanvasTexture {
  const width = 128;
  const height = 256;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, width, height);

    // Subtle matte paper fiber vignette
    ctx.fillStyle = 'rgba(255, 248, 236, 0.08)';
    ctx.fillRect(6, 6, width - 12, height - 12);

    // Delicate inner cream ruling line
    ctx.strokeStyle = 'rgba(246, 238, 224, 0.42)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 12, width - 20, height - 24);

    // Vertical Chinese characters
    ctx.fillStyle = '#F7F1E5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 44px "Songti SC", "STSong", "Noto Serif SC", "PingFang SC", serif';

    const chars = Array.from(label);
    const step = chars.length > 1 ? 66 : 0;
    const startY = height / 2 - ((chars.length - 1) * step) / 2;
    chars.forEach((ch, i) => {
      ctx.fillText(ch, width / 2, startY + i * step);
    });
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Fits the front cover artwork (e.g. 864×1152) cleanly onto the hardcover board
 * aspect (3.34×3.74) without stretching or clipping the title slip, seamlessly
 * extending the woven indigo linen border on left/right where needed.
 */
export function createFittedCoverTexture(
  image: HTMLImageElement,
  coverAspect: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const targetH = 1152;
  const targetW = Math.round(targetH * coverAspect);
  const canvas = makeCanvas(targetW, targetH);
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Base fill matching cover's deep Song indigo linen
    ctx.fillStyle = '#2B3B49';
    ctx.fillRect(0, 0, targetW, targetH);

    // Gentle 3.5% vertical overscan (keeps 汴京遗梦 title slip & bottom vignette 100% safe!)
    const drawH = targetH * 1.035;
    const imgAspect = image.naturalWidth / Math.max(1, image.naturalHeight);
    const drawW = drawH * imgAspect;
    const drawX = (targetW - drawW) * 0.5;
    const drawY = (targetH - drawH) * 0.5;

    // Mirror-extend narrow linen strips on left & right edges so the woven cloth matches seamlessly
    if (drawX > 0) {
      const stripSrcW = Math.max(24, Math.round(image.naturalWidth * 0.08));
      ctx.drawImage(
        image,
        0,
        0,
        stripSrcW,
        image.naturalHeight,
        0,
        drawY,
        drawX + 4,
        drawH,
      );
      ctx.drawImage(
        image,
        image.naturalWidth - stripSrcW,
        0,
        stripSrcW,
        image.naturalHeight,
        drawX + drawW - 4,
        drawY,
        targetW - (drawX + drawW) + 4,
        drawH,
      );
    }

    ctx.drawImage(image, drawX, drawY, drawW, drawH);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export interface CutoutAlphaAnalysis {
  alphaMap: THREE.CanvasTexture;
  naturalAspect: number;
  /** Samples alpha [0..255] at normalized u (left→right), heightNorm (0=bottom, 1=top). */
  sampleAlpha: (u: number, heightNorm: number) => number;
}

/**
 * Extracts a crisp grayscale alphaMap texture from a loaded cutout image so
 * the matte warm-ivory cardstock back, cardstock edge core, and custom shadow
 * depth material share the exact pixel-accurate die-cut silhouette.
 */
export function extractCutoutAlphaAnalysis(image: HTMLImageElement): CutoutAlphaAnalysis {
  const natW = Math.max(1, image.naturalWidth || image.width || 512);
  const natH = Math.max(1, image.naturalHeight || image.height || 512);
  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  const w = Math.max(2, Math.round(natW * scale));
  const h = Math.max(2, Math.round(natH * scale));

  const srcCanvas = makeCanvas(w, h);
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  const alphaCanvas = makeCanvas(w, h);
  const alphaCtx = alphaCanvas.getContext('2d');

  let alphaBytes: Uint8Array | null = null;

  if (srcCtx && alphaCtx) {
    srcCtx.clearRect(0, 0, w, h);
    srcCtx.drawImage(image, 0, 0, w, h);
    const srcData = srcCtx.getImageData(0, 0, w, h).data;
    const outImg = alphaCtx.createImageData(w, h);
    const outData = outImg.data;
    alphaBytes = new Uint8Array(w * h);

    for (let i = 0, p = 0; i < srcData.length; i += 4, p++) {
      const a = srcData[i + 3];
      alphaBytes[p] = a;
      outData[i] = a;
      outData[i + 1] = a;
      outData[i + 2] = a;
      outData[i + 3] = 255;
    }
    alphaCtx.putImageData(outImg, 0, 0);
  }

  const alphaMap = new THREE.CanvasTexture(alphaCanvas);
  alphaMap.minFilter = THREE.LinearMipmapLinearFilter;
  alphaMap.magFilter = THREE.LinearFilter;
  alphaMap.needsUpdate = true;

  const sampleAlpha = (u: number, heightNorm: number): number => {
    if (!alphaBytes) return 255;
    const px = Math.max(0, Math.min(w - 1, Math.round(u * (w - 1))));
    // heightNorm 0 = bottom (py = h - 1), 1 = top (py = 0)
    const py = Math.max(0, Math.min(h - 1, Math.round((1 - heightNorm) * (h - 1))));
    return alphaBytes[py * w + px];
  };

  return {
    alphaMap,
    naturalAspect: natW / natH,
    sampleAlpha,
  };
}
