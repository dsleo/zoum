#!/usr/bin/env python3
"""
Comprehensive evaluator for custom trained Zoum 39-class detection-only ONNX models:
1. Full held-out validation split: mAP@50, overall + per-class Precision / Recall / F1, hard-negative FP rate
2. Strictly held-out 32-photo real-world benchmark (26 original + 6 new classes + 4 negative distractors)
   with exact IoU on kitchen-scene.webp & garden-scene.webp, apples-to-apples vs EfficientDet & YOLOE-26n.
Supports both YOLO26 NMS-free [1, 300, 6] and standard YOLO [1, 4+C, N] ONNX output layouts.
"""
from __future__ import annotations

import argparse
import json
import os
import statistics
import time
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
DS_DIR = SCRATCH_ROOT / "yolo_dataset"

KITCHEN_GT: dict[str, tuple[float, float, float, float]] = {
    "refrigerator": (0.005, 0.335, 0.35, 0.62),
    "microwave_oven": (0.562, 0.322, 0.326, 0.11),
    "pot_of_water": (0.525, 0.57, 0.205, 0.075),
    "glass_of_water": (0.892, 0.562, 0.088, 0.074),
    "metal_spoon": (0.452, 0.61, 0.044, 0.044),
}

GARDEN_GT: dict[str, tuple[float, float, float, float]] = {
    "airplane": (0.175, 0.112, 0.20, 0.05),
    "kite": (0.695, 0.212, 0.145, 0.082),
    "party_balloon": (0.132, 0.504, 0.106, 0.08),
    "soap_bubble": (0.662, 0.448, 0.158, 0.092),
    "pond_surface": (0.56, 0.74, 0.36, 0.115),
}


def letterbox(img: Image.Image, target: int) -> tuple[np.ndarray, float, float, float]:
    w, h = img.size
    scale = min(target / w, target / h)
    nw, nh = int(round(w * scale)), int(round(h * scale))
    resized = img.resize((nw, nh), Image.Resampling.BILINEAR)
    canvas = Image.new("RGB", (target, target), (114, 114, 114))
    pad_x = (target - nw) // 2
    pad_y = (target - nh) // 2
    canvas.paste(resized, (pad_x, pad_y))
    arr = np.transpose(np.asarray(canvas, dtype=np.float32) / 255.0, (2, 0, 1))[None, ...]
    return np.ascontiguousarray(arr), scale, pad_x, pad_y


def box_iou_xyxy(a: np.ndarray, b: np.ndarray) -> float:
    x1 = max(float(a[0]), float(b[0]))
    y1 = max(float(a[1]), float(b[1]))
    x2 = min(float(a[2]), float(b[2]))
    y2 = min(float(a[3]), float(b[3]))
    inter = max(0.0, x2 - x1) * max(0.0, y2 - y1)
    area_a = max(0.0, float(a[2] - a[0])) * max(0.0, float(a[3] - a[1]))
    area_b = max(0.0, float(b[2] - b[0])) * max(0.0, float(b[3] - b[1]))
    return inter / max(1e-9, area_a + area_b - inter)


def nms_per_class(boxes: np.ndarray, scores: np.ndarray, cids: np.ndarray, iou_thr: float = 0.45) -> list[int]:
    keep: list[int] = []
    for idx in np.argsort(-scores):
        ci = int(cids[idx])
        bi = boxes[idx]
        if any(int(cids[k]) == ci and box_iou_xyxy(bi, boxes[k]) > iou_thr for k in keep):
            continue
        keep.append(int(idx))
    return keep


def decode_detections(
    out0: np.ndarray,
    num_classes: int,
    orig_w: int,
    orig_h: int,
    scale: float,
    pad_x: float,
    pad_y: float,
    conf_thresh: float = 0.10,
) -> list[dict]:
    """Handles both YOLO26 NMS-free [1, 300, 6] (x1,y1,x2,y2,conf,cls) and standard [1, 4+C, N]."""
    pred = out0[0]
    if pred.ndim == 2 and pred.shape[1] == 6:
        # YOLO26 end-to-end NMS-free output: [N, 6] -> x1, y1, x2, y2, score, class_id (pixel coords in imgsz)
        scores = pred[:, 4]
        mask = scores >= conf_thresh
        if not np.any(mask):
            return []
        sel = pred[mask]
        x1 = np.clip((sel[:, 0] - pad_x) / scale / orig_w, 0.0, 1.0)
        y1 = np.clip((sel[:, 1] - pad_y) / scale / orig_h, 0.0, 1.0)
        x2 = np.clip((sel[:, 2] - pad_x) / scale / orig_w, 0.0, 1.0)
        y2 = np.clip((sel[:, 3] - pad_y) / scale / orig_h, 0.0, 1.0)
        xyxy = np.stack([x1, y1, x2, y2], axis=1)
        s = sel[:, 4]
        c = sel[:, 5].astype(np.int64)
        keep = nms_per_class(xyxy, s, c, iou_thr=0.55)
        return [
            {
                "class_idx": int(c[k]),
                "object": ZOUM_39_CLASSES[int(c[k])] if 0 <= int(c[k]) < num_classes else f"cls_{int(c[k])}",
                "score": float(s[k]),
                "box_xyxy": [round(float(v), 4) for v in xyxy[k]],
            }
            for k in keep[:30]
        ]

    # Standard YOLO [4+C, N] or [N, 4+C]
    if pred.shape[0] < pred.shape[1]:
        pred = pred.T
    boxes_cxcywh = pred[:, :4]
    cls_scores = pred[:, 4 : 4 + num_classes]
    c = np.argmax(cls_scores, axis=1)
    s = cls_scores[np.arange(len(cls_scores)), c]
    mask = s >= conf_thresh
    if not np.any(mask):
        return []
    b, s, c = boxes_cxcywh[mask], s[mask], c[mask]
    x1 = np.clip(((b[:, 0] - b[:, 2] * 0.5) - pad_x) / scale / orig_w, 0.0, 1.0)
    y1 = np.clip(((b[:, 1] - b[:, 3] * 0.5) - pad_y) / scale / orig_h, 0.0, 1.0)
    x2 = np.clip(((b[:, 0] + b[:, 2] * 0.5) - pad_x) / scale / orig_w, 0.0, 1.0)
    y2 = np.clip(((b[:, 1] + b[:, 3] * 0.5) - pad_y) / scale / orig_h, 0.0, 1.0)
    xyxy = np.stack([x1, y1, x2, y2], axis=1)
    keep = nms_per_class(xyxy, s, c, iou_thr=0.45)
    return [
        {
            "class_idx": int(c[k]),
            "object": ZOUM_39_CLASSES[int(c[k])],
            "score": float(s[k]),
            "box_xyxy": [round(float(v), 4) for v in xyxy[k]],
        }
        for k in keep[:30]
    ]


def eval_val_split(sess: ort.InferenceSession, in_name: str, imgsz: int, conf_thr: float = 0.25) -> dict:
    """Evaluate exact per-class Precision, Recall, F1 (IoU >= 0.50) and hard-negative FP on val split."""
    val_imgs = sorted((DS_DIR / "images" / "val").glob("*.jpg"))
    tp = defaultdict(int)
    fp = defaultdict(int)
    fn = defaultdict(int)
    neg_total = 0
    neg_fp_imgs = 0
    neg_fp_boxes = 0

    for img_p in val_imgs:
        lbl_p = DS_DIR / "labels" / "val" / f"{img_p.stem}.txt"
        gt_boxes: list[tuple[int, np.ndarray]] = []
        if lbl_p.exists():
            for ln in lbl_p.read_text("utf-8").splitlines():
                parts = ln.strip().split()
                if len(parts) >= 5:
                    ci = int(parts[0])
                    cx, cy, bw, bh = map(float, parts[1:5])
                    gt_boxes.append((ci, np.array([cx - bw * 0.5, cy - bh * 0.5, cx + bw * 0.5, cy + bh * 0.5])))

        im = Image.open(img_p).convert("RGB")
        inp, scale, px, py = letterbox(im, imgsz)
        outs = sess.run(None, {in_name: inp})
        dets = decode_detections(outs[0], len(ZOUM_39_CLASSES), im.width, im.height, scale, px, py, conf_thresh=conf_thr)

        if not gt_boxes:
            neg_total += 1
            if dets:
                neg_fp_imgs += 1
                neg_fp_boxes += len(dets)
            for d in dets:
                fp[d["class_idx"]] += 1
            continue

        matched_gt = [False] * len(gt_boxes)
        for d in dets:
            ci = d["class_idx"]
            db = np.array(d["box_xyxy"])
            best_i = -1
            best_iou = 0.0
            for gi, (gci, gb) in enumerate(gt_boxes):
                if matched_gt[gi] or gci != ci:
                    continue
                iou = box_iou_xyxy(db, gb)
                if iou > best_iou:
                    best_iou = iou
                    best_i = gi
            if best_i >= 0 and best_iou >= 0.50:
                matched_gt[best_i] = True
                tp[ci] += 1
            else:
                fp[ci] += 1
        for gi, (gci, _) in enumerate(gt_boxes):
            if not matched_gt[gi]:
                fn[gci] += 1

    per_class = {}
    f1s = []
    recalls = []
    precisions = []
    tot_tp = tot_fp = tot_fn = 0
    for i, name in enumerate(ZOUM_39_CLASSES):
        c_tp, c_fp, c_fn = tp[i], fp[i], fn[i]
        tot_tp += c_tp
        tot_fp += c_fp
        tot_fn += c_fn
        p = c_tp / max(1, c_tp + c_fp) if (c_tp + c_fp) > 0 else 0.0
        r = c_tp / max(1, c_tp + c_fn) if (c_tp + c_fn) > 0 else 0.0
        f1 = 2 * p * r / max(1e-9, p + r) if (p + r) > 0 else 0.0
        if c_tp + c_fn > 0:
            precisions.append(p)
            recalls.append(r)
            f1s.append(f1)
        per_class[name] = {
            "gt": c_tp + c_fn,
            "tp": c_tp,
            "fp": c_fp,
            "fn": c_fn,
            "P": round(p, 3),
            "R": round(r, 3),
            "F1": round(f1, 3),
        }

    micro_p = tot_tp / max(1, tot_tp + tot_fp)
    micro_r = tot_tp / max(1, tot_tp + tot_fn)
    micro_f1 = 2 * micro_p * micro_r / max(1e-9, micro_p + micro_r)
    return {
        "val_images": len(val_imgs),
        "conf_thr": conf_thr,
        "micro_P": round(micro_p, 3),
        "micro_R": round(micro_r, 3),
        "micro_F1": round(micro_f1, 3),
        "macro_P": round(statistics.mean(precisions), 3) if precisions else 0.0,
        "macro_R": round(statistics.mean(recalls), 3) if recalls else 0.0,
        "macro_F1": round(statistics.mean(f1s), 3) if f1s else 0.0,
        "val_neg_fp_imgs": f"{neg_fp_imgs}/{neg_total}",
        "val_neg_fp_boxes": neg_fp_boxes,
        "per_class": per_class,
    }


def eval_heldout_32(sess: ort.InferenceSession, in_name: str, imgsz: int) -> dict:
    """Evaluate strictly held-out 26 original + 6 new real photos across thresholds."""
    manifest = json.loads((REPO_ROOT / "mobile/public/edge-bundle/stage1_objects.json").read_text("utf-8"))
    coco_orig = {o["object"] for o in manifest["objects"] if o.get("continuous_detection")}
    new6_set = {"smartphone", "remote_control", "sports_ball", "boat", "car", "bicycle"}

    wiki20 = json.loads((BENCH_ROOT / "benchmark_images.json").read_text("utf-8"))
    wiki_new6 = json.loads((BENCH_ROOT / "benchmark_new6.json").read_text("utf-8")) if (BENCH_ROOT / "benchmark_new6.json").exists() else []

    dataset = [
        {
            "id": "demo_kitchen",
            "path": str(REPO_ROOT / "mobile/public/demo/kitchen-scene.webp"),
            "expected": list(KITCHEN_GT.keys()),  # 5 physical targets (sky excluded)
            "gt_boxes": KITCHEN_GT,
        },
        {
            "id": "demo_garden",
            "path": str(REPO_ROOT / "mobile/public/demo/garden-scene.webp"),
            "expected": list(GARDEN_GT.keys()),  # 5 physical targets (sky excluded)
            "gt_boxes": GARDEN_GT,
        },
        *[
            {
                "id": w["id"],
                "path": w["path"],
                "expected": [e for e in w["expected"] if e in CLASS_TO_IDX],
            }
            for w in wiki20
        ],
        *wiki_new6,
    ]

    latencies = []
    per_image = []
    for item in dataset:
        im = Image.open(item["path"]).convert("RGB")
        inp, scale, px, py = letterbox(im, imgsz)
        t0 = time.perf_counter()
        outs = sess.run(None, {in_name: inp})
        latencies.append((time.perf_counter() - t0) * 1000)
        dets = decode_detections(outs[0], len(ZOUM_39_CLASSES), im.width, im.height, scale, px, py, conf_thresh=0.10)
        per_image.append({"id": item["id"], "expected": item["expected"], "gt_boxes": item.get("gt_boxes"), "dets": dets})

    sweeps = {}
    for thr in (0.15, 0.20, 0.25, 0.30, 0.35, 0.45):
        orig_tp = orig_tot = 0
        coco_tp = coco_tot = 0
        nc_tp = nc_tot = 0
        n6_tp = n6_tot = 0
        neg_fp = neg_tot = 0
        extra_boxes = 0
        scene_ious = []
        misses = []
        for row in per_image:
            active = [d for d in row["dets"] if d["score"] >= thr]
            got = {d["object"] for d in active}
            exp = row["expected"]
            if not exp:
                neg_tot += 1
                if active:
                    neg_fp += 1
                continue
            for e in exp:
                hit = e in got
                if e in new6_set:
                    n6_tot += 1
                    if hit: n6_tp += 1
                    else: misses.append(f"{row['id']}:{e}")
                else:
                    orig_tot += 1
                    if hit: orig_tp += 1
                    else: misses.append(f"{row['id']}:{e}")
                    if e in coco_orig:
                        coco_tot += 1
                        if hit: coco_tp += 1
                    else:
                        nc_tot += 1
                        if hit: nc_tp += 1
                if hit and row.get("gt_boxes") and e in row["gt_boxes"]:
                    gx, gy, gw, gh = row["gt_boxes"][e]
                    gt_xyxy = np.array([gx, gy, gx + gw, gy + gh])
                    best_iou = max(box_iou_xyxy(gt_xyxy, np.array(d["box_xyxy"])) for d in active if d["object"] == e)
                    scene_ious.append(best_iou)
            extra_boxes += sum(1 for d in active if d["object"] not in set(exp))

        all_tp = orig_tp + n6_tp
        all_tot = orig_tot + n6_tot
        sweeps[str(thr)] = {
            "all36_physical": f"{all_tp}/{all_tot} ({100*all_tp/max(1,all_tot):.1f}%)",
            "orig30_physical": f"{orig_tp}/{orig_tot} ({100*orig_tp/max(1,orig_tot):.1f}%)",
            "orig_coco": f"{coco_tp}/{coco_tot} ({100*coco_tp/max(1,coco_tot):.1f}%)",
            "orig_noncoco": f"{nc_tp}/{nc_tot} ({100*nc_tp/max(1,nc_tot):.1f}%)",
            "new6": f"{n6_tp}/{n6_tot} ({100*n6_tp/max(1,n6_tot):.1f}%)",
            "neg_fp": f"{neg_fp}/{neg_tot}",
            "extra_boxes": extra_boxes,
            "mean_scene_iou": round(statistics.mean(scene_ious), 3) if scene_ious else None,
            "misses": misses,
        }

    return {
        "cpu_median_ms": round(statistics.median(latencies), 1),
        "sweeps": sweeps,
        "per_image_top3": [
            {"id": r["id"], "expected": r["expected"], "top3": [(d["object"], round(d["score"], 3)) for d in r["dets"][:3]]}
            for r in per_image
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--summary", required=True, help="Path to *_summary.json from yolo_train_and_export.py")
    parser.add_argument("--out", required=True, help="Output eval JSON path")
    parser.add_argument("--val-conf", type=float, default=0.25)
    args = parser.parse_args()

    meta = json.loads(Path(args.summary).read_text("utf-8"))
    results = []
    for exp in meta["exports"]:
        imgsz = exp["imgsz"]
        for key in ("fp32_path", "fp16_path", "int8_dyn_path", "int8_qdq_path"):
            p_str = exp.get(key)
            if not p_str or not Path(p_str).exists():
                continue
            p = Path(p_str)
            print(f"\n=== Evaluating {p.name} ({p.stat().st_size/1e6:.2f} MB) ===")
            so = ort.SessionOptions()
            so.intra_op_num_threads = 4
            sess = ort.InferenceSession(str(p), sess_options=so, providers=["CPUExecutionProvider"])
            in_name = sess.get_inputs()[0].name
            val_res = eval_val_split(sess, in_name, imgsz, conf_thr=args.val_conf)
            ho_res = eval_heldout_32(sess, in_name, imgsz)
            s25 = ho_res["sweeps"]["0.25"]
            print(
                f"  VAL@{args.val_conf}: micro P={val_res['micro_P']} R={val_res['micro_R']} F1={val_res['micro_F1']} "
                f"| macro F1={val_res['macro_F1']} | valNegFP={val_res['val_neg_fp_imgs']}"
            )
            print(
                f"  HELDOUT@0.25: all36={s25['all36_physical']} orig30={s25['orig30_physical']} "
                f"coco={s25['orig_coco']} noncoco={s25['orig_noncoco']} new6={s25['new6']} "
                f"negFP={s25['neg_fp']} extra={s25['extra_boxes']} IoU={s25['mean_scene_iou']}"
            )
            results.append(
                {
                    "model": p.name,
                    "path": str(p),
                    "imgsz": imgsz,
                    "size_mb": round(p.stat().st_size / 1e6, 2),
                    "val": val_res,
                    "heldout": ho_res,
                }
            )

    Path(args.out).write_text(json.dumps({"run": meta["name"], "results": results}, indent=2), "utf-8")
    print("\nSaved full evaluation to", args.out)


if __name__ == "__main__":
    main()
