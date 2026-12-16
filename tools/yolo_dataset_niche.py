#!/usr/bin/env python3
"""
Collect diverse real-world CC photographs for Zoum's niche non-OpenImages classes (plus rare
OpenImages classes hair_dryer/toaster/flashlight/radiator) via Openverse API (Flickr/CC) +
polite rate-limited Wikimedia Commons fallback, then auto-label with dual teacher ensemble:
YOLOE-26L-seg (on Apple M2 MPS) + MobileCLIP-S0 semantic verifier.
Strictly excludes any held-out benchmark photo hashes so there is zero leakage.
"""
from __future__ import annotations

import concurrent.futures
import hashlib
import io
import json
import os
import time
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch
from PIL import Image
from ultralytics import YOLOE

from zoum_classes import CLASS_TO_IDX, TEACHER_PROMPTS

REPO_ROOT = Path(__file__).resolve().parents[1]
SCRATCH_ROOT = Path(
    os.environ.get(
        "ZOUM_DS_DIR",
        "/Users/leodreyfusschmidt/.gemini/antigravity-cli/brain/fb59f5b3-9259-4fd3-9477-7b4fe1e0d868/scratch/zoum_yolo_ds",
    )
)
BENCH_ROOT = Path("/Users/leodreyfusschmidt/.gemini/antigravity-cli/brain/fb59f5b3-9259-4fd3-9477-7b4fe1e0d868/scratch/yoloe_bench")
NICHE_RAW_DIR = SCRATCH_ROOT / "raw_niche" / "unlabeled"
NICHE_IMG_DIR = SCRATCH_ROOT / "raw_niche" / "images"
NICHE_LBL_DIR = SCRATCH_ROOT / "raw_niche" / "labels"
for d in (NICHE_RAW_DIR, NICHE_IMG_DIR, NICHE_LBL_DIR):
    d.mkdir(parents=True, exist_ok=True)

HEADERS = {"User-Agent": "ZoumScienceApp/1.0 (https://github.com/dsleo/zoum)"}
MAX_SIDE = 640
TARGET_PHOTOS = 140

# (class_name -> Openverse queries + Wikimedia fallback categories)
NICHE_SOURCES: dict[str, dict[str, list[str]]] = {
    "aerosol_can": {
        "openverse": ["spray paint can", "aerosol spray can"],
        "categories": ["Aerosol_spray_cans", "Spray_paint_cans"],
    },
    "air_conditioner": {
        "openverse": ["air conditioner wall", "split air conditioner"],
        "categories": ["Air_conditioners"],
    },
    "bar_magnet": {
        "openverse": ["horseshoe magnet", "bar magnet", "fridge magnet"],
        "categories": ["Magnets", "Horseshoe_magnets"],
    },
    "bicycle_pump": {
        "openverse": ["bicycle pump", "bike pump"],
        "categories": ["Bicycle_pumps"],
    },
    "compact_disc": {
        "openverse": ["compact disc", "CD disc rainbow", "DVD disc"],
        "categories": ["Compact_discs", "DVDs"],
    },
    "glass_prism": {
        "openverse": ["glass prism rainbow", "optical prism", "crystal prism"],
        "categories": ["Prisms_(optics)", "Optical_prisms"],
    },
    "heat_pump": {
        "openverse": ["air conditioner outdoor unit", "heat pump outdoor"],
        "categories": ["Heat_pumps", "Air_conditioner_outdoor_units"],
    },
    "hot_air_balloon": {
        "openverse": ["hot air balloon sky"],
        "categories": ["Hot_air_balloons"],
    },
    "induction_cooktop": {
        "openverse": ["induction cooktop", "electric stovetop kitchen"],
        "categories": ["Induction_cookers", "Glass-ceramic_cooktops"],
    },
    "pond_surface": {
        "openverse": ["garden pond water ripples", "pond surface water"],
        "categories": ["Ponds", "Ripples_on_water"],
    },
    "radiator": {
        "openverse": ["wall radiator heating", "cast iron radiator"],
        "categories": ["Radiators_(heating)", "Cast-iron_radiators"],
    },
    "radio_antenna": {
        "openverse": ["wifi router", "wireless router antennas"],
        "categories": ["Wireless_routers", "Wi-Fi_routers"],
    },
    "soap_bubble": {
        "openverse": ["soap bubble", "floating soap bubbles"],
        "categories": ["Soap_bubbles"],
    },
    "suction_cup": {
        "openverse": ["suction cup", "rubber suction hook"],
        "categories": ["Suction_cups"],
    },
    "wireless_charger": {
        "openverse": ["wireless charger phone", "Qi charging pad"],
        "categories": ["Inductive_charging"],
    },
    # Top-up rarer OpenImages classes so every class has >= 100-150 clean training images!
    "hair_dryer": {
        "openverse": ["hair dryer", "blow dryer"],
        "categories": ["Hair_dryers"],
    },
    "toaster": {
        "openverse": ["bread toaster kitchen", "pop up toaster"],
        "categories": ["Toasters"],
    },
    "flashlight": {
        "openverse": ["LED flashlight", "handheld torch flashlight"],
        "categories": ["Flashlights"],
    },
}


def fetch_openverse_urls(queries: list[str], limit: int = 180) -> list[tuple[str, str]]:
    """Fetch clean real CC photograph URLs from Openverse API (Flickr/WordPress/Wikimedia)."""
    urls: list[tuple[str, str]] = []
    seen: set[str] = set()
    for q in queries:
        for page in range(1, 7):
            if len(urls) >= limit:
                return urls
            params = urllib.parse.urlencode(
                {
                    "q": q,
                    "page_size": "20",
                    "page": str(page),
                    "category": "photograph",
                    "mature": "false",
                }
            )
            url = f"https://api.openverse.org/v1/images/?{params}"
            try:
                req = urllib.request.Request(url, headers=HEADERS)
                with urllib.request.urlopen(req, timeout=15) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                results = data.get("results") or []
                if not results:
                    break
                for r in results:
                    img_id = r.get("id", "")
                    if not img_id or img_id in seen:
                        continue
                    # Prefer direct image URL for Flickr/small hosts or Openverse thumbnail proxy
                    w = r.get("width") or 0
                    h = r.get("height") or 0
                    if (w and w < 200) or (h and h < 180):
                        continue
                    u = r.get("thumbnail") or r.get("url")
                    if not u:
                        continue
                    seen.add(img_id)
                    urls.append((img_id, u))
                time.sleep(0.22)
            except Exception:
                time.sleep(0.6)
                break
    return urls


def fetch_commons_fallback(categories: list[str], limit: int = 80) -> list[tuple[str, str]]:
    """Polite rate-limited Wikimedia Commons category fallback."""
    titles: list[str] = []
    for cat in categories:
        if len(titles) >= limit:
            break
        qs = urllib.parse.urlencode(
            {
                "action": "query",
                "list": "categorymembers",
                "cmtitle": f"Category:{cat}",
                "cmtype": "file",
                "cmlimit": "50",
                "format": "json",
            }
        )
        try:
            req = urllib.request.Request(f"https://commons.wikimedia.org/w/api.php?{qs}", headers=HEADERS)
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            for m in (data.get("query") or {}).get("categorymembers") or []:
                t = m.get("title", "")
                if t.lower().endswith((".jpg", ".jpeg")) and not any(
                    b in t.lower() for b in ("diagram", "schema", "icon", "logo", "drawing")
                ):
                    titles.append(t)
            time.sleep(0.5)
        except Exception:
            time.sleep(1.0)
            continue

    urls: list[tuple[str, str]] = []
    for i in range(0, min(len(titles), limit), 30):
        batch = titles[i : i + 30]
        qs = urllib.parse.urlencode(
            {
                "action": "query",
                "titles": "|".join(batch),
                "prop": "imageinfo",
                "iiprop": "url|mime|size",
                "iiurlwidth": "640",
                "format": "json",
            }
        )
        try:
            req = urllib.request.Request(f"https://commons.wikimedia.org/w/api.php?{qs}", headers=HEADERS)
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            for p in (data.get("query") or {}).get("pages", {}).values():
                infos = p.get("imageinfo") or []
                if not infos:
                    continue
                u = infos[0].get("thumburl") or infos[0].get("url")
                if u:
                    urls.append((p.get("title", ""), u))
            time.sleep(0.5)
        except Exception:
            time.sleep(1.0)
    return urls


def fetch_all_niche() -> dict[str, list[Path]]:
    excluded_md5s: set[str] = set()
    for d in (BENCH_ROOT / "images", BENCH_ROOT / "images_new6"):
        if d.exists():
            for p in d.glob("*.jpg"):
                excluded_md5s.add(hashlib.md5(p.read_bytes()).hexdigest())

    per_class: dict[str, list[Path]] = {}
    for cls_name, spec in NICHE_SOURCES.items():
        cls_dir = NICHE_RAW_DIR / cls_name
        cls_dir.mkdir(parents=True, exist_ok=True)
        existing = sorted(cls_dir.glob("*.jpg"))
        if len(existing) >= 110:
            per_class[cls_name] = existing
            print(f"CACHED {cls_name:18s}: {len(existing):3d} photos", flush=True)
            continue

        candidates = fetch_openverse_urls(spec["openverse"], limit=TARGET_PHOTOS + 60)
        if len(candidates) < 90:
            candidates.extend(fetch_commons_fallback(spec["categories"], limit=80))

        def dl(pair: tuple[str, str]) -> Path | None:
            key, url = pair
            h = hashlib.md5(key.encode("utf-8")).hexdigest()[:12]
            out = cls_dir / f"cc_{cls_name}_{h}.jpg"
            if out.exists():
                return out
            try:
                req = urllib.request.Request(url, headers=HEADERS)
                with urllib.request.urlopen(req, timeout=12) as resp:
                    raw = resp.read()
                if hashlib.md5(raw).hexdigest() in excluded_md5s:
                    return None
                im = Image.open(io.BytesIO(raw)).convert("RGB")
                if min(im.size) < 160:
                    return None
                if max(im.size) > MAX_SIDE:
                    im.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.BILINEAR)
                im.save(out, format="JPEG", quality=85)
                return out
            except Exception:
                return None

        saved = len(existing)
        with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
            for res in pool.map(dl, candidates):
                if res is not None:
                    saved += 1
                if saved >= TARGET_PHOTOS:
                    break
        per_class[cls_name] = sorted(cls_dir.glob("*.jpg"))
        print(f"FETCH  {cls_name:18s}: {len(per_class[cls_name]):3d} photos (from {len(candidates)} candidates)", flush=True)
    return per_class


def auto_label_with_teacher(per_class_files: dict[str, list[Path]]) -> dict[str, int]:
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    print(f"\nRunning teacher ensemble: YOLOE-26L-seg ({device}) + MobileCLIP-S0 verifier...", flush=True)

    models_cache = BENCH_ROOT / "models"
    prev_cwd = os.getcwd()
    os.chdir(models_cache)
    teacher = YOLOE("yoloe-26l-seg.pt")

    emb_meta = json.loads((REPO_ROOT / "mobile/public/edge-bundle/stage1_embeddings.json").read_text("utf-8"))
    emb_mat = np.fromfile(
        REPO_ROOT / "mobile/public/edge-bundle/stage1_embeddings.bin", dtype=np.float32
    ).reshape(emb_meta["count"], emb_meta["dim"])
    emb_obj_to_idx = {e["object"]: i for i, e in enumerate(emb_meta["entries"])}

    so = ort.SessionOptions()
    so.intra_op_num_threads = 4
    clip_sess = ort.InferenceSession(
        str(REPO_ROOT / "mobile/public/models/mobileclip_s0_vision_fp16.onnx"),
        sess_options=so,
        providers=["CPUExecutionProvider"],
    )
    clip_in = clip_sess.get_inputs()[0].name

    def clip_cosine(im: Image.Image, target_obj: str) -> tuple[float, str]:
        crop = im.resize((256, 256), Image.Resampling.BILINEAR)
        arr = np.transpose(np.asarray(crop, dtype=np.float32) / 255.0, (2, 0, 1))[None, ...]
        out = clip_sess.run(None, {clip_in: arr})[0].astype(np.float32).reshape(-1)
        out /= max(1e-9, float(np.linalg.norm(out)))
        sims = emb_mat @ out
        best_i = int(np.argmax(sims))
        best_obj = emb_meta["entries"][best_i]["object"]
        t_idx = emb_obj_to_idx.get(target_obj)
        t_sim = float(sims[t_idx]) if t_idx is not None else 0.0
        return t_sim, best_obj

    counts: dict[str, int] = {}
    for cls_name, files in per_class_files.items():
        prompts = TEACHER_PROMPTS[cls_name]
        teacher.set_classes(prompts, teacher.get_text_pe(prompts))
        cls_idx = CLASS_TO_IDX[cls_name]
        kept = 0
        fallback_full = 0

        for img_path in files:
            out_img = NICHE_IMG_DIR / f"{img_path.stem}.jpg"
            out_lbl = NICHE_LBL_DIR / f"{img_path.stem}.txt"
            if out_img.exists() and out_lbl.exists():
                kept += 1
                continue
            try:
                im = Image.open(img_path).convert("RGB")
                res = teacher.predict(str(img_path), imgsz=640, conf=0.16, device=device, verbose=False)[0]
                boxes_xyxyn = res.boxes.xyxyn.cpu().numpy() if res.boxes is not None and len(res.boxes) > 0 else np.empty((0, 4))
                confs = res.boxes.conf.cpu().numpy() if res.boxes is not None and len(res.boxes) > 0 else np.empty((0,))

                accepted_lines: list[str] = []
                for box, conf in zip(boxes_xyxyn, confs):
                    x1, y1, x2, y2 = [float(v) for v in box]
                    bw, bh = x2 - x1, y2 - y1
                    if bw < 0.04 or bh < 0.04:
                        continue
                    px1 = max(0, int(x1 * im.width))
                    py1 = max(0, int(y1 * im.height))
                    px2 = min(im.width, max(px1 + 8, int(x2 * im.width)))
                    py2 = min(im.height, max(py1 + 8, int(y2 * im.height)))
                    crop_im = im.crop((px1, py1, px2, py2))
                    t_sim, best_obj = clip_cosine(crop_im, cls_name)
                    if (conf >= 0.36 and t_sim >= 0.15) or (t_sim >= 0.20) or (best_obj == cls_name and t_sim >= 0.16):
                        cx, cy = x1 + bw * 0.5, y1 + bh * 0.5
                        accepted_lines.append(f"{cls_idx} {cx:.6f} {cy:.6f} {bw:.6f} {bh:.6f}")

                if not accepted_lines:
                    t_sim, best_obj = clip_cosine(im, cls_name)
                    if best_obj == cls_name and t_sim >= 0.24:
                        accepted_lines.append(f"{cls_idx} 0.500000 0.500000 0.860000 0.860000")
                        fallback_full += 1

                if accepted_lines:
                    im.save(out_img, format="JPEG", quality=85)
                    out_lbl.write_text("\n".join(accepted_lines[:6]), encoding="utf-8")
                    kept += 1
            except Exception:
                continue

        counts[cls_name] = kept
        print(f"LABEL  {cls_name:18s}: {kept:3d}/{len(files):3d} verified (full-frame fallback: {fallback_full})", flush=True)

    os.chdir(prev_cwd)
    return counts


def main() -> None:
    t0 = time.perf_counter()
    per_class = fetch_all_niche()
    counts = auto_label_with_teacher(per_class)
    summary = {"elapsed_sec": round(time.perf_counter() - t0, 1), "labeled_counts": counts}
    (SCRATCH_ROOT / "niche_summary.json").write_text(json.dumps(summary, indent=2), "utf-8")
    print("\nSaved niche summary:", json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
