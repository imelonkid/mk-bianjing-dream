#!/usr/bin/env python3
"""Chroma-key magenta (#FF00FF) cutout raw images, add hand-cut ivory cardstock
die-cut borders, export transparent PNG + WebP cutouts, build clean no-calligraphy
base spread WebPs, and render a dark-slate checkerboard contact sheet for QA.

Outputs (relative to repository root):
- public/book/cutouts/<id>.png          (RGBA transparent die-cut cutout)
- public/book/cutouts/<id>.webp         (RGBA transparent die-cut WebP)
- public/book/base/<spread_id>.webp     (clean no-calligraphy spread WebPs)
- assets-source/cutouts_contact_sheet.png (QA contact sheet on dark checkerboard)
"""

from __future__ import annotations

import argparse
import json
from collections import deque
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont


REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_CUTOUTS_RAW_DIR = REPO_ROOT / "assets-source" / "cutouts-raw"
DEFAULT_RAW_SPREADS_DIR = REPO_ROOT / "assets-source" / "raw"
DEFAULT_CUTOUTS_OUT_DIR = REPO_ROOT / "public" / "book" / "cutouts"
DEFAULT_BASE_OUT_DIR = REPO_ROOT / "public" / "book" / "base"
DEFAULT_CONTACT_SHEET = REPO_ROOT / "assets-source" / "cutouts_contact_sheet.png"

# Warm-ivory 300gsm cold-press watercolor cardstock color (#F8F4EC)
CARDSTOCK_RGB = np.array([248.0, 244.0, 236.0], dtype=np.float32)


def _sample_corner_bg(rgb: np.ndarray, patch: int = 20) -> np.ndarray:
    """Estimate background magenta RGB from the four corners."""
    h, w, _ = rgb.shape
    p = min(patch, h // 8, w // 8)
    corners = np.concatenate(
        [
            rgb[:p, :p].reshape(-1, 3),
            rgb[:p, w - p :].reshape(-1, 3),
            rgb[h - p :, :p].reshape(-1, 3),
            rgb[h - p :, w - p :].reshape(-1, 3),
        ],
        axis=0,
    )
    med = np.median(corners, axis=0).astype(np.float32)
    return med


def _exact_edt_bounded(fg_mask: np.ndarray, max_radius: int) -> np.ndarray:
    """Compute exact 2D Euclidean distance to True pixels up to max_radius (pure NumPy)."""
    h, w = fg_mask.shape
    inf = float((max_radius + 2) ** 2 * 4)

    # Horizontal pass: min dx^2 to nearest True pixel in same row
    dx_sq = np.where(fg_mask, 0.0, inf).astype(np.float32)
    for d in range(1, max_radius + 1):
        d2 = float(d * d)
        # Look left (source at x - d)
        dx_sq[:, d:] = np.minimum(dx_sq[:, d:], np.where(fg_mask[:, :-d], d2, inf))
        # Look right (source at x + d)
        dx_sq[:, :-d] = np.minimum(dx_sq[:, :-d], np.where(fg_mask[:, d:], d2, inf))

    # Vertical pass: min (dy^2 + dx_sq[y + dy, x])
    dist_sq = dx_sq.copy()
    for d in range(1, max_radius + 1):
        d2 = float(d * d)
        dist_sq[d:, :] = np.minimum(dist_sq[d:, :], dx_sq[:-d, :] + d2)
        dist_sq[:-d, :] = np.minimum(dist_sq[:-d, :], dx_sq[d:, :] + d2)

    return np.sqrt(dist_sq)


def _remove_isolated_dust(fg_mask: np.ndarray, min_area_px: int = 45, keep_near_px: int = 22) -> np.ndarray:
    """Remove tiny detached noise specks far from the main subject while preserving
    fine details (willow leaves, ropes, pennants) near the main silhouette."""
    h, w = fg_mask.shape
    # Downsample 2x for fast connected-component labeling in pure Python
    ds_h = max(1, (h + 1) // 2)
    ds_w = max(1, (w + 1) // 2)
    # 2x max-pool so thin 1px strokes never break during labeling
    pad_h = ds_h * 2 - h
    pad_w = ds_w * 2 - w
    padded = np.pad(fg_mask, ((0, pad_h), (0, pad_w)), mode="constant", constant_values=False)
    ds = padded.reshape(ds_h, 2, ds_w, 2).any(axis=(1, 3))

    visited = np.zeros((ds_h, ds_w), dtype=bool)
    labels = np.zeros((ds_h, ds_w), dtype=np.int32)
    areas: dict[int, int] = {}
    cur_label = 0

    ys, xs = np.where(ds)
    for sy, sx in zip(ys.tolist(), xs.tolist()):
        if visited[sy, sx]:
            continue
        cur_label += 1
        q: deque[tuple[int, int]] = deque([(sy, sx)])
        visited[sy, sx] = True
        labels[sy, sx] = cur_label
        cnt = 0
        while q:
            cy, cx = q.popleft()
            cnt += 1
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < ds_h and 0 <= nx < ds_w and ds[ny, nx] and not visited[ny, nx]:
                    visited[ny, nx] = True
                    labels[ny, nx] = cur_label
                    q.append((ny, nx))
        areas[cur_label] = cnt

    if not areas:
        return fg_mask

    max_area = max(areas.values())
    min_ds_area = max(6, min_area_px // 4)
    # Keep major components (>= 0.4% of largest or >= min_ds_area * 3)
    major_thresh = max(min_ds_area * 3, int(max_area * 0.004))
    major_mask = np.zeros((ds_h, ds_w), dtype=bool)
    for lbl, area in areas.items():
        if area >= major_thresh:
            major_mask |= labels == lbl

    # Also keep small components that sit close to major components (e.g., willow leaf tips)
    near_dist = _exact_edt_bounded(major_mask, max(2, keep_near_px // 2))
    keep_ds = major_mask.copy()
    for lbl, area in areas.items():
        if area < major_thresh and area >= min_ds_area:
            comp = labels == lbl
            if float(near_dist[comp].min()) <= keep_near_px / 2.0:
                keep_ds |= comp

    # Upsample keep mask back to full res
    keep_full = np.repeat(np.repeat(keep_ds, 2, axis=0), 2, axis=1)[:h, :w]
    return fg_mask & keep_full


def _make_cardstock_texture(h: int, w: int, seed: int) -> np.ndarray:
    """Generate subtle warm-ivory cold-press watercolor paper grain RGB array."""
    rng = np.random.default_rng(seed)
    fine = rng.normal(0.0, 2.2, (h, w)).astype(np.float32)
    ch, cw = max(4, h // 5), max(4, w // 5)
    coarse_sm = rng.normal(0.0, 1.0, (ch, cw)).astype(np.float32)
    coarse_img = Image.fromarray(
        np.clip((coarse_sm * 0.25 + 0.5) * 255.0, 0, 255).astype(np.uint8), mode="L"
    ).resize((w, h), Image.Resampling.BICUBIC)
    coarse = (np.asarray(coarse_img, dtype=np.float32) / 255.0 - 0.5) * 6.0
    tooth = np.clip(fine + coarse, -6.0, 6.0)[..., None]
    paper = CARDSTOCK_RGB[None, None, :] + tooth * np.array([1.0, 0.96, 0.88], dtype=np.float32)
    return np.clip(paper, 0.0, 255.0)


def process_cutout_image(
    src_img: Image.Image,
    *,
    max_side: int = 1024,
    border_px: int = 12,
    crop_pad: int = 6,
    seed: int = 2026,
) -> Image.Image:
    """Chroma-key magenta background, de-spill edges, add warm-ivory die-cut cardstock
    border, tight-crop, and resize cleanly to <= max_side."""
    rgb = np.asarray(src_img.convert("RGB"), dtype=np.float32)
    h, w, _ = rgb.shape

    bg_rgb = _sample_corner_bg(rgb)
    # Sanity check: expect magenta-dominant corners; fallback to pure #FF00FF if corners clipped
    if not (bg_rgb[0] > 165 and bg_rgb[2] > 165 and bg_rgb[1] < 110):
        bg_rgb = np.array([255.0, 0.0, 255.0], dtype=np.float32)

    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]

    # Key metric: magenta excess = min(R, B) - G.
    # For Song watercolor palette (vermilion red has low B, green has high G, river blue has low R,
    # ochre has low B, paper cream has R~G~B), min(R, B) - G is <= 10.
    # For pure #FF00FF it is +255; even faint anti-aliased pink/magenta fringe is +24..+150.
    magenta_excess = np.minimum(r, b) - g
    bg_dist = np.linalg.norm(rgb - bg_rgb[None, None, :], axis=2)

    # Soft alpha ramp in [0, 1]
    # Definite bg where magenta_excess >= 42 or close to corner bg_rgb
    # Definite fg where magenta_excess <= 14 and bg_dist >= 120
    alpha_from_excess = np.clip((42.0 - magenta_excess) / (42.0 - 14.0), 0.0, 1.0)
    alpha_from_dist = np.clip((bg_dist - 76.0) / (122.0 - 76.0), 0.0, 1.0)
    fg_alpha = np.minimum(alpha_from_excess, alpha_from_dist)

    # Remove tiny detached background noise specks
    fg_bin = fg_alpha > 0.35
    fg_clean_bin = _remove_isolated_dust(fg_bin, min_area_px=45, keep_near_px=22)

    # Allow 2px soft feather around cleaned binary mask so legitimate anti-aliased strokes remain smooth
    dist_from_clean = _exact_edt_bounded(fg_clean_bin, 3)
    fg_alpha = np.where(dist_from_clean <= 2.2, fg_alpha, 0.0)

    # Crop tightly around cleaned foreground BEFORE border dilation & resizing
    ys, xs = np.where(fg_alpha > 0.12)
    if len(ys) == 0:
        raise RuntimeError("No foreground pixels detected after magenta chroma-keying")

    margin = border_px + crop_pad + 6
    y0, y1 = max(0, int(ys.min()) - margin), min(h, int(ys.max()) + margin + 1)
    x0, x1 = max(0, int(xs.min()) - margin), min(w, int(xs.max()) + margin + 1)

    rgb_crop = rgb[y0:y1, x0:x1].copy()
    alpha_crop = fg_alpha[y0:y1, x0:x1].copy()
    ch, cw = alpha_crop.shape

    # Pre-scale if cropped image exceeds max_side so die-cut border width stays consistent in output px
    out_budget = max_side - 2 * (border_px + crop_pad)
    fg_h = int(ys.max() - ys.min() + 1)
    fg_w = int(xs.max() - xs.min() + 1)
    fg_max = max(fg_h, fg_w)
    if fg_max > out_budget:
        scale = out_budget / float(fg_max)
        new_w = max(16, int(round(cw * scale)))
        new_h = max(16, int(round(ch * scale)))
        rgb_pil = Image.fromarray(np.clip(rgb_crop, 0, 255).astype(np.uint8), mode="RGB").resize(
            (new_w, new_h), Image.Resampling.LANCZOS
        )
        alpha_pil = Image.fromarray(np.clip(alpha_crop * 255.0, 0, 255).astype(np.uint8), mode="L").resize(
            (new_w, new_h), Image.Resampling.LANCZOS
        )
        rgb_crop = np.asarray(rgb_pil, dtype=np.float32)
        alpha_crop = np.asarray(alpha_pil, dtype=np.float32) / 255.0
        ch, cw = alpha_crop.shape

    # Ensure enough canvas padding for the full die-cut border + crop_pad
    need_pad = border_px + crop_pad + 4
    rgb_crop = np.pad(rgb_crop, ((need_pad, need_pad), (need_pad, need_pad), (0, 0)), mode="edge")
    alpha_crop = np.pad(alpha_crop, ((need_pad, need_pad), (need_pad, need_pad)), mode="constant", constant_values=0.0)
    ch, cw = alpha_crop.shape

    # --- Magenta Edge De-Spill (luminance-aware physical un-spill) ---
    # Neutralize any pink/magenta JPEG anti-aliased fringe near boundaries so zero rose/magenta survives.
    # For dark sepia ink strokes (low G), magenta added +S to R & B -> subtract spill from R & B.
    # For bright watercolor paper/foliage edges (high G), magenta lowered G -> lift G & warm-balance B.
    rc, gc, bc = rgb_crop[..., 0], rgb_crop[..., 1], rgb_crop[..., 2]
    bg_bin = alpha_crop < 0.90
    dist_to_bg = _exact_edt_bounded(bg_bin, 7)
    near_edge = np.clip((6.5 - dist_to_bg) / 6.5, 0.0, 1.0)

    spill = np.maximum(0.0, np.minimum(rc, bc) - gc)
    # Also catch subtle rosy edge cast where R > G + 10 and B > G - 6 right along the boundary
    rose_cast = np.maximum(0.0, (rc - gc - 8.0)) * np.clip((bc - gc + 10.0) / 18.0, 0.0, 1.0) * near_edge
    despill_weight = np.clip(near_edge * 1.25 + np.where(spill > 6.0, 0.95, 0.0), 0.0, 1.0)

    bright_t = np.clip((gc - 65.0) / 115.0, 0.0, 1.0)
    # Dark ink un-spill -> pure warm sepia
    dark_r = rc - spill * 0.96
    dark_g = gc + spill * 0.08
    dark_b = bc - spill * 1.00
    # Bright paper/wash un-spill -> pure warm ivory/celadon
    bright_r = rc - spill * 0.32
    bright_g = gc + spill * 0.88
    bright_b = bc - spill * 0.42

    target_r = dark_r * (1.0 - bright_t) + bright_r * bright_t - rose_cast * 0.55
    target_g = dark_g * (1.0 - bright_t) + bright_g * bright_t + rose_cast * 0.25
    target_b = dark_b * (1.0 - bright_t) + bright_b * bright_t - rose_cast * 0.35

    new_r = rc * (1.0 - despill_weight) + target_r * despill_weight
    new_g = gc * (1.0 - despill_weight) + target_g * despill_weight
    new_b = bc * (1.0 - despill_weight) + target_b * despill_weight

    # Smoothly dissolve very faint outer fringe pixels into the warm-ivory cardstock border
    fringe_blend = np.clip((0.68 - alpha_crop) / 0.68, 0.0, 1.0) * (
        (spill > 3.0) | (rose_cast > 4.0)
    ).astype(np.float32)
    rgb_despilled = np.stack([new_r, new_g, new_b], axis=-1)
    rgb_despilled = rgb_despilled * (1.0 - fringe_blend[..., None]) + CARDSTOCK_RGB[None, None, :] * fringe_blend[..., None]
    rgb_despilled = np.clip(rgb_despilled, 0.0, 255.0)

    # --- Smooth Hand-Cut Warm-Ivory Cardstock Die-Cut Border ---
    # Build smooth Euclidean distance field from solid artwork silhouette
    art_solid = alpha_crop > 0.42
    dist_out = _exact_edt_bounded(art_solid, border_px + 3)

    # Subtle low-frequency organic hand-cut micro-variation (±0.35px)
    rng = np.random.default_rng(seed)
    wob_h, wob_w = max(4, ch // 18), max(4, cw // 18)
    wob_sm = rng.uniform(-1.0, 1.0, (wob_h, wob_w)).astype(np.float32)
    wob_img = Image.fromarray(((wob_sm * 0.5 + 0.5) * 255.0).astype(np.uint8), mode="L").resize(
        (cw, ch), Image.Resampling.BICUBIC
    )
    wobble = (np.asarray(wob_img, dtype=np.float32) / 255.0 - 0.5) * 0.7

    # Crisp anti-aliased outer die-cut edge (1.2px AA ramp)
    eff_border = float(border_px) + wobble
    card_alpha = np.clip((eff_border + 0.6 - dist_out) / 1.2, 0.0, 1.0)

    # Fill tiny interior pinholes inside artwork (< 4px radius) automatically via border dilation;
    # large intentional arch openings (> 2*border_px, like Rainbow Bridge & Cai Lou) stay cleanly open!
    paper_rgb = _make_cardstock_texture(ch, cw, seed=seed + 17)

    # Slight warm edge shading right at the very outer 1.5px cut bevel for subtle physical paper craft depth
    bevel = np.clip(1.0 - np.abs(dist_out - (eff_border - 0.8)) / 1.8, 0.0, 1.0)
    paper_rgb = np.clip(paper_rgb - bevel[..., None] * 6.5, 0.0, 255.0)

    # Composite de-spilled watercolor artwork cleanly ON TOP OF warm-ivory cardstock silhouette
    # Because semi-transparent outer art pixels sit on warm-ivory cardstock, zero dark/pink halo can occur!
    art_a = alpha_crop[..., None]
    comp_rgb = rgb_despilled * art_a + paper_rgb * (1.0 - art_a)

    # Final output alpha is the crisp die-cut cardstock silhouette
    out_alpha = np.maximum(card_alpha, alpha_crop)

    # Final tight crop with exact crop_pad around die-cut silhouette
    oys, oxs = np.where(out_alpha > 0.02)
    fy0 = max(0, int(oys.min()) - crop_pad)
    fy1 = min(ch, int(oys.max()) + crop_pad + 1)
    fx0 = max(0, int(oxs.min()) - crop_pad)
    fx1 = min(cw, int(oxs.max()) + crop_pad + 1)

    final_rgb = np.clip(np.round(comp_rgb[fy0:fy1, fx0:fx1]), 0, 255).astype(np.uint8)
    final_a = np.clip(np.round(out_alpha[fy0:fy1, fx0:fx1] * 255.0), 0, 255).astype(np.uint8)
    rgba = np.dstack([final_rgb, final_a])
    return Image.fromarray(rgba, mode="RGBA")


def export_base_spreads(raw_dir: Path, base_out_dir: Path, quality: int = 90) -> list[Path]:
    """Convert clean no-calligraphy raw spreads into WebPs for the calligraphy toggle."""
    base_out_dir.mkdir(parents=True, exist_ok=True)
    written: list[Path] = []
    for raw_path in sorted(raw_dir.glob("spread_*.png")):
        out_path = base_out_dir / f"{raw_path.stem}.webp"
        im = Image.open(raw_path).convert("RGB")
        im.save(out_path, format="WEBP", quality=quality, method=6)
        written.append(out_path)
        print(f"[base] {raw_path.name} -> {out_path.name} ({im.size[0]}x{im.size[1]}, {out_path.stat().st_size//1024}KB)")
    return written


def _make_checkerboard(w: int, h: int, tile: int = 16) -> Image.Image:
    """Create a dark-slate checkerboard backdrop for alpha & border inspection."""
    yy, xx = np.indices((h, w))
    chk = ((yy // tile) + (xx // tile)) % 2
    c0 = np.array([38, 44, 54], dtype=np.uint8)
    c1 = np.array([54, 62, 74], dtype=np.uint8)
    arr = np.where(chk[..., None] == 0, c0, c1)
    return Image.fromarray(arr, mode="RGB")


def build_contact_sheet(cutout_paths: list[Path], out_path: Path, cols: int = 5) -> None:
    """Render a dark-slate checkerboard contact sheet of all processed cutouts."""
    if not cutout_paths:
        return
    rows = (len(cutout_paths) + cols - 1) // cols
    cell_w, cell_h = 340, 310
    label_h = 36
    pad = 16

    sheet_w = cols * cell_w + (cols + 1) * pad
    sheet_h = rows * cell_h + (rows + 1) * pad + 56
    sheet = Image.new("RGB", (sheet_w, sheet_h), (24, 28, 36))
    draw = ImageDraw.Draw(sheet)

    try:
        font_title = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 22)
        font_lbl = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 13)
    except Exception:
        font_title = ImageFont.load_default()
        font_lbl = ImageFont.load_default()

    draw.text(
        (pad, 16),
        f"Bianjing Dream — Die-Cut Paper Craft Cutouts Contact Sheet ({len(cutout_paths)} cutouts)",
        fill=(242, 236, 224),
        font=font_title,
    )

    for idx, path in enumerate(cutout_paths):
        r = idx // cols
        c = idx % cols
        x0 = pad + c * (cell_w + pad)
        y0 = 56 + pad + r * (cell_h + pad)

        chk_h = cell_h - label_h
        chk = _make_checkerboard(cell_w, chk_h, tile=14)
        im = Image.open(path).convert("RGBA")
        iw, ih = im.size

        # Fit inside checkerboard cell with padding
        max_w, max_h = cell_w - 20, chk_h - 20
        scale = min(max_w / iw, max_h / ih)
        rw, rh = max(1, int(round(iw * scale))), max(1, int(round(ih * scale)))
        thumb = im.resize((rw, rh), Image.Resampling.LANCZOS)
        px = (cell_w - rw) // 2
        py = (chk_h - rh) // 2
        chk.paste(thumb, (px, py), thumb)

        sheet.paste(chk, (x0, y0))
        draw.rectangle([x0, y0, x0 + cell_w - 1, y0 + cell_h - 1], outline=(76, 86, 102), width=1)
        draw.rectangle([x0, y0 + chk_h, x0 + cell_w - 1, y0 + cell_h - 1], fill=(30, 35, 44))
        aspect = iw / ih
        draw.text(
            (x0 + 8, y0 + chk_h + 10),
            f"{path.stem}  ({iw}x{ih}, {aspect:.2f})",
            fill=(230, 224, 212),
            font=font_lbl,
        )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path, format="PNG", optimize=True)
    print(f"[contact-sheet] wrote {out_path} ({sheet.size[0]}x{sheet.size[1]})")


def main() -> None:
    parser = argparse.ArgumentParser(description="Process magenta chroma-key cutouts & base spread WebPs.")
    parser.add_argument("--cutouts-raw-dir", type=Path, default=DEFAULT_CUTOUTS_RAW_DIR)
    parser.add_argument("--raw-spreads-dir", type=Path, default=DEFAULT_RAW_SPREADS_DIR)
    parser.add_argument("--cutouts-out-dir", type=Path, default=DEFAULT_CUTOUTS_OUT_DIR)
    parser.add_argument("--base-out-dir", type=Path, default=DEFAULT_BASE_OUT_DIR)
    parser.add_argument("--contact-sheet", type=Path, default=DEFAULT_CONTACT_SHEET)
    parser.add_argument("--border-px", type=int, default=12)
    parser.add_argument("--max-side", type=int, default=1024)
    parser.add_argument("--webp-quality", type=int, default=90)
    parser.add_argument("--only", nargs="*", help="Optional list of cutout IDs (stems) to process.")
    parser.add_argument("--base-only", action="store_true", help="Only export clean no-calligraphy base spread WebPs.")
    args = parser.parse_args()

    # Always export clean no-calligraphy base spreads when raw spreads dir exists
    if args.raw_spreads_dir.exists():
        export_base_spreads(args.raw_spreads_dir, args.base_out_dir, quality=args.webp_quality)

    if args.base_only:
        return

    args.cutouts_out_dir.mkdir(parents=True, exist_ok=True)
    raw_files = sorted(args.cutouts_raw_dir.glob("*.png"))
    if args.only:
        only_set = set(args.only)
        raw_files = [p for p in raw_files if p.stem in only_set]

    if not raw_files:
        print(f"No raw cutout PNGs found in {args.cutouts_raw_dir}")
        return

    meta_rows: list[dict[str, Any]] = []
    for idx, raw_path in enumerate(raw_files):
        src = Image.open(raw_path)
        processed = process_cutout_image(
            src,
            max_side=args.max_side,
            border_px=args.border_px,
            seed=2026 + idx * 31,
        )
        png_out = args.cutouts_out_dir / f"{raw_path.stem}.png"
        webp_out = args.cutouts_out_dir / f"{raw_path.stem}.webp"
        processed.save(png_out, format="PNG", optimize=True)
        processed.save(webp_out, format="WEBP", quality=args.webp_quality, method=6)

        w, h = processed.size
        aspect = round(w / h, 4)
        # Quick magenta-residual QA check on visible pixels
        arr = np.asarray(processed, dtype=np.float32)
        vis = arr[..., 3] > 25
        mag_res = int(((np.minimum(arr[..., 0], arr[..., 2]) - arr[..., 1] > 30) & vis).sum())
        meta_rows.append(
            {
                "id": raw_path.stem,
                "width": w,
                "height": h,
                "aspect": aspect,
                "magenta_residual_px": mag_res,
            }
        )
        print(
            f"[cutout] {raw_path.stem:28s} {w:4d}x{h:4d} aspect={aspect:.4f} "
            f"png={png_out.stat().st_size//1024:3d}KB webp={webp_out.stat().st_size//1024:3d}KB "
            f"magenta_res={mag_res}"
        )

    all_out_pngs = sorted(args.cutouts_out_dir.glob("*.png"))
    build_contact_sheet(all_out_pngs, args.contact_sheet)
    print("\nJSON summary:")
    print(json.dumps(meta_rows, indent=2))


if __name__ == "__main__":
    main()
