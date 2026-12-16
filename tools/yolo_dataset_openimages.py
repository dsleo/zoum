#!/usr/bin/env python3
"""
Download human-labeled OpenImages V7 training + validation samples for Zoum's 27 boxable classes
plus ~400 pure hard-negative indoor/outdoor background images (0 Zoum targets).
Streams rare classes from OpenImages train CSV without storing the multi-GB CSV on disk,
and resizes downloaded images to max 640px JPEG so the entire dataset stays compact (~350 MB).
"""
from __future__ import annotations

import concurrent.futures
import csv
import io
import json
import os
import random
import urllib.request
from collections import defaultdict
from pathlib import Path

from PIL import Image

from zoum_classes import CLASS_TO_IDX, HARD_NEGATIVE_MIDS, OPENIMAGES_MID_MAP

SCRATCH_ROOT = Path(
    os.environ.get(
        "ZOUM_DS_DIR",
        "/Users/leodreyfusschmidt/.gemini/antigravity-cli/brain/fb59f5b3-9259-4fd3-9477-7b4fe1e0d868/scratch/zoum_yolo_ds",
    )
)
META_DIR = SCRATCH_ROOT / "meta"
OI_IMG_DIR = SCRATCH_ROOT / "raw_openimages" / "images"
OI_LBL_DIR = SCRATCH_ROOT / "raw_openimages" / "labels"
OI_IMG_DIR.mkdir(parents=True, exist_ok=True)
OI_LBL_DIR.mkdir(parents=True, exist_ok=True)

TARGET_PER_CLASS = 150
TARGET_HARD_NEG = 400
MAX_SIDE = 640
SEED = 42


def collect_from_local_csvs() -> tuple[dict[str, list[tuple[str, str]]], dict[tuple[str, str], list[tuple[int, float, float, float, float]]], list[tuple[str, str]]]:
    """Scan validation + test CSVs for all target boxes and clean hard-negative images."""
    mid_to_cls = {m: c for c, ms in OPENIMAGES_MID_MAP.items() for m in ms}
    all_target_mids = set(mid_to_cls.keys())

    # (split, image_id) -> list of (cls_idx, cx, cy, w, h)
    img_boxes: dict[tuple[str, str], list[tuple[int, float, float, float, float]]] = defaultdict(list)
    cls_images: dict[str, set[tuple[str, str]]] = defaultdict(set)
    neg_candidates: set[tuple[str, str]] = set()
    dirty_for_neg: set[tuple[str, str]] = set()

    for split in ("validation", "test"):
        csv_path = META_DIR / f"{split}-annotations-bbox.csv"
        with csv_path.open("r", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                mid = r["LabelName"]
                key = (split, r["ImageID"])
                if mid in all_target_mids:
                    dirty_for_neg.add(key)
                    if r.get("IsDepiction") == "1" or r.get("IsGroupOf") == "1":
                        continue
                    x1, x2 = float(r["XMin"]), float(r["XMax"])
                    y1, y2 = float(r["YMin"]), float(r["YMax"])
                    w, h = x2 - x1, y2 - y1
                    if w < 0.025 or h < 0.025 or w > 0.99 or h > 0.99:
                        continue
                    cls_name = mid_to_cls[mid]
                    img_boxes[key].append((CLASS_TO_IDX[cls_name], x1 + w * 0.5, y1 + h * 0.5, w, h))
                    cls_images[cls_name].add(key)
                elif mid in HARD_NEGATIVE_MIDS:
                    neg_candidates.add(key)

    clean_negs = sorted(neg_candidates - dirty_for_neg)
    rng = random.Random(SEED)
    rng.shuffle(clean_negs)
    cls_lists = {c: sorted(v) for c, v in cls_images.items()}
    return cls_lists, img_boxes, clean_negs[:TARGET_HARD_NEG]


def supplement_rare_from_train_stream(
    rare_classes: list[str],
    cls_lists: dict[str, list[tuple[str, str]]],
    img_boxes: dict[tuple[str, str], list[tuple[int, float, float, float, float]]],
) -> None:
    """Stream OpenImages v6 train bbox CSV and capture only rows for rare target MIDs."""
    if not rare_classes:
        return
    rare_mid_to_cls = {m: c for c in rare_classes for m in OPENIMAGES_MID_MAP[c]}
    all_mid_to_cls = {m: c for c, ms in OPENIMAGES_MID_MAP.items() for m in ms}
    need_counts = {c: max(0, TARGET_PER_CLASS - len(cls_lists.get(c, []))) for c in rare_classes}
    print(f"Streaming OpenImages train CSV for {len(rare_classes)} rare classes: {need_counts}")

    url = "https://storage.googleapis.com/openimages/v6/oidv6-train-annotations-bbox.csv"
    req = urllib.request.Request(url, headers={"User-Agent": "ZoumDatasetBuilder/1.0"})
    found_per_cls: dict[str, set[str]] = defaultdict(set)
    # Cap scanned rows once all rare classes have enough (or reach 150-220 buffer each)
    cap_per_cls = {c: need_counts[c] + 30 for c in rare_classes}

    with urllib.request.urlopen(req, timeout=60) as resp:
        text_stream = io.TextIOWrapper(resp, encoding="utf-8", errors="ignore")
        reader = csv.DictReader(text_stream)
        rows_scanned = 0
        for r in reader:
            rows_scanned += 1
            mid = r["LabelName"]
            rare_cls = rare_mid_to_cls.get(mid)
            if rare_cls is None:
                continue
            if len(found_per_cls[rare_cls]) >= cap_per_cls[rare_cls]:
                # Stop early once every rare class hit its cap (except truly ultra-rare ones)
                if rows_scanned % 250_000 == 0:
                    still = {c: cap_per_cls[c] - len(found_per_cls[c]) for c in rare_classes if len(found_per_cls[c]) < cap_per_cls[c]}
                    if not still:
                        break
                continue
            if r.get("IsDepiction") == "1" or r.get("IsGroupOf") == "1":
                continue
            x1, x2 = float(r["XMin"]), float(r["XMax"])
            y1, y2 = float(r["YMin"]), float(r["YMax"])
            w, h = x2 - x1, y2 - y1
            if w < 0.03 or h < 0.03 or w > 0.99 or h > 0.99:
                continue
            key = ("train", r["ImageID"])
            cls_name = all_mid_to_cls[mid]
            img_boxes[key].append((CLASS_TO_IDX[cls_name], x1 + w * 0.5, y1 + h * 0.5, w, h))
            found_per_cls[rare_cls].add(r["ImageID"])
            if rows_scanned % 1_000_000 == 0:
                summary = {c: len(found_per_cls[c]) for c in rare_classes}
                print(f"  scanned {rows_scanned // 1_000_000}M train rows -> {summary}", flush=True)
                if all(len(found_per_cls[c]) >= cap_per_cls[c] for c in rare_classes):
                    break

    for c in rare_classes:
        existing = set(cls_lists.get(c, []))
        for img_id in sorted(found_per_cls[c]):
            existing.add(("train", img_id))
        cls_lists[c] = sorted(existing)
    print("Post-train-stream counts:", {c: len(cls_lists.get(c, [])) for c in rare_classes})


def download_one(item: tuple[str, str, list[tuple[int, float, float, float, float]]]) -> tuple[str, bool]:
    split, img_id, boxes = item
    stem = f"oi_{split}_{img_id}"
    img_out = OI_IMG_DIR / f"{stem}.jpg"
    lbl_out = OI_LBL_DIR / f"{stem}.txt"
    if img_out.exists() and lbl_out.exists():
        return stem, True

    url = f"https://s3.amazonaws.com/open-images-dataset/{split}/{img_id}.jpg"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "ZoumDatasetBuilder/1.0"})
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = resp.read()
        im = Image.open(io.BytesIO(raw)).convert("RGB")
        if max(im.size) > MAX_SIDE:
            im.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.BILINEAR)
        im.save(img_out, format="JPEG", quality=85)
        lines = [f"{ci} {cx:.6f} {cy:.6f} {bw:.6f} {bh:.6f}" for (ci, cx, cy, bw, bh) in boxes]
        lbl_out.write_text("\n".join(lines), encoding="utf-8")
        return stem, True
    except Exception:
        return stem, False


def main() -> None:
    cls_lists, img_boxes, hard_negs = collect_from_local_csvs()
    rare_classes = [c for c in OPENIMAGES_MID_MAP if len(cls_lists.get(c, [])) < TARGET_PER_CLASS]
    supplement_rare_from_train_stream(rare_classes, cls_lists, img_boxes)

    rng = random.Random(SEED)
    selected_keys: dict[tuple[str, str], list[tuple[int, float, float, float, float]]] = {}
    per_cls_selected: dict[str, int] = {}

    # Sample up to TARGET_PER_CLASS images per class (preferring images with clean non-tiny boxes)
    for c in sorted(OPENIMAGES_MID_MAP):
        pool = list(cls_lists.get(c, []))
        rng.shuffle(pool)
        chosen = pool[:TARGET_PER_CLASS]
        per_cls_selected[c] = len(chosen)
        for key in chosen:
            selected_keys[key] = img_boxes[key]

    # Add pure hard negatives (empty box lists)
    for key in hard_negs:
        if key not in selected_keys:
            selected_keys[key] = []

    print(f"\nDownloading {len(selected_keys)} OpenImages photos ({len(hard_negs)} hard negatives)...")
    jobs = [(split, img_id, boxes) for (split, img_id), boxes in selected_keys.items()]
    ok = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=24) as pool:
        for i, (_, success) in enumerate(pool.map(download_one, jobs), 1):
            if success:
                ok += 1
            if i % 400 == 0 or i == len(jobs):
                print(f"  progress: {i}/{len(jobs)} ({ok} saved)", flush=True)

    summary = {
        "total_jobs": len(jobs),
        "downloaded_ok": ok,
        "hard_negatives": len(hard_negs),
        "per_class_selected": per_cls_selected,
    }
    (SCRATCH_ROOT / "openimages_summary.json").write_text(json.dumps(summary, indent=2), "utf-8")
    print("Saved OpenImages summary:", json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
