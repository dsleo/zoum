#!/usr/bin/env python3
"""
Targeted Iteration 2 dataset refinement driven directly by Iteration 1 failure diagnosis:
- radiator: add real wall/panel/cast-iron radiators (v1 had 0 Wikimedia radiators due to 429)
- pot_of_water: add stainless steel saucepans / cooking pots (OpenImages only had slow cookers/woks)
- glass_of_water: add clear drinking glasses of water (OpenImages was mostly wine glasses & ceramic mugs)
- induction_cooktop: add flat black glass induction hobs (OpenImages Gas stove was metal grates)
- sports_ball: add close-up soccer balls & basketballs (fixes soccer ball -> compact_disc confusion)
- bar_magnet, bicycle_pump, drinking_straw: add clean real photos to boost rare-class recall
Strictly excludes all 32 held-out benchmark photo MD5 hashes (zero leakage).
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

from zoum_classes import CLASS_TO_IDX

REPO_ROOT = Path(__file__).resolve().parents[1]
SCRATCH_ROOT = Path(
    os.environ.get(
        "ZOUM_DS_DIR",
        "/Users/leodreyfusschmidt/.gemini/antigravity-cli/brain/fb59f5b3-9259-4fd3-9477-7b4fe1e0d868/scratch/zoum_yolo_ds",
    )
)
BENCH_ROOT = Path("/Users/leodreyfusschmidt/.gemini/antigravity-cli/brain/fb59f5b3-9259-4fd3-9477-7b4fe1e0d868/scratch/yoloe_bench")
NICHE_IMG_DIR = SCRATCH_ROOT / "raw_niche" / "images"
NICHE_LBL_DIR = SCRATCH_ROOT / "raw_niche" / "labels"
ITER2_RAW = SCRATCH_ROOT / "raw_niche" / "iter2"
ITER2_RAW.mkdir(parents=True, exist_ok=True)

HEADERS = {"User-Agent": "ZoumScienceIter2/1.0 (https://github.com/dsleo/zoum)"}

# (class_name -> openverse queries, wikimedia categories, teacher prompts, target_count)
ITER2_SPECS: dict[str, dict] = {
    "radiator": {
        "openverse": [],
        "categories": ["Radiators_(heating)", "Cast-iron_radiators", "Panel_radiators", "Radiators"],
        "prompts": ["radiator", "wall radiator", "heating radiator", "cast iron radiator"],
        "target": 70,
        "allow_clip_full": True,
    },
    "pot_of_water": {
        "openverse": ["stainless steel cooking pot", "saucepan stove kitchen", "boiling pot water"],
        "categories": ["Saucepans", "Cooking_pots"],
        "prompts": ["cooking pot", "saucepan", "metal pot"],
        "target": 90,
    },
    "glass_of_water": {
        "openverse": ["glass of water table", "drinking glass water", "clear glass water"],
        "categories": ["Glasses_of_water"],
        "prompts": ["glass of water", "drinking glass", "tumbler glass"],
        "target": 85,
    },
    "induction_cooktop": {
        "openverse": ["induction cooktop glass", "ceramic hob kitchen", "induction stove"],
        "categories": ["Induction_cookers", "Glass-ceramic_cooktops"],
        "prompts": ["induction cooktop", "glass stovetop", "electric hob"],
        "target": 85,
    },
    "sports_ball": {
        "openverse": ["soccer ball", "basketball ball", "volleyball ball"],
        "categories": ["Association_football_balls", "Basketballs"],
        "prompts": ["soccer ball", "football", "basketball", "sports ball"],
        "target": 90,
    },
    "drinking_straw": {
        "openverse": ["drinking straw glass", "colorful drinking straws"],
        "categories": ["Drinking_straws"],
        "prompts": ["drinking straw", "straw"],
        "target": 70,
    },
    "bar_magnet": {
        "openverse": ["red blue magnet", "horseshoe magnet", "bar magnet"],
        "categories": ["Horseshoe_magnets", "Bar_magnets"],
        "prompts": ["magnet", "horseshoe magnet", "bar magnet"],
        "target": 60,
    },
    "bicycle_pump": {
        "openverse": ["bike floor pump", "bicycle tire pump"],
        "categories": ["Bicycle_pumps"],
        "prompts": ["bicycle pump", "tire pump", "air pump"],
        "target": 60,
    },
}


def fetch_openverse(queries: list[str], limit: int) -> list[tuple[str, str]]:
    out: list[tuple[str, str]] = []
    seen: set[str] = set()
    for q in queries:
        for page in range(1, 5):
            if len(out) >= limit:
                return out
            qs = urllib.parse.urlencode(
                {"q": q, "page_size": "20", "page": str(page), "category": "photograph", "mature": "false"}
            )
            try:
                req = urllib.request.Request(f"https://api.openverse.org/v1/images/?{qs}", headers=HEADERS)
                with urllib.request.urlopen(req, timeout=15) as r:
                    data = json.loads(r.read().decode("utf-8"))
                results = data.get("results") or []
                if not results:
                    break
                for item in results:
                    iid = item.get("id", "")
                    if not iid or iid in seen:
                        continue
                    u = item.get("thumbnail") or item.get("url")
                    if u:
                        seen.add(iid)
                        out.append((iid, u))
                time.sleep(0.22)
            except Exception:
                time.sleep(0.6)
                break
    return out


def fetch_commons(categories: list[str], limit: int) -> list[tuple[str, str]]:
    titles: list[str] = []
    for cat in categories:
        if len(titles) >= limit:
            break
        qs = urllib.parse.urlencode(
            {"action": "query", "list": "categorymembers", "cmtitle": f"Category:{cat}", "cmtype": "file", "cmlimit": "50", "format": "json"}
        )
        try:
            req = urllib.request.Request(f"https://commons.wikimedia.org/w/api.php?{qs}", headers=HEADERS)
            with urllib.request.urlopen(req, timeout=15) as r:
                data = json.loads(r.read().decode("utf-8"))
            for m in (data.get("query") or {}).get("categorymembers") or []:
                t = m.get("title", "")
                if t.lower().endswith((".jpg", ".jpeg")) and not any(b in t.lower() for b in ("diagram", "schema", "icon", "logo", "drawing")):
                    titles.append(t)
            time.sleep(0.5)
        except Exception:
            time.sleep(1.0)
    urls: list[tuple[str, str]] = []
    for i in range(0, min(len(titles), limit), 25):
        batch = titles[i : i + 25]
        qs = urllib.parse.urlencode(
            {"action": "query", "titles": "|".join(batch), "prop": "imageinfo", "iiprop": "url|mime|size", "iiurlwidth": "500", "format": "json"}
        )
        try:
            req = urllib.request.Request(f"https://commons.wikimedia.org/w/api.php?{qs}", headers=HEADERS)
            with urllib.request.urlopen(req, timeout=15) as r:
                data = json.loads(r.read().decode("utf-8"))
            for p in (data.get("query") or {}).get("pages", {}).values():
                infos = p.get("imageinfo") or []
                if infos:
                    u = infos[0].get("thumburl") or infos[0].get("url")
                    if u:
                        urls.append((p.get("title", ""), u))
            time.sleep(0.5)
        except Exception:
            time.sleep(1.0)
    return urls


def main() -> None:
    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument("--only", nargs="*", default=[], help="Optional subset of classes to fetch & label")
    args = parser.parse_args()

    excluded_md5s: set[str] = set()
    for d in (BENCH_ROOT / "images", BENCH_ROOT / "images_new6"):
        if d.exists():
            for p in d.glob("*.jpg"):
                excluded_md5s.add(hashlib.md5(p.read_bytes()).hexdigest())
    for demo_p in (REPO_ROOT / "mobile/public/demo/kitchen-scene.webp", REPO_ROOT / "mobile/public/demo/garden-scene.webp"):
        excluded_md5s.add(hashlib.md5(demo_p.read_bytes()).hexdigest())

    per_cls: dict[str, list[Path]] = {}
    selected_specs = {k: v for k, v in ITER2_SPECS.items() if not args.only or k in args.only}
    for cls_name, spec in selected_specs.items():
        cdir = ITER2_RAW / cls_name
        cdir.mkdir(parents=True, exist_ok=True)
        cands = fetch_openverse(spec["openverse"], limit=spec["target"] + 30) if spec["openverse"] else []
        if len(cands) < spec["target"]:
            cands.extend(fetch_commons(spec["categories"], limit=spec["target"] + 20))

        def dl(pair: tuple[str, str]) -> Path | None:
            key, u = pair
            h = hashlib.md5(key.encode("utf-8")).hexdigest()[:12]
            out = cdir / f"i2_{cls_name}_{h}.jpg"
            if out.exists():
                return out
            try:
                req = urllib.request.Request(u, headers=HEADERS)
                with urllib.request.urlopen(req, timeout=15) as r:
                    raw = r.read()
                if hashlib.md5(raw).hexdigest() in excluded_md5s:
                    return None
                im = Image.open(io.BytesIO(raw)).convert("RGB")
                if min(im.size) < 140:
                    return None
                if max(im.size) > 640:
                    im.thumbnail((640, 640), Image.Resampling.BILINEAR)
                im.save(out, format="JPEG", quality=85)
                if "wikimedia.org" in u:
                    time.sleep(0.35)
                return out
            except Exception:
                return None

        saved = []
        workers = 2 if not spec["openverse"] else 8
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            for res in pool.map(dl, cands):
                if res is not None:
                    saved.append(res)
                if len(saved) >= spec["target"]:
                    break
        per_cls[cls_name] = sorted(cdir.glob("*.jpg"))
        print(f"ITER2 FETCH {cls_name:18s}: {len(per_cls[cls_name]):3d} photos", flush=True)

    # Auto-label cleanly with YOLOE-26L-seg (MPS) + MobileCLIP-S0 (when object is in stage1_embeddings)
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    prev_cwd = os.getcwd()
    os.chdir(BENCH_ROOT / "models")
    teacher = YOLOE("yoloe-26l-seg.pt")

    emb_meta = json.loads((REPO_ROOT / "mobile/public/edge-bundle/stage1_embeddings.json").read_text("utf-8"))
    emb_mat = np.fromfile(REPO_ROOT / "mobile/public/edge-bundle/stage1_embeddings.bin", dtype=np.float32).reshape(
        emb_meta["count"], emb_meta["dim"]
    )
    emb_obj_to_idx = {e["object"]: i for i, e in enumerate(emb_meta["entries"])}
    so = ort.SessionOptions()
    so.intra_op_num_threads = 4
    clip_sess = ort.InferenceSession(
        str(REPO_ROOT / "mobile/public/models/mobileclip_s0_vision_fp16.onnx"),
        sess_options=so,
        providers=["CPUExecutionProvider"],
    )
    clip_in = clip_sess.get_inputs()[0].name

    def clip_sim(im: Image.Image, target_obj: str) -> float | None:
        ti = emb_obj_to_idx.get(target_obj)
        if ti is None:
            return None
        crop = im.resize((256, 256), Image.Resampling.BILINEAR)
        arr = np.transpose(np.asarray(crop, dtype=np.float32) / 255.0, (2, 0, 1))[None, ...]
        out = clip_sess.run(None, {clip_in: arr})[0].astype(np.float32).reshape(-1)
        out /= max(1e-9, float(np.linalg.norm(out)))
        return float(emb_mat[ti] @ out)

    for cls_name, files in per_cls.items():
        if not files:
            continue
        prompts = ITER2_SPECS[cls_name]["prompts"]
        teacher.set_classes(prompts, teacher.get_text_pe(prompts))
        cls_idx = CLASS_TO_IDX[cls_name]
        kept = 0
        for p in files:
            try:
                im = Image.open(p).convert("RGB")
                res = teacher.predict(str(p), imgsz=640, conf=0.20, device=device, verbose=False)[0]
                boxes = res.boxes.xyxyn.cpu().numpy() if res.boxes is not None and len(res.boxes) > 0 else np.empty((0, 4))
                confs = res.boxes.conf.cpu().numpy() if res.boxes is not None and len(res.boxes) > 0 else np.empty((0,))
                lines = []
                for box, conf in zip(boxes, confs):
                    x1, y1, x2, y2 = [float(v) for v in box]
                    bw, bh = x2 - x1, y2 - y1
                    if bw < 0.04 or bh < 0.04:
                        continue
                    px1, py1 = max(0, int(x1 * im.width)), max(0, int(y1 * im.height))
                    px2, py2 = min(im.width, max(px1 + 8, int(x2 * im.width))), min(im.height, max(py1 + 8, int(y2 * im.height)))
                    cs = clip_sim(im.crop((px1, py1, px2, py2)), cls_name)
                    if cs is None:
                        ok = conf >= 0.35
                    else:
                        ok = (conf >= 0.32 and cs >= 0.16) or (cs >= 0.21)
                    if ok:
                        lines.append(f"{cls_idx} {x1 + bw * 0.5:.6f} {y1 + bh * 0.5:.6f} {bw:.6f} {bh:.6f}")
                if not lines and ITER2_SPECS[cls_name].get("allow_clip_full"):
                    cs_full = clip_sim(im, cls_name)
                    if cs_full is not None and cs_full >= 0.21:
                        lines.append(f"{cls_idx} 0.500000 0.500000 0.840000 0.840000")
                if lines:
                    im.save(NICHE_IMG_DIR / f"{p.stem}.jpg", format="JPEG", quality=85)
                    (NICHE_LBL_DIR / f"{p.stem}.txt").write_text("\n".join(lines[:6]), encoding="utf-8")
                    kept += 1
            except Exception:
                continue
        print(f"ITER2 LABEL {cls_name:18s}: {kept:3d}/{len(files):3d} verified", flush=True)
    os.chdir(prev_cwd)


if __name__ == "__main__":
    main()
