#!/usr/bin/env python3
"""Targeted polite Wikimedia Commons category top-up for the 7 thinnest niche classes."""
from __future__ import annotations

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
NICHE_IMG_DIR = SCRATCH_ROOT / "raw_niche" / "images"
NICHE_LBL_DIR = SCRATCH_ROOT / "raw_niche" / "labels"
TOPUP_RAW = SCRATCH_ROOT / "raw_niche" / "topup"
TOPUP_RAW.mkdir(parents=True, exist_ok=True)

HEADERS = {"User-Agent": "ZoumScienceDatasetTopup/1.0 (https://github.com/dsleo/zoum; educational)"}

TOPUP_SPECS: dict[str, list[str]] = {
    "suction_cup": ["Suction_cups", "Suction_cup_hooks"],
    "radio_antenna": ["Wireless_routers", "Wi-Fi_routers", "Linksys_WRT54G_series", "Portable_radios"],
    "heat_pump": ["Heat_pumps", "Air_conditioner_outdoor_units", "Air-source_heat_pumps"],
    "bicycle_pump": ["Bicycle_pumps", "Air_pumps"],
    "bar_magnet": ["Magnets", "Horseshoe_magnets", "Bar_magnets", "Neodymium_magnets"],
    "compact_disc": ["Compact_discs", "Optical_discs", "DVDs", "CD-R"],
    "radiator": ["Radiators_(heating)", "Cast-iron_radiators", "Panel_radiators"],
}


def polite_commons(params: dict) -> dict:
    qs = urllib.parse.urlencode({**params, "format": "json"})
    url = f"https://commons.wikimedia.org/w/api.php?{qs}"
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=20) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(3.0 * (attempt + 1))
                continue
            return {}
        except Exception:
            time.sleep(1.0)
    return {}


def fetch_category_photos(cls_name: str, cats: list[str], target: int = 75) -> list[Path]:
    cls_dir = TOPUP_RAW / cls_name
    cls_dir.mkdir(parents=True, exist_ok=True)
    excluded_md5s = {
        hashlib.md5(p.read_bytes()).hexdigest()
        for p in (BENCH_ROOT / "images").glob("*.jpg")
    }

    titles: list[str] = []
    seen: set[str] = set()
    for cat in cats:
        data = polite_commons(
            {
                "action": "query",
                "list": "categorymembers",
                "cmtitle": f"Category:{cat}",
                "cmtype": "file",
                "cmlimit": "50",
            }
        )
        time.sleep(0.5)
        for m in (data.get("query") or {}).get("categorymembers") or []:
            t = m.get("title", "")
            if t not in seen and t.lower().endswith((".jpg", ".jpeg", ".png")):
                if not any(b in t.lower() for b in ("diagram", "schema", "icon", "logo", "drawing", "chart", "map")):
                    seen.add(t)
                    titles.append(t)

    # Resolve original/thumb URLs in polite batches of 25
    urls: list[tuple[str, str]] = []
    for i in range(0, min(len(titles), target + 25), 25):
        batch = titles[i : i + 25]
        data = polite_commons(
            {
                "action": "query",
                "titles": "|".join(batch),
                "prop": "imageinfo",
                "iiprop": "url|mime|size",
                "iiurlwidth": "500",
            }
        )
        time.sleep(0.6)
        for p in (data.get("query") or {}).get("pages", {}).values():
            infos = p.get("imageinfo") or []
            if not infos:
                continue
            info = infos[0]
            if info.get("mime") not in ("image/jpeg", "image/png"):
                continue
            u = info.get("thumburl") or info.get("url")
            if u:
                urls.append((p.get("title", ""), u))

    saved: list[Path] = []
    for title, u in urls:
        if len(saved) >= target:
            break
        h = hashlib.md5(title.encode("utf-8")).hexdigest()[:12]
        out = cls_dir / f"wmt_{cls_name}_{h}.jpg"
        if out.exists():
            saved.append(out)
            continue
        try:
            req = urllib.request.Request(u, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=15) as resp:
                raw = resp.read()
            if hashlib.md5(raw).hexdigest() in excluded_md5s:
                continue
            im = Image.open(io.BytesIO(raw)).convert("RGB")
            if min(im.size) < 140:
                continue
            if max(im.size) > 640:
                im.thumbnail((640, 640), Image.Resampling.BILINEAR)
            im.save(out, format="JPEG", quality=85)
            saved.append(out)
            time.sleep(0.25)
        except Exception:
            time.sleep(0.8)
            continue
    print(f"TOPUP FETCH {cls_name:16s}: {len(saved):3d} photos (from {len(urls)} resolved)", flush=True)
    return saved


def main() -> None:
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    per_cls = {c: fetch_category_photos(c, cats, target=75) for c, cats in TOPUP_SPECS.items()}

    prev_cwd = os.getcwd()
    os.chdir(BENCH_ROOT / "models")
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

    def clip_sim(im: Image.Image, target_obj: str) -> tuple[float, str]:
        crop = im.resize((256, 256), Image.Resampling.BILINEAR)
        arr = np.transpose(np.asarray(crop, dtype=np.float32) / 255.0, (2, 0, 1))[None, ...]
        out = clip_sess.run(None, {clip_in: arr})[0].astype(np.float32).reshape(-1)
        out /= max(1e-9, float(np.linalg.norm(out)))
        sims = emb_mat @ out
        bi = int(np.argmax(sims))
        ti = emb_obj_to_idx.get(target_obj)
        return (float(sims[ti]) if ti is not None else 0.0), emb_meta["entries"][bi]["object"]

    for cls_name, files in per_cls.items():
        if not files:
            continue
        prompts = TEACHER_PROMPTS[cls_name]
        teacher.set_classes(prompts, teacher.get_text_pe(prompts))
        cls_idx = CLASS_TO_IDX[cls_name]
        kept = 0
        for p in files:
            out_img = NICHE_IMG_DIR / f"{p.stem}.jpg"
            out_lbl = NICHE_LBL_DIR / f"{p.stem}.txt"
            try:
                im = Image.open(p).convert("RGB")
                res = teacher.predict(str(p), imgsz=640, conf=0.12, device=device, verbose=False)[0]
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
                    t_sim, best = clip_sim(im.crop((px1, py1, px2, py2)), cls_name)
                    # Curated Wikimedia category photos are already on-topic -> trust teacher box with lighter CLIP gate
                    if conf >= 0.25 or t_sim >= 0.16 or best == cls_name:
                        lines.append(f"{cls_idx} {x1 + bw * 0.5:.6f} {y1 + bh * 0.5:.6f} {bw:.6f} {bh:.6f}")
                if not lines:
                    t_sim, best = clip_sim(im, cls_name)
                    if t_sim >= 0.18 or best == cls_name:
                        lines.append(f"{cls_idx} 0.500000 0.500000 0.840000 0.840000")
                if lines:
                    im.save(out_img, format="JPEG", quality=85)
                    out_lbl.write_text("\n".join(lines[:6]), encoding="utf-8")
                    kept += 1
            except Exception:
                continue
        print(f"TOPUP LABEL {cls_name:16s}: {kept:3d}/{len(files):3d} verified", flush=True)

    os.chdir(prev_cwd)


if __name__ == "__main__":
    main()
