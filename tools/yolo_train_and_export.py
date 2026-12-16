#!/usr/bin/env python3
"""
Train detection-only YOLO26n (or YOLO11n) on Zoum's 39 physical classes using Apple M2 MPS GPU
(8 GB unified RAM safe: batch=16, workers=2, cache=False) and export FP32, FP16, and INT8 ONNX
at 384x384 and 320x320 (zero text encoder, zero segmentation branch).
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
import shutil
import time
from pathlib import Path

import numpy as np
import onnx
from onnxruntime.quantization import (
    CalibrationDataReader,
    QuantFormat,
    QuantType,
    quantize_dynamic,
    quantize_static,
)
from PIL import Image
import torch
from ultralytics import YOLO

SCRATCH_ROOT = Path(
    os.environ.get(
        "ZOUM_DS_DIR",
        "/Users/leodreyfusschmidt/.gemini/antigravity-cli/brain/fb59f5b3-9259-4fd3-9477-7b4fe1e0d868/scratch/zoum_yolo_ds",
    )
)
DS_DIR = SCRATCH_ROOT / "yolo_dataset"
RUNS_DIR = SCRATCH_ROOT / "runs"
EXPORT_DIR = SCRATCH_ROOT / "exports"
EXPORT_DIR.mkdir(parents=True, exist_ok=True)


class ValCalibrationReader(CalibrationDataReader):
    def __init__(self, image_paths: list[Path], input_name: str, imgsz: int) -> None:
        self.image_paths = image_paths
        self.input_name = input_name
        self.imgsz = imgsz
        self._idx = 0

    def get_next(self) -> dict[str, np.ndarray] | None:
        if self._idx >= len(self.image_paths):
            return None
        p = self.image_paths[self._idx]
        self._idx += 1
        im = Image.open(p).convert("RGB")
        w, h = im.size
        scale = min(self.imgsz / w, self.imgsz / h)
        nw, nh = int(round(w * scale)), int(round(h * scale))
        resized = im.resize((nw, nh), Image.Resampling.BILINEAR)
        canvas = Image.new("RGB", (self.imgsz, self.imgsz), (114, 114, 114))
        canvas.paste(resized, ((self.imgsz - nw) // 2, (self.imgsz - nh) // 2))
        arr = np.transpose(np.asarray(canvas, dtype=np.float32) / 255.0, (2, 0, 1))[None, ...]
        return {self.input_name: np.ascontiguousarray(arr)}


def gzip_mb(path: Path) -> float:
    return round(len(gzip.compress(path.read_bytes(), compresslevel=6)) / 1e6, 2)


def export_fp16_onnx(fp32_path: Path, fp16_path: Path) -> bool:
    try:
        from onnxconverter_common import float16  # type: ignore

        m = onnx.load(str(fp32_path))
        m16 = float16.convert_float_to_float16(m, keep_io_types=True)
        onnx.save(m16, str(fp16_path))
        return True
    except Exception:
        # Fallback: try onnxruntime.transformers.float16
        try:
            from onnxruntime.transformers import float16  # type: ignore

            m = onnx.load(str(fp32_path))
            m16 = float16.convert_float_to_float16(m, keep_io_types=True)
            onnx.save(m16, str(fp16_path))
            return True
        except Exception as exc:
            print(f"FP16 export skipped ({exc})")
            return False


def export_variants(best_pt: Path, tag: str, sizes: list[int], include_qdq: bool = True) -> list[dict]:
    val_imgs = sorted((DS_DIR / "images" / "val").glob("*.jpg"))[:120]
    exported_info: list[dict] = []

    for imgsz in sizes:
        print(f"\n=== Exporting {tag} @ {imgsz}x{imgsz} ===")
        model = YOLO(str(best_pt))
        raw_onnx = Path(
            model.export(
                format="onnx",
                imgsz=imgsz,
                dynamic=False,
                simplify=True,
                opset=17,
            )
        )
        fp32_dst = EXPORT_DIR / f"{tag}_{imgsz}_fp32.onnx"
        shutil.move(str(raw_onnx), str(fp32_dst))

        m = onnx.load(str(fp32_dst))
        inputs = [(i.name, [d.dim_value or d.dim_param for d in i.type.tensor_type.shape.dim]) for i in m.graph.input]
        outputs = [(o.name, [d.dim_value or d.dim_param for d in o.type.tensor_type.shape.dim]) for o in m.graph.output]
        in_name = inputs[0][0]

        rec: dict = {
            "tag": tag,
            "imgsz": imgsz,
            "inputs": inputs,
            "outputs": outputs,
            "fp32_path": str(fp32_dst),
            "fp32_mb": round(fp32_dst.stat().st_size / 1e6, 2),
            "fp32_gz_mb": gzip_mb(fp32_dst),
        }

        # FP16 ONNX (keep_io_types=True so JS feeds Float32Array directly!)
        fp16_dst = EXPORT_DIR / f"{tag}_{imgsz}_fp16.onnx"
        if export_fp16_onnx(fp32_dst, fp16_dst):
            rec["fp16_path"] = str(fp16_dst)
            rec["fp16_mb"] = round(fp16_dst.stat().st_size / 1e6, 2)
            rec["fp16_gz_mb"] = gzip_mb(fp16_dst)

        # Dynamic INT8 (weight-only QUInt8)
        int8_dyn_dst = EXPORT_DIR / f"{tag}_{imgsz}_int8_dyn.onnx"
        quantize_dynamic(
            model_input=str(fp32_dst),
            model_output=str(int8_dyn_dst),
            weight_type=QuantType.QUInt8,
        )
        rec["int8_dyn_path"] = str(int8_dyn_dst)
        rec["int8_dyn_mb"] = round(int8_dyn_dst.stat().st_size / 1e6, 2)
        rec["int8_dyn_gz_mb"] = gzip_mb(int8_dyn_dst)

        # Static INT8 QDQ calibrated on 120 real val images (optional — often degrades YOLO head precision)
        if include_qdq:
            int8_qdq_dst = EXPORT_DIR / f"{tag}_{imgsz}_int8_qdq.onnx"
            try:
                reader = ValCalibrationReader(val_imgs, in_name, imgsz)
                quantize_static(
                    model_input=str(fp32_dst),
                    model_output=str(int8_qdq_dst),
                    calibration_data_reader=reader,
                    quant_format=QuantFormat.QDQ,
                    activation_type=QuantType.QUInt8,
                    weight_type=QuantType.QInt8,
                    per_channel=True,
                    op_types_to_quantize=["Conv"],
                )
                rec["int8_qdq_path"] = str(int8_qdq_dst)
                rec["int8_qdq_mb"] = round(int8_qdq_dst.stat().st_size / 1e6, 2)
                rec["int8_qdq_gz_mb"] = gzip_mb(int8_qdq_dst)
            except Exception as exc:
                print(f"Static QDQ skipped ({exc})")

        print(json.dumps(rec, indent=2))
        exported_info.append(rec)

    return exported_info


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="yolo26n.pt", help="Base checkpoint (yolo26n.pt or yolo11n.pt)")
    parser.add_argument("--name", default="zoum_yolo26n_v1", help="Run name")
    parser.add_argument("--imgsz", type=int, default=384)
    parser.add_argument("--epochs", type=int, default=45)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--workers", type=int, default=2)
    parser.add_argument("--lr0", type=float, default=0.01)
    parser.add_argument("--scale", type=float, default=0.55)
    parser.add_argument("--mosaic", type=float, default=0.9)
    parser.add_argument("--close-mosaic", type=int, default=10)
    parser.add_argument("--skip-qdq", action="store_true")
    parser.add_argument("--resume-best", default="", help="Skip training and export existing best.pt")
    args = parser.parse_args()

    device = "mps" if torch.backends.mps.is_available() else "cpu"
    print(f"Device: {device} | Model: {args.model} | Run: {args.name} | imgsz={args.imgsz} epochs={args.epochs} batch={args.batch}")

    t0 = time.perf_counter()
    if args.resume_best:
        best_pt = Path(args.resume_best)
        train_metrics = {}
    else:
        os.chdir(SCRATCH_ROOT)
        model = YOLO(args.model)
        results = model.train(
            data=str(DS_DIR / "data.yaml"),
            epochs=args.epochs,
            imgsz=args.imgsz,
            batch=args.batch,
            workers=args.workers,
            device=device,
            cache=False,
            project=str(RUNS_DIR),
            name=args.name,
            exist_ok=True,
            patience=15,
            cos_lr=True,
            lr0=args.lr0,
            warmup_epochs=3.0,
            hsv_h=0.015,
            hsv_s=0.65,
            hsv_v=0.40,
            degrees=8.0,
            translate=0.12,
            scale=args.scale,
            fliplr=0.5,
            mosaic=args.mosaic,
            close_mosaic=args.close_mosaic,
            amp=False,  # MPS FP16 AMP can cause NaN box loss on some YOLO layers; FP32 on MPS is stable & fast
            plots=False,
        )
        best_pt = RUNS_DIR / args.name / "weights" / "best.pt"
        train_metrics = {
            "map50": round(float(results.results_dict.get("metrics/mAP50(B)", 0.0)), 4),
            "map50_95": round(float(results.results_dict.get("metrics/mAP50-95(B)", 0.0)), 4),
            "precision": round(float(results.results_dict.get("metrics/precision(B)", 0.0)), 4),
            "recall": round(float(results.results_dict.get("metrics/recall(B)", 0.0)), 4),
        }

    train_min = round((time.perf_counter() - t0) / 60, 2)
    exported = export_variants(best_pt, args.name, [384, 320], include_qdq=not args.skip_qdq)
    out_meta = {
        "name": args.name,
        "base_model": args.model,
        "device": device,
        "train_minutes": train_min,
        "best_pt": str(best_pt),
        "val_metrics": train_metrics,
        "exports": exported,
    }
    (EXPORT_DIR / f"{args.name}_summary.json").write_text(json.dumps(out_meta, indent=2), "utf-8")
    print("\nTraining + export complete:", json.dumps(out_meta, indent=2))


if __name__ == "__main__":
    main()
