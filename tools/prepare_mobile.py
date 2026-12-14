"""Prepare all runtime assets from pinned models and npm's locked runtime packages."""
from __future__ import annotations
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
REVISION = '757d59c9c6870a76a4b0306f05f5061bca15c39f'
MODELS = {
    'models/efficientdet_lite0_int8.tflite': ('https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite', '0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb'),
    'models/mobileclip_s0_vision_fp16.onnx': (f'https://huggingface.co/Xenova/mobileclip_s0/resolve/{REVISION}/onnx/vision_model_fp16.onnx', '22b1d36ecc6837e8205aee05003440a25e1c1ee0c7e2945dbb9dd597211c59dc'),
}

def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()

def main() -> None:
    public = ROOT / 'mobile/public'
    for rel, (url, digest) in MODELS.items():
        dst = public / rel
        if not dst.exists() or sha(dst) != digest:
            dst.parent.mkdir(parents=True, exist_ok=True)
            tmp = dst.with_suffix('.part')
            urllib.request.urlretrieve(url, tmp)
            if sha(tmp) != digest:
                tmp.unlink()
                raise RuntimeError(f'Model checksum mismatch: {rel}')
            tmp.replace(dst)
    node = ROOT / 'mobile/node_modules'
    if not node.exists():
        raise RuntimeError('Run npm --prefix mobile ci first')
    (public / 'licenses').mkdir(exist_ok=True)
    shutil.copy2(node / '@fontsource/outfit/LICENSE', public / 'licenses/outfit.txt')
    mp_dir = public / 'mediapipe'
    mp_dir.mkdir(exist_ok=True)
    mp_files = ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']
    for existing in mp_dir.glob('*'):
        if existing.name not in mp_files and existing.is_file():
            existing.unlink()
    for name in mp_files:
        shutil.copy2(node / '@mediapipe/tasks-vision/wasm' / name, mp_dir / name)
    (public / 'ort').mkdir(exist_ok=True)
    for name in ['ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']:
        shutil.copy2(node / 'onnxruntime-web/dist' / name, public / 'ort' / name)
    subprocess.run([sys.executable, str(ROOT / 'tools/build.py')], cwd=ROOT, check=True)
    # Prune unused legacy top-level mechanism SVGs copied from repo root overlays/
    overlays_dir = public / 'overlays'
    exp_path = public / 'edge-bundle/experiences.fr.json'
    if overlays_dir.exists() and exp_path.exists():
        exp_data = json.loads(exp_path.read_text(encoding='utf-8'))
        used_assets = {e['visual']['asset'] for e in exp_data.get('experiences', [])}
        for svg in overlays_dir.glob('*.svg'):
            if f'overlays/{svg.name}' not in used_assets:
                svg.unlink()
    subprocess.run([sys.executable, str(ROOT / 'tools/compile_embeddings.py')], cwd=ROOT, check=True)
    (public / 'models/models.lock.json').write_text(json.dumps({
        'revision': REVISION, 'assets': {p: {'url': url, 'sha256': digest} for p, (url, digest) in MODELS.items()}
    }, indent=2) + '\n')
    print('Runtime assets prepared. Run npm --prefix mobile run build.')

if __name__ == '__main__':
    main()
