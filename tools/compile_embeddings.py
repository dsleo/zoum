"""Build-time MobileCLIP-S0 text embedding compiler for the Edge Bundle.

Precomputes L2-normalized Float32 embeddings for:
  1. dist/stage1_embeddings.bin + .json  (all ontology objects + negative background prompts)
  2. dist/stage2_embeddings.bin + .json  (all multi-state object visual states)

Also stages the FP16 vision-only ONNX model (`mobileclip_s0_vision_fp16.onnx`)
into `mobile/public/models/` so ZERO text encoder runs on the user's phone.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
import urllib.request
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from tools.build import build_repository

HF_REPO = "Xenova/mobileclip_s0"
HF_REVISION = "757d59c9c6870a76a4b0306f05f5061bca15c39f"
HF_BASE = f"https://huggingface.co/{HF_REPO}/resolve/{HF_REVISION}"
CACHE_DIR = REPO_ROOT / ".cache" / "mobileclip_s0"

# Calibrated negative/background classes so tapping an empty wall, floor, or face
# triggers honest Calibrated Abstention ("Not in the vetted science map yet").
NEGATIVE_BACKGROUND_PROMPTS: list[tuple[str, list[str]]] = [
    ("__bg_wall__", ["a photo of a blank plain wall or ceiling", "blank white kitchen cabinets or painted wall"]),
    ("__bg_floor__", ["a photo of an empty carpet or wood floor", "a plain floor surface"]),
    ("__bg_table__", ["a photo of an empty wooden table or countertop", "a blank desk surface"]),
    ("__bg_person__", ["a photo of a person's hand, arm, or face", "a portrait of a person"]),
    ("__bg_furniture__", ["a photo of a couch, chair, bed, or wooden door", "living room furniture"]),
    ("__bg_clutter__", ["a photo of an empty doorway, hallway, or random indoor background", "ordinary household clutter"]),
]


MODEL_HASHES = {
    "tokenizer.json": "72ed5c96db5729294468543e4bc75fce14ca63f58e37300290189ba1c1e52b85",
    "onnx/text_model_fp16.onnx": "2f74b7b3abd9f3a70dcc60115f627bbadb9534606ac841400f9841f49bf980cc",
    "onnx/vision_model_fp16.onnx": "22b1d36ecc6837e8205aee05003440a25e1c1ee0c7e2945dbb9dd597211c59dc",
}


def _download_if_missing(rel_url: str, dst: Path) -> Path:
    dst.parent.mkdir(parents=True, exist_ok=True)
    expected = MODEL_HASHES[rel_url]
    if dst.exists() and hashlib.sha256(dst.read_bytes()).hexdigest() == expected:
        return dst
    url = f"{HF_BASE}/{rel_url}"
    print(f"Downloading pinned asset {rel_url} ...")
    tmp = dst.with_suffix(dst.suffix + ".part")
    urllib.request.urlretrieve(url, tmp)
    if hashlib.sha256(tmp.read_bytes()).hexdigest() != expected:
        tmp.unlink()
        raise RuntimeError(f"Checksum mismatch: {rel_url}")
    tmp.replace(dst)
    return dst


def _load_text_encoder() -> tuple[Tokenizer, ort.InferenceSession]:
    tok_path = _download_if_missing("tokenizer.json", CACHE_DIR / "tokenizer.json")
    # Use FP16 text encoder (INT8 quantization degrades MobileCLIP-S0 cosine geometry)
    text_onnx = _download_if_missing(
        "onnx/text_model_fp16.onnx", CACHE_DIR / "text_model_fp16.onnx"
    )
    tokenizer = Tokenizer.from_file(str(tok_path))
    tokenizer.enable_truncation(max_length=77)
    pad_id = tokenizer.token_to_id("!")
    if pad_id is None:
        pad_id = 0
    tokenizer.enable_padding(length=77, pad_id=pad_id)

    session = ort.InferenceSession(
        str(text_onnx), providers=["CPUExecutionProvider"]
    )
    return tokenizer, session


def _encode_prompts(
    tokenizer: Tokenizer, session: ort.InferenceSession, prompts: list[str]
) -> np.ndarray:
    """Encode text prompts into L2-normalized Float32 embeddings of shape [N, D]."""
    encoded = tokenizer.encode_batch(prompts)
    input_ids = np.array([e.ids for e in encoded], dtype=np.int64)
    input_names = [inp.name for inp in session.get_inputs()]
    feeds: dict[str, np.ndarray] = {input_names[0]: input_ids}
    if "attention_mask" in input_names:
        feeds["attention_mask"] = np.array(
            [e.attention_mask for e in encoded], dtype=np.int64
        )

    outputs = session.run(None, feeds)
    # MobileCLIP ONNX text_model outputs text_embeds [N, 512]
    out_names = [o.name for o in session.get_outputs()]
    if "text_embeds" in out_names:
        embeds = outputs[out_names.index("text_embeds")]
    else:
        embeds = outputs[0]
    embeds = np.asarray(embeds, dtype=np.float32)
    if embeds.ndim == 3:
        embeds = embeds[:, 0, :]
    norms = np.linalg.norm(embeds, axis=-1, keepdims=True)
    return embeds / np.clip(norms, 1e-8, None)


def _ensemble_object_prompts(obj: dict) -> list[str]:
    name = obj["display_name"].lower()
    prompts = [
        f"a photo of a {name}",
        f"a close-up photo of a {name}",
        f"an everyday {name}",
    ]
    for syn in obj.get("synonyms", [])[:2]:
        prompts.append(f"a photo of a {syn.lower()}")
    return prompts


def _ensemble_state_prompts(obj_name: str, cand: dict) -> list[str]:
    cue = cand["visual_cue"].rstrip(".").lower()
    state_words = cand["state"].replace("_", " ")
    return [
        f"a photo of {obj_name.lower()} showing {state_words}",
        f"a photo of {obj_name.lower()}: {cue}",
        f"{cue}",
    ]


def compile_embeddings(root: Path = REPO_ROOT) -> None:
    dist_dir = root / "dist"
    if not (dist_dir / "stage1_objects.json").exists():
        report, _ = build_repository(root, quiet=True)
        if not report.ok:
            raise RuntimeError("Ontology validation failed; cannot compile embeddings.")

    stage1 = json.loads((dist_dir / "stage1_objects.json").read_text(encoding="utf-8"))
    stage2 = json.loads((dist_dir / "stage2_states.json").read_text(encoding="utf-8"))
    obj_display = {o["object"]: o["display_name"] for o in stage1["objects"]}

    # Ensure vision-only FP16 model (22.9 MB) is downloaded and staged for mobile
    vision_cache = _download_if_missing(
        "onnx/vision_model_fp16.onnx", CACHE_DIR / "vision_model_fp16.onnx"
    )
    mobile_models = root / "mobile" / "public" / "models"
    if (root / "mobile").exists():
        mobile_models.mkdir(parents=True, exist_ok=True)
        old_int8 = mobile_models / "mobileclip_s0_vision_int8.onnx"
        if old_int8.exists():
            old_int8.unlink()
        shutil.copy2(vision_cache, mobile_models / "mobileclip_s0_vision_fp16.onnx")

    tokenizer, session = _load_text_encoder()

    # 1. Stage 1 embeddings (all ontology objects + negative background prompts)
    s1_vectors: list[np.ndarray] = []
    s1_entries: list[dict] = []

    for obj in stage1["objects"]:
        prompts = _ensemble_object_prompts(obj)
        vecs = _encode_prompts(tokenizer, session, prompts)
        mean_vec = vecs.mean(axis=0)
        mean_vec /= max(float(np.linalg.norm(mean_vec)), 1e-8)
        s1_entries.append(
            {
                "index": len(s1_vectors),
                "object": obj["object"],
                "display_name": obj["display_name"],
                "min_age": obj["min_age"],
                "is_background": False,
            }
        )
        s1_vectors.append(mean_vec.astype(np.float32))

    for bg_id, bg_prompts in NEGATIVE_BACKGROUND_PROMPTS:
        vecs = _encode_prompts(tokenizer, session, bg_prompts)
        mean_vec = vecs.mean(axis=0)
        mean_vec /= max(float(np.linalg.norm(mean_vec)), 1e-8)
        s1_entries.append(
            {
                "index": len(s1_vectors),
                "object": bg_id,
                "display_name": "Background",
                "min_age": 0,
                "is_background": True,
            }
        )
        s1_vectors.append(mean_vec.astype(np.float32))

    s1_matrix = np.stack(s1_vectors, axis=0).astype("<f4")
    dim = int(s1_matrix.shape[1])

    (dist_dir / "stage1_embeddings.bin").write_bytes(s1_matrix.tobytes())
    (dist_dir / "stage1_embeddings.json").write_text(
        json.dumps(
            {
                "model": HF_REPO,
                "revision": HF_REVISION,
                "manifest_sha256": hashlib.sha256((dist_dir / "stage1_objects.json").read_bytes()).hexdigest(),
                "dtype": "float32",
                "dim": dim,
                "count": len(s1_entries),
                "entries": s1_entries,
            },
            indent=2,
            ensure_ascii=False,
        )
        + "\n",
        encoding="utf-8",
    )

    # 2. Stage 2 embeddings (multi-state objects -> visual state vectors)
    s2_vectors: list[np.ndarray] = []
    s2_map: dict[str, list[dict]] = {}

    for obj_id, candidates in sorted(stage2["multi_state_objects"].items()):
        name = obj_display.get(obj_id, obj_id.replace("_", " "))
        s2_map[obj_id] = []
        for cand in candidates:
            prompts = _ensemble_state_prompts(name, cand)
            vecs = _encode_prompts(tokenizer, session, prompts)
            mean_vec = vecs.mean(axis=0)
            mean_vec /= max(float(np.linalg.norm(mean_vec)), 1e-8)
            s2_map[obj_id].append(
                {
                    "index": len(s2_vectors),
                    "state": cand["state"],
                    "mechanism_id": cand["mechanism_id"],
                    "mechanism_title": cand["mechanism_title"],
                    "visual_cue": cand["visual_cue"],
                    "min_age": cand["min_age"],
                }
            )
            s2_vectors.append(mean_vec.astype(np.float32))

    s2_matrix = (
        np.stack(s2_vectors, axis=0).astype("<f4")
        if s2_vectors
        else np.zeros((0, dim), dtype="<f4")
    )
    (dist_dir / "stage2_embeddings.bin").write_bytes(s2_matrix.tobytes())
    (dist_dir / "stage2_embeddings.json").write_text(
        json.dumps(
            {
                "model": HF_REPO,
                "revision": HF_REVISION,
                "manifest_sha256": hashlib.sha256((dist_dir / "stage1_objects.json").read_bytes()).hexdigest(),
                "dtype": "float32",
                "dim": dim,
                "count": len(s2_vectors),
                "multi_state_objects": s2_map,
            },
            indent=2,
            ensure_ascii=False,
        )
        + "\n",
        encoding="utf-8",
    )

    # Sync compiled embeddings into mobile/public/edge-bundle/
    mobile_bundle = root / "mobile" / "public" / "edge-bundle"
    if (root / "mobile").exists():
        mobile_bundle.mkdir(parents=True, exist_ok=True)
        for fname in (
            "stage1_embeddings.bin",
            "stage1_embeddings.json",
            "stage2_embeddings.bin",
            "stage2_embeddings.json",
        ):
            shutil.copy2(dist_dir / fname, mobile_bundle / fname)

    print(
        f"Compiled MobileCLIP-S0 embeddings (dim={dim}): "
        f"stage1={len(s1_entries)} vectors ({s1_matrix.nbytes // 1024} KB), "
        f"stage2={len(s2_vectors)} vectors ({s2_matrix.nbytes // 1024} KB)."
    )


def verify_on_image(image_path: Path, root: Path = REPO_ROOT) -> None:
    """Quick CLI verification of vision_model_fp16.onnx against stage1_embeddings.bin."""
    from PIL import Image

    vision_onnx = CACHE_DIR / "vision_model_fp16.onnx"
    session = ort.InferenceSession(str(vision_onnx), providers=["CPUExecutionProvider"])

    img = Image.open(image_path).convert("RGB")
    # Center-crop shortest edge -> resize 256x256 -> rescale [0, 1] CHW
    w, h = img.size
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    img = img.crop((left, top, left + side, top + side)).resize(
        (256, 256), Image.Resampling.BICUBIC
    )
    arr = np.asarray(img, dtype=np.float32) / 255.0
    chw = np.transpose(arr, (2, 0, 1))[None, ...]

    in_name = session.get_inputs()[0].name
    outputs = session.run(None, {in_name: chw})
    out_names = [o.name for o in session.get_outputs()]
    emb = outputs[out_names.index("image_embeds")] if "image_embeds" in out_names else outputs[0]
    emb = np.asarray(emb, dtype=np.float32).reshape(-1)
    emb /= max(float(np.linalg.norm(emb)), 1e-8)

    meta = json.loads((root / "dist" / "stage1_embeddings.json").read_text(encoding="utf-8"))
    mat = np.frombuffer(
        (root / "dist" / "stage1_embeddings.bin").read_bytes(), dtype="<f4"
    ).reshape(meta["count"], meta["dim"])

    sims = mat @ emb
    top_idx = np.argsort(-sims)[:5]
    print(f"\nTop-5 MobileCLIP-S0 matches for {image_path.name}:")
    for idx in top_idx:
        entry = meta["entries"][int(idx)]
        tag = "[BG]" if entry["is_background"] else "[ONT]"
        print(f"  {tag} {entry['object']:<24} cos={sims[idx]:.4f}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Compile MobileCLIP-S0 Stage 1 & Stage 2 binary embeddings."
    )
    parser.add_argument(
        "--verify-image",
        type=Path,
        default=None,
        help="Optional path to an image to test top-5 cosine matches after compilation.",
    )
    args = parser.parse_args(argv)
    compile_embeddings(REPO_ROOT)
    if args.verify_image:
        verify_on_image(args.verify_image, REPO_ROOT)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
