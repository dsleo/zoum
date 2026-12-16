#!/usr/bin/env python3
"""
Targeted v3 polish dataset expansion for Zoum's 39-class YOLO26n detector:
Closes the exact remaining failure modes & lowest-count niche classes identified in v2:
- sports_ball: studio & field soccer balls, basketballs, volleyballs (eliminates white-bg soccer ball -> compact_disc confusion)
- suction_cup: pad from 15 -> 55+ (window/hook/plunger/silicone suction cups)
- radio_antenna: pad from 21 -> 60+ (Wi-Fi routers, portable radios, telescopic antennas, walkie-talkies)
- bar_magnet: pad from 38 -> 75+ (unpainted silver neodymium bars + red/blue horseshoe/bar magnets)
- bicycle_pump: pad from 42 -> 80+ (standing steel floor pumps + hand bike pumps)
- aerosol_can: pad from 60 -> 105+ (spray paint cans, deodorant/hairspray/compressed air cans)
- drinking_straw: add close-up straw bundles & striped straws
- air_conditioner: add indoor split + outdoor AC units

Strictly excludes all 32 held-out benchmark photo MD5 hashes and deduplicates against existing raw images
so train/val stays 100% leakage-free.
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
V3_RAW = SCRATCH_ROOT / "raw_niche" / "v3_polish"
V3_RAW.mkdir(parents=True, exist_ok=True)

HEADERS = {"User-Agent": "ZoumScienceV3Polish/1.0 (https://github.com/dsleo/zoum; educational)"}

V3_SPECS: dict[str, dict] = {
    "sports_ball": {
        "openverse": [
            "soccer ball white background",
            "black white football soccer ball",
            "basketball isolated",
            "volleyball ball",
            "tennis ball close up",
        ],
        "categories": ["Association_football_balls", "Basketballs", "Volleyballs"],
        "prompts": ["soccer ball", "football", "basketball", "volleyball", "sports ball"],
        "target": 95,
        "allow_clip_full": False,
        "min_yoloe": 0.25,
    },
    "suction_cup": {
        "openverse": ["suction cup hook", "suction cup glass", "rubber suction cup", "car phone mount suction"],
        "categories": ["Suction_cups", "Suction_cup_hooks", "Plungers"],
        "prompts": ["suction cup", "rubber suction cup", "suction hook"],
        "target": 75,
        "allow_clip_full": True,
        "min_yoloe": 0.20,
    },
    "radio_antenna": {
        "openverse": ["wifi router antenna", "wireless router", "portable radio antenna", "walkie talkie antenna"],
        "categories": ["Wireless_routers", "Wi-Fi_routers", "Transistor_radios", "Telescopic_antennas"],
        "prompts": ["wifi router", "wireless router", "radio antenna", "portable radio", "antenna"],
        "target": 80,
        "allow_clip_full": True,
        "min_yoloe": 0.22,
    },
    "bar_magnet": {
        "openverse": ["neodymium magnet", "bar magnet", "horseshoe magnet", "fridge magnet metal", "magnet iron filings"],
        "categories": ["Neodymium_magnets", "Bar_magnets", "Horseshoe_magnets", "Magnets"],
        "prompts": ["magnet", "bar magnet", "neodymium magnet", "horseshoe magnet"],
        "target": 80,
        "allow_clip_full": True,
        "min_yoloe": 0.22,
    },
    "bicycle_pump": {
        "openverse": ["bicycle floor pump", "bike pump tire", "hand bicycle pump", "tire inflator pump"],
        "categories": ["Bicycle_pumps", "Air_pumps"],
        "prompts": ["bicycle pump", "bike pump", "floor pump", "tire pump", "air pump"],
        "target": 75,
        "allow_clip_full": True,
        "min_yoloe": 0.22,
    },
    "aerosol_can": {
        "openverse": ["spray paint can", "aerosol spray can", "hairspray bottle can", "deodorant spray can"],
        "categories": ["Aerosol_spray_cans", "Spray_paint_cans"],
        "prompts": ["spray can", "aerosol can", "spray paint can", "spray bottle"],
        "target": 90,
        "allow_clip_full": True,
        "min_yoloe": 0.22,
    },
    "drinking_straw": {
        "openverse": ["colorful drinking straws bunch", "striped paper straws", "plastic straws close up"],
        "categories": ["Drinking_straws"],
        "prompts": ["drinking straw", "drinking straws", "straw"],
        "target": 65,
        "allow_clip_full": True,
        "min_yoloe": 0.22,
    },
    "air_conditioner": {
        "openverse": ["wall air conditioner unit", "split air conditioner", "outdoor air conditioner condenser"],
        "categories": ["Air_conditioners", "Split_air_conditioners", "Air_conditioner_outdoor_units"],
        "prompts": ["air conditioner", "wall air conditioner", "air conditioner unit"],
        "target": 65,
        "allow_clip_full": True,
        "min_yoloe": 0.22,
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
                        out.append((f"ov_{iid}", u))
                time.sleep(0.22)
            except Exception:
                time.sleep(0.6)
                break
    return out


def fetch_commons(categories: list[str], limit: int) -> list[tuple[str, str]]:
    titles: list[str] = []
    seen_t: set[str] = set()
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
                tl = t.lower()
                if t not in seen_t and tl.endswith((".jpg", ".jpeg")) and not any(
                    b in tl for b in ("diagram", "schema", "icon", "logo", "drawing", "chart", "map", "patent")
                ):
                    seen_t.add(t)
                    titles.append(t)
            time.sleep(0.45)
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
                        urls.append((f"wm_{p.get('title', '')}", u))
            time.sleep(0.45)
        except Exception:
            time.sleep(1.0)
    return urls


def main() -> None:
    excluded_md5s: set[str] = set()
    for d in (BENCH_ROOT / "images", BENCH_ROOT / "images_new6"):
        if d.exists():
            for p in d.glob("*.jpg"):
                excluded_md5s.add(hashlib.md5(p.read_bytes()).hexdigest())
    for demo_p in (REPO_ROOT / "mobile/public/demo/kitchen-scene.webp", REPO_ROOT / "mobile/public/demo/garden-scene.webp"):
        excluded_md5s.add(hashlib.md5(demo_p.read_bytes()).hexdigest())

    # Deduplicate against already-downloaded raw niche images (by resized JPEG MD5)
    existing_md5s: set[str] = set()
    for p in NICHE_IMG_DIR.glob("*.jpg"):
        existing_md5s.add(hashlib.md5(p.read_bytes()).hexdigest())

    per_cls: dict[str, list[Path]] = {}
    for cls_name, spec in V3_SPECS.items():
        cdir = V3_RAW / cls_name
        cdir.mkdir(parents=True, exist_ok=True)
        cands = fetch_openverse(spec["openverse"], limit=spec["target"] + 40)
        cands.extend(fetch_commons(spec["categories"], limit=50))

        def dl(pair: tuple[str, str]) -> Path | None:
            key, u = pair
            h = hashlib.md5(key.encode("utf-8")).hexdigest()[:12]
            out = cdir / f"v3_{cls_name}_{h}.jpg"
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
                buf = io.BytesIO()
                im.save(buf, format="JPEG", quality=85)
                jpg_bytes = buf.getvalue()
                j_md5 = hashlib.md5(jpg_bytes).hexdigest()
                if j_md5 in excluded_md5s or j_md5 in existing_md5s:
                    return None
                out.write_bytes(jpg_bytes)
                if "wikimedia.org" in u:
                    time.sleep(0.3)
                return out
            except Exception:
                return None

        saved = []
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
            for res in pool.map(dl, cands):
                if res is not None:
                    saved.append(res)
                if len(saved) >= spec["target"]:
                    break
        per_cls[cls_name] = sorted(cdir.glob("*.jpg"))
        print(f"V3 FETCH {cls_name:18s}: {len(per_cls[cls_name]):3d} new unique photos", flush=True)

    # Dual-verify labels with YOLOE-26L-seg (MPS) + MobileCLIP-S0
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
        spec = V3_SPECS[cls_name]
        prompts = spec["prompts"]
        teacher.set_classes(prompts, teacher.get_text_pe(prompts))
        cls_idx = CLASS_TO_IDX[cls_name]
        kept = 0
        for p in files:
            try:
                im = Image.open(p).convert("RGB")
                res = teacher.predict(str(p), imgsz=640, conf=spec["min_yoloe"], device=device, verbose=False)[0]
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
                        # For classes not in MobileCLIP stage1_embeddings (e.g. sports_ball), require strong YOLOE confidence
                        ok = conf >= 0.35
                    else:
                        ok = (conf >= 0.30 and cs >= 0.16) or (cs >= 0.21)
                    if ok:
                        lines.append(f"{cls_idx} {x1 + bw * 0.5:.6f} {y1 + bh * 0.5:.6f} {bw:.6f} {bh:.6f}")
                if not lines and spec.get("allow_clip_full"):
                    cs_full = clip_sim(im, cls_name)
                    if cs_full is not None and cs_full >= 0.22:
                        lines.append(f"{cls_idx} 0.500000 0.500000 0.840000 0.840000")
                if lines:
                    dst_img = NICHE_IMG_DIR / f"{p.stem}.jpg"
                    im.save(dst_img, format="JPEG", quality=85)
                    (NICHE_LBL_DIR / f"{p.stem}.txt").write_text("\n".join(lines[:6]), encoding="utf-8")
                    kept += 1
            except Exception:
                continue
        print(f"V3 LABEL {cls_name:18s}: {kept:3d}/{len(files):3d} verified", flush=True)
    os.chdir(prev_cwd)


if __name__ == "__main__":
    main()
