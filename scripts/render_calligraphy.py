#!/usr/bin/env python3
"""Render Song-style vertical calligraphy layers and Multiply-composite onto raw pages.

Inspired by Southern Song court painting inscriptions (e.g. Ma Yuan's 《山径春行图》):
- Authentic brush calligraphy (Ma Shan Zheng, SIL OFL 1.1)
- Vertical right-to-left classical layout with graceful column staggering
- 4x supersampled rendering with subtle organic brush softness & ink-load modulation
- Warm pine-soot sepia-charcoal ink (#2D2620 – #352D26) composited via Multiply
  blending so the underlying cold-press watercolor paper grain shows through every stroke.

Outputs (relative to repository root):
- public/book/calligraphy/<page_id>.png  (transparent RGBA calligraphy layer)
- public/book/pages/<page_id>.png        (Multiply-composited RGB page)
- public/book/pages/<page_id>.webp       (Multiply-composited WebP page)
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass, field
from pathlib import Path
from typing import Sequence

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont


REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_RAW_DIR = REPO_ROOT / "assets-source" / "raw"
DEFAULT_FONT_PATH = REPO_ROOT / "assets-source" / "fonts" / "MaShanZheng-Regular.ttf"
DEFAULT_CALLIGRAPHY_DIR = REPO_ROOT / "public" / "book" / "calligraphy"
DEFAULT_PAGES_DIR = REPO_ROOT / "public" / "book" / "pages"


@dataclass(frozen=True)
class ColumnSpec:
    """One vertical column of Chinese calligraphy (top-to-bottom)."""

    text: str
    center_x: float
    start_y: float
    font_size: float
    char_step: float
    ink_opacity: float = 0.86
    # Natural brush-load fade from top of column (1.0) to bottom (fade_end)
    brush_fade_end: float = 0.90


@dataclass(frozen=True)
class PageSpec:
    """Calligraphy layout & ink specification for one book page/spread."""

    page_id: str
    ink_rgb: tuple[int, int, int]
    columns: Sequence[ColumnSpec]
    blur_radius: float = 0.30
    grain_strength: float = 0.055
    seed: int = 1105
    # Subtle per-char horizontal/vertical jitter in px for hand-inscribed rhythm
    jitter_x: float = 0.55
    jitter_y: float = 0.45
    size_jitter: float = 0.025


# Exact coordinates derived from pixel inspection of all 5 raw watercolor plates:
# - cover_front (864x1152): title slip inner double-hairline box x=[685..771] (center=728),
#   y=[96..472]; red chop seal at x=[715..741], y=[428..455].
# - spreads (1344x756): center fold at x≈672.
PAGE_SPECS: list[PageSpec] = [
    PageSpec(
        page_id="cover_front",
        ink_rgb=(45, 38, 32),  # #2D2620 warm scholar pine-soot ink
        blur_radius=0.35,
        grain_strength=0.05,
        seed=1101,
        jitter_x=0.45,
        jitter_y=0.40,
        size_jitter=0.02,
        columns=[
            ColumnSpec(
                text="汴京遗梦",
                center_x=728.0,
                start_y=128.0,
                font_size=58.0,
                char_step=67.0,
                ink_opacity=0.92,
                brush_fade_end=0.93,
            ),
        ],
    ),
    PageSpec(
        page_id="spread_01_dawn_suburbs",
        ink_rgb=(52, 44, 37),  # #342C25 warm sepia-charcoal ink
        blur_radius=0.28,
        grain_strength=0.06,
        seed=1102,
        columns=[
            # Right column first (classical RTL)
            ColumnSpec(
                text="沾衣欲湿杏花雨",
                center_x=518.0,
                start_y=36.0,
                font_size=21.5,
                char_step=22.0,
                ink_opacity=0.87,
                brush_fade_end=0.89,
            ),
            # Left column gently stepped down
            ColumnSpec(
                text="吹面不寒杨柳风",
                center_x=482.0,
                start_y=47.0,
                font_size=21.5,
                char_step=22.0,
                ink_opacity=0.85,
                brush_fade_end=0.88,
            ),
        ],
    ),
    PageSpec(
        page_id="spread_02_rainbow_bridge",
        ink_rgb=(52, 44, 37),
        blur_radius=0.28,
        grain_strength=0.06,
        seed=1103,
        columns=[
            # 3 graceful staggered columns in upper-right sky margin of right page
            # Col 1 (rightmost) leads highest for clear classical RTL reading entry
            ColumnSpec(
                text="烟柳画桥",
                center_x=1284.0,
                start_y=40.0,
                font_size=23.0,
                char_step=25.0,
                ink_opacity=0.86,
                brush_fade_end=0.91,
            ),
            ColumnSpec(
                text="风帘翠幕",
                center_x=1250.0,
                start_y=53.0,
                font_size=23.0,
                char_step=25.0,
                ink_opacity=0.85,
                brush_fade_end=0.90,
            ),
            ColumnSpec(
                text="参差十万人家",
                center_x=1216.0,
                start_y=44.0,
                font_size=22.5,
                char_step=23.2,
                ink_opacity=0.84,
                brush_fade_end=0.88,
            ),
        ],
    ),
    PageSpec(
        page_id="spread_03_sunyang_tavern",
        ink_rgb=(52, 44, 37),
        blur_radius=0.28,
        grain_strength=0.06,
        seed=1104,
        columns=[
            ColumnSpec(
                text="且将新火试新茶",
                center_x=530.0,
                start_y=48.0,
                font_size=24.5,
                char_step=26.5,
                ink_opacity=0.86,
                brush_fade_end=0.89,
            ),
            ColumnSpec(
                text="诗酒趁年华",
                center_x=488.0,
                start_y=64.0,
                font_size=24.5,
                char_step=26.5,
                ink_opacity=0.85,
                brush_fade_end=0.90,
            ),
        ],
    ),
    PageSpec(
        page_id="spread_04_city_gate_caravan",
        ink_rgb=(50, 42, 35),
        blur_radius=0.28,
        grain_strength=0.06,
        seed=1105,
        columns=[
            ColumnSpec(
                text="斜阳古道柳依依",
                center_x=1256.0,
                start_y=40.0,
                font_size=23.5,
                char_step=25.0,
                ink_opacity=0.86,
                brush_fade_end=0.89,
            ),
            ColumnSpec(
                text="晚市归人踏月迟",
                center_x=1216.0,
                start_y=52.0,
                font_size=23.5,
                char_step=25.0,
                ink_opacity=0.84,
                brush_fade_end=0.88,
            ),
        ],
    ),
]


def _make_paper_grain_mask(
    width: int, height: int, rng: np.random.Generator, strength: float
) -> np.ndarray:
    """Create a subtle cold-press watercolor paper tooth modulation field in [1-s, 1+s]."""
    # Combine fine tooth + slightly coarser fiber undulation for organic brush absorption
    fine = rng.normal(0.0, 1.0, (height, width)).astype(np.float32)
    coarse_h = max(4, height // 4)
    coarse_w = max(4, width // 4)
    coarse_small = rng.normal(0.0, 1.0, (coarse_h, coarse_w)).astype(np.float32)
    coarse_img = Image.fromarray(
        np.clip((coarse_small * 0.25 + 0.5) * 255.0, 0, 255).astype(np.uint8), mode="L"
    ).resize((width, height), Image.Resampling.BICUBIC)
    coarse = (np.asarray(coarse_img, dtype=np.float32) / 255.0 - 0.5) * 4.0

    combined = 0.55 * fine + 0.45 * coarse
    combined = np.clip(combined, -2.5, 2.5) / 2.5
    return np.clip(1.0 + combined * strength, 0.78, 1.08)


def render_calligraphy_layer(
    size: tuple[int, int], spec: PageSpec, font_path: Path
) -> tuple[Image.Image, list[dict[str, float | str]]]:
    """Render an RGBA transparent calligraphy layer using 4x supersampling."""
    width, height = size
    scale = 4
    hi_w, hi_h = width * scale, height * scale

    rng = np.random.default_rng(spec.seed)
    alpha_hi = Image.new("L", (hi_w, hi_h), 0)
    col_bounds: list[dict[str, float | str]] = []

    for col in spec.columns:
        n_chars = len(col.text)
        min_x, min_y = float("inf"), float("inf")
        max_x, max_y = float("-inf"), float("-inf")

        for idx, ch in enumerate(col.text):
            # Subtle organic size variation while keeping visual weight balanced
            size_factor = 1.0 + float(rng.uniform(-spec.size_jitter, spec.size_jitter))
            # Sparse single-stroke/open characters feel slightly smaller optically; keep balanced
            if ch in {"十", "人", "万"}:
                size_factor *= 0.94
            px_size = max(12, int(round(col.font_size * scale * size_factor)))
            font = ImageFont.truetype(str(font_path), px_size)

            # Render glyph onto scratch pad and measure exact ink bounding box
            pad = px_size * 2
            scratch = Image.new("L", (pad, pad), 0)
            sdraw = ImageDraw.Draw(scratch)
            sdraw.text((pad // 4, pad // 4), ch, font=font, fill=255)
            bbox = scratch.getbbox()
            if bbox is None:
                raise RuntimeError(f"Missing glyph '{ch}' in font {font_path}")

            glyph = scratch.crop(bbox)
            gw, gh = glyph.size

            # Optical horizontal centering on column axis + subtle hand-brushed rhythm
            jx = float(rng.uniform(-spec.jitter_x, spec.jitter_x)) * scale
            jy = float(rng.uniform(-spec.jitter_y, spec.jitter_y)) * scale

            slot_cy = (col.start_y + col.font_size * 0.5 + idx * col.char_step) * scale + jy
            slot_cx = col.center_x * scale + jx

            paste_x = int(round(slot_cx - gw / 2.0))
            paste_y = int(round(slot_cy - gh / 2.0))

            # Natural brush-load ink density along column
            t = idx / max(1, n_chars - 1)
            density = col.ink_opacity * (
                1.0 * (1.0 - t) + col.brush_fade_end * t
            ) * float(rng.uniform(0.96, 1.03))
            density = float(np.clip(density, 0.55, 0.96))

            g_arr = (np.asarray(glyph, dtype=np.float32) * density).clip(0, 255).astype(np.uint8)
            glyph_scaled = Image.fromarray(g_arr, mode="L")

            # Composite into hi-res alpha (max/screen blend preserves overlapping stroke tails)
            region = alpha_hi.crop((paste_x, paste_y, paste_x + gw, paste_y + gh))
            r_arr = np.asarray(region, dtype=np.float32) / 255.0
            n_arr = np.asarray(glyph_scaled, dtype=np.float32) / 255.0
            merged = (1.0 - (1.0 - r_arr) * (1.0 - n_arr)) * 255.0
            alpha_hi.paste(Image.fromarray(merged.clip(0, 255).astype(np.uint8), mode="L"), (paste_x, paste_y))

            min_x = min(min_x, paste_x / scale)
            min_y = min(min_y, paste_y / scale)
            max_x = max(max_x, (paste_x + gw) / scale)
            max_y = max(max_y, (paste_y + gh) / scale)

        col_bounds.append(
            {
                "text": col.text,
                "x0": round(min_x, 1),
                "y0": round(min_y, 1),
                "x1": round(max_x, 1),
                "y1": round(max_y, 1),
            }
        )

    # Downsample with Lanczos and apply subtle brush-ink feathering
    alpha_1x = alpha_hi.resize((width, height), Image.Resampling.LANCZOS)
    if spec.blur_radius > 0:
        alpha_1x = alpha_1x.filter(ImageFilter.GaussianBlur(radius=spec.blur_radius))

    alpha_f = np.asarray(alpha_1x, dtype=np.float32) / 255.0

    # Subtle watercolor paper tooth modulation inside the ink strokes
    if spec.grain_strength > 0:
        grain = _make_paper_grain_mask(width, height, rng, spec.grain_strength)
        alpha_f = np.clip(alpha_f * grain, 0.0, 1.0)

    # Build clean RGBA layer with slight natural ink hue warmth variation
    rgba = np.zeros((height, width, 4), dtype=np.uint8)
    rgba[..., 0] = spec.ink_rgb[0]
    rgba[..., 1] = spec.ink_rgb[1]
    rgba[..., 2] = spec.ink_rgb[2]
    rgba[..., 3] = np.round(alpha_f * 255.0).astype(np.uint8)

    return Image.fromarray(rgba, mode="RGBA"), col_bounds


def composite_multiply(base_rgb: Image.Image, calligraphy_rgba: Image.Image) -> Image.Image:
    """Composite calligraphy RGBA over watercolor base using true Multiply blending."""
    base = np.asarray(base_rgb.convert("RGB"), dtype=np.float32) / 255.0
    ov = np.asarray(calligraphy_rgba.convert("RGBA"), dtype=np.float32) / 255.0

    ink_rgb = ov[..., :3]
    alpha = ov[..., 3:4]

    # Multiply blend: C = B * (1 - alpha) + (B * I) * alpha
    # Preserves 100% of underlying cold-press watercolor paper tooth/grain through ink strokes.
    out = base * (1.0 - alpha) + (base * ink_rgb) * alpha
    return Image.fromarray(np.clip(np.round(out * 255.0), 0, 255).astype(np.uint8), mode="RGB")


def main() -> None:
    parser = argparse.ArgumentParser(description="Render Bianjing Dream calligraphy layers & composited pages.")
    parser.add_argument("--raw-dir", type=Path, default=DEFAULT_RAW_DIR)
    parser.add_argument("--font", type=Path, default=DEFAULT_FONT_PATH)
    parser.add_argument("--calligraphy-dir", type=Path, default=DEFAULT_CALLIGRAPHY_DIR)
    parser.add_argument("--pages-dir", type=Path, default=DEFAULT_PAGES_DIR)
    parser.add_argument("--webp-quality", type=int, default=90)
    args = parser.parse_args()

    if not args.font.exists():
        raise FileNotFoundError(f"Font not found: {args.font}")

    args.calligraphy_dir.mkdir(parents=True, exist_ok=True)
    args.pages_dir.mkdir(parents=True, exist_ok=True)

    for spec in PAGE_SPECS:
        raw_path = args.raw_dir / f"{spec.page_id}.png"
        if not raw_path.exists():
            raise FileNotFoundError(f"Raw image not found: {raw_path}")

        base = Image.open(raw_path).convert("RGB")
        cal_layer, bounds = render_calligraphy_layer(base.size, spec, args.font)
        composited = composite_multiply(base, cal_layer)

        cal_out = args.calligraphy_dir / f"{spec.page_id}.png"
        png_out = args.pages_dir / f"{spec.page_id}.png"
        webp_out = args.pages_dir / f"{spec.page_id}.webp"

        cal_layer.save(cal_out, format="PNG", optimize=True)
        composited.save(png_out, format="PNG", optimize=True)
        composited.save(webp_out, format="WEBP", quality=args.webp_quality, method=6)

        print(f"[{spec.page_id}] {base.size[0]}x{base.size[1]}")
        for b in bounds:
            print(
                f"  col '{b['text']}': x=[{b['x0']}, {b['x1']}], y=[{b['y0']}, {b['y1']}]"
            )
        print(
            f"  wrote: {cal_out.name} ({cal_out.stat().st_size//1024}KB), "
            f"{png_out.name} ({png_out.stat().st_size//1024}KB), "
            f"{webp_out.name} ({webp_out.stat().st_size//1024}KB)"
        )


if __name__ == "__main__":
    main()
