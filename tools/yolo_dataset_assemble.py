#!/usr/bin/env python3
"""
Assemble the unified 39-class + hard-negative YOLO dataset from OpenImages V7 + teacher-verified
Wikimedia Commons niche classes:
- Disambiguates OpenImages `Balloon` boxes into `party_balloon` vs `hot_air_balloon` using MobileCLIP-S0
- Creates a clean stratified 85/15 train/val split + data.yaml
- Fetches 6 strictly held-out Wikipedia test photos for the 6 new classes
"""
from __future__ import annotations

import hashlib
import io
import json
import os
import random
import shutil
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

from zoum_classes import CLASS_TO_IDX, ZOUM_39_CLASSES

REPO_ROOT = Path(__file__).resolve().parents[1]
SCRATCH_ROOT = Path(
    os.environ.get(
        "ZOUM_DS_DIR",
        "/Users/leodreyfusschmidt/.gemini/antigravity-cli/brain/fb59f5b3-9259-4fd3-9477-7b4fe1e0d868/scratch/zoum_yolo_ds",
    )
)
BENCH_ROOT = Path("/Users/leodreyfusschmidt/.gemini/antigravity-cli/brain/fb59f5b3-9259-4fd3-9477-7b4fe1e0d868/scratch/yoloe_bench")
OUT_DS = SCRATCH_ROOT / "yolo_dataset"
SEED = 42


def disambiguate_openimages_balloons() -> tuple[int, int]:
    """Re-tag OpenImages `/m/01j51` (Balloon) boxes that are actually hot air balloons."""
    party_idx = CLASS_TO_IDX["party_balloon"]
    hot_idx = CLASS_TO_IDX["hot_air_balloon"]

    emb_meta = json.loads((REPO_ROOT / "mobile/public/edge-bundle/stage1_embeddings.json").read_text("utf-8"))
    emb_mat = np.fromfile(
        REPO_ROOT / "mobile/public/edge-bundle/stage1_embeddings.bin", dtype=np.float32
    ).reshape(emb_meta["count"], emb_meta["dim"])
    obj_to_i = {e["object"]: i for i, e in enumerate(emb_meta["entries"])}
    i_party = obj_to_i["party_balloon"]
    i_hot = obj_to_i["hot_air_balloon"]

    so = ort.SessionOptions()
    so.intra_op_num_threads = 4
    sess = ort.InferenceSession(
        str(REPO_ROOT / "mobile/public/models/mobileclip_s0_vision_fp16.onnx"),
        sess_options=so,
        providers=["CPUExecutionProvider"],
    )
    in_name = sess.get_inputs()[0].name

    oi_img = SCRATCH_ROOT / "raw_openimages" / "images"
    oi_lbl = SCRATCH_ROOT / "raw_openimages" / "labels"
    retagged = 0
    kept_party = 0

    for lbl_path in sorted(oi_lbl.glob("*.txt")):
        lines = [ln.strip() for ln in lbl_path.read_text("utf-8").splitlines() if ln.strip()]
        if not any(int(ln.split()[0]) == party_idx for ln in lines):
            continue
        img_path = oi_img / f"{lbl_path.stem}.jpg"
        if not img_path.exists():
            continue
        im = Image.open(img_path).convert("RGB")
        new_lines = []
        changed = False
        for ln in lines:
            parts = ln.split()
            ci = int(parts[0])
            if ci != party_idx:
                new_lines.append(ln)
                continue
            cx, cy, bw, bh = map(float, parts[1:5])
            x1 = max(0, int((cx - bw * 0.5) * im.width))
            y1 = max(0, int((cy - bh * 0.5) * im.height))
            x2 = min(im.width, max(x1 + 8, int((cx + bw * 0.5) * im.width)))
            y2 = min(im.height, max(y1 + 8, int((cy + bh * 0.5) * im.height)))
            crop = im.crop((x1, y1, x2, y2)).resize((256, 256), Image.Resampling.BILINEAR)
            arr = np.transpose(np.asarray(crop, dtype=np.float32) / 255.0, (2, 0, 1))[None, ...]
            out = sess.run(None, {in_name: arr})[0].astype(np.float32).reshape(-1)
            out /= max(1e-9, float(np.linalg.norm(out)))
            s_party = float(emb_mat[i_party] @ out)
            s_hot = float(emb_mat[i_hot] @ out)
            if s_hot > s_party + 0.02:
                parts[0] = str(hot_idx)
                retagged += 1
                changed = True
            else:
                kept_party += 1
            new_lines.append(" ".join(parts))
        if changed:
            lbl_path.write_text("\n".join(new_lines), encoding="utf-8")
    return kept_party, retagged


def fetch_new6_heldout() -> list[dict]:
    """Fetch 6 strictly held-out Wikipedia lead photos for the 6 new classes."""
    headers = {"User-Agent": "ZoumScienceBenchmark/1.0 (https://github.com/dsleo/zoum)"}
    out_dir = BENCH_ROOT / "images_new6"
    out_dir.mkdir(parents=True, exist_ok=True)
    specs = [
        ("new_smartphone", ["smartphone"], ["Smartphone", "IPhone"]),
        ("new_remote", ["remote_control"], ["Remote_control"]),
        ("new_sports_ball", ["sports_ball"], ["Ball_(association_football)", "Basketball_(ball)"]),
        ("new_boat", ["boat"], ["Boat", "Sailboat"]),
        ("new_car", ["car"], ["Car", "Sedan_(automobile)"]),
        ("new_bicycle", ["bicycle"], ["Bicycle"]),
    ]
    rows = []
    for key, expected, titles in specs:
        out_p = out_dir / f"{key}.jpg"
        for title in titles:
            try:
                url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{urllib.parse.quote(title)}"
                req = urllib.request.Request(url, headers=headers)
                with urllib.request.urlopen(req, timeout=15) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                src = (data.get("thumbnail") or {}).get("source") or (data.get("originalimage") or {}).get("source")
                if not src or ".svg" in src.lower():
                    continue
                req2 = urllib.request.Request(src, headers=headers)
                with urllib.request.urlopen(req2, timeout=20) as resp2:
                    raw = resp2.read()
                im = Image.open(io.BytesIO(raw)).convert("RGB")
                im.save(out_p, format="JPEG", quality=90)
                rows.append({"id": key, "path": str(out_p), "expected": expected, "source_title": f"enwiki:{title}"})
                print(f"HELDOUT {key:18s} ({im.width}x{im.height}) <- {title}")
                break
            except Exception:
                continue
    if rows:
        (BENCH_ROOT / "benchmark_new6.json").write_text(json.dumps(rows, indent=2), "utf-8")
    return rows


def assemble_split() -> None:
    if OUT_DS.exists():
        shutil.rmtree(OUT_DS)
    for sub in ("images/train", "images/val", "labels/train", "labels/val"):
        (OUT_DS / sub).mkdir(parents=True, exist_ok=True)

    # Collect all (img_path, lbl_path, primary_class_or_neg)
    samples: list[tuple[Path, Path, int]] = []
    for src_name in ("raw_openimages", "raw_niche"):
        img_dir = SCRATCH_ROOT / src_name / "images"
        lbl_dir = SCRATCH_ROOT / src_name / "labels"
        if not img_dir.exists():
            continue
        for img_p in sorted(img_dir.glob("*.jpg")):
            lbl_p = lbl_dir / f"{img_p.stem}.txt"
            if not lbl_p.exists():
                continue
            lines = [ln.strip() for ln in lbl_p.read_text("utf-8").splitlines() if ln.strip()]
            if not lines:
                samples.append((img_p, lbl_p, -1))
            else:
                # Primary class = rarest class present, or first box class
                cids = [int(ln.split()[0]) for ln in lines]
                samples.append((img_p, lbl_p, cids[0]))

    # Group by primary class for clean stratified 85/15 split & cap extreme over-representation
    by_cls: dict[int, list[tuple[Path, Path]]] = defaultdict(list)
    for img_p, lbl_p, cid in samples:
        by_cls[cid].append((img_p, lbl_p))

    rng = random.Random(SEED)
    train_counts: dict[str, int] = defaultdict(int)
    val_counts: dict[str, int] = defaultdict(int)
    n_train = n_val = n_neg_train = n_neg_val = 0

    for cid, items in sorted(by_cls.items()):
        # Cap extreme over-representation deterministically, then assign val via stable stem hash (~15%)
        # so adding new images to a class in later iterations never reshuffles existing images across train/val.
        items.sort(key=lambda pair: hashlib.md5(pair[0].stem.encode("utf-8")).hexdigest())
        cap = 400 if cid == -1 else 220
        items = items[:cap]
        val_items = [pair for pair in items if int(hashlib.md5(pair[0].stem.encode("utf-8")).hexdigest()[:4], 16) % 100 < 15]
        train_items = [pair for pair in items if pair not in val_items]
        if len(items) >= 4 and not val_items:
            val_items = [items[0]]
            train_items = items[1:]

        for split_name, subset in (("train", train_items), ("val", val_items)):
            for img_p, lbl_p in subset:
                dst_img = OUT_DS / "images" / split_name / img_p.name
                dst_lbl = OUT_DS / "labels" / split_name / lbl_p.name
                # Hardlink when on same filesystem to avoid duplicating disk space!
                try:
                    os.link(img_p, dst_img)
                    os.link(lbl_p, dst_lbl)
                except OSError:
                    shutil.copy2(img_p, dst_img)
                    shutil.copy2(lbl_p, dst_lbl)

                lines = [ln.strip() for ln in lbl_p.read_text("utf-8").splitlines() if ln.strip()]
                if not lines:
                    if split_name == "train":
                        n_neg_train += 1
                    else:
                        n_neg_val += 1
                else:
                    seen_c = {int(ln.split()[0]) for ln in lines}
                    for c in seen_c:
                        cname = ZOUM_39_CLASSES[c]
                        if split_name == "train":
                            train_counts[cname] += 1
                        else:
                            val_counts[cname] += 1
                if split_name == "train":
                    n_train += 1
                else:
                    n_val += 1

    # Build balanced training list (2x-3x oversampling for rare classes < 110 images; val stays 100% unmodified)
    train_lines_balanced: list[str] = []
    for img_p in sorted((OUT_DS / "images" / "train").glob("*.jpg")):
        lbl_p = OUT_DS / "labels" / "train" / f"{img_p.stem}.txt"
        lines = [ln.strip() for ln in lbl_p.read_text("utf-8").splitlines() if ln.strip()]
        cids = {int(ln.split()[0]) for ln in lines}
        min_cnt = min((train_counts[ZOUM_39_CLASSES[c]] for c in cids), default=999)
        if min_cnt < 40:
            reps = 3
        elif min_cnt < 85:
            reps = 2
        else:
            reps = 1
        for _ in range(reps):
            train_lines_balanced.append(str(img_p))
    rng.shuffle(train_lines_balanced)
    (OUT_DS / "train_balanced.txt").write_text("\n".join(train_lines_balanced) + "\n", encoding="utf-8")

    # Write Ultralytics data.yaml pointing to balanced train list + untouched val split
    yaml_lines = [
        f"path: {OUT_DS}",
        "train: train_balanced.txt",
        "val: images/val",
        f"nc: {len(ZOUM_39_CLASSES)}",
        "names:",
    ]
    for i, name in enumerate(ZOUM_39_CLASSES):
        yaml_lines.append(f"  {i}: {name}")
    (OUT_DS / "data.yaml").write_text("\n".join(yaml_lines) + "\n", encoding="utf-8")

    print(f"\n=== ASSEMBLED DATASET ({n_train} unique train -> {len(train_lines_balanced)} balanced epoch samples, {n_val} val; negatives: {n_neg_train} train / {n_neg_val} val) ===")
    missing_or_low = []
    for name in ZOUM_39_CLASSES:
        tr, va = train_counts[name], val_counts[name]
        flag = "  <-- LOW" if tr < 40 else ""
        print(f"  {name:20s}: train={tr:3d}  val={va:3d}{flag}")
        if tr < 40:
            missing_or_low.append((name, tr, va))

    summary = {
        "n_train": n_train,
        "n_val": n_val,
        "n_neg_train": n_neg_train,
        "n_neg_val": n_neg_val,
        "train_counts": dict(train_counts),
        "val_counts": dict(val_counts),
        "low_classes": missing_or_low,
    }
    (SCRATCH_ROOT / "dataset_summary.json").write_text(json.dumps(summary, indent=2), "utf-8")


def main() -> None:
    kept_party, retagged_hot = disambiguate_openimages_balloons()
    print(f"Balloon disambiguation: kept {kept_party} party_balloon boxes, re-tagged {retagged_hot} -> hot_air_balloon")
    assemble_split()
    if not (BENCH_ROOT / "benchmark_new6.json").exists():
        fetch_new6_heldout()


if __name__ == "__main__":
    main()
