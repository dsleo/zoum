# Everyday World Mechanism Graph

Data repository, ontology schema, deterministic validation & Edge Bundle compiler, and **Mobile-First Camera-Capture App (`mobile/`)** mapping everyday real-world `(object, observable_state)` observations to shared physical mechanisms, 2D AR overlays, and 5-tier explanations.

## Quickstart

### 1. Validate & Compile the Ontology Edge Bundle
```bash
uv sync
uv run tools/validate.py    # Schema, vocabulary, DAG, safety, and audit validation
uv run tools/build.py       # Exports JSON Schema, dist/ artifacts, and syncs mobile/public/edge-bundle/
uv run pytest               # 9 Python pipeline tests
```

### 2. Run & Test the Mobile Camera-Capture App (`mobile/`)
```bash
npm --prefix mobile install
npm --prefix mobile test      # 15 Vitest unit tests (1-Euro filter, IoU tracker, Stage 1/2 pipeline)
npm --prefix mobile run build # Strict TypeScript check + production PWA + ONNX Worker bundle
npm --prefix mobile run dev   # Start dev server on LAN (--host) to open directly on your phone
```

> **Testing on a real phone:** Run `npm --prefix mobile run dev` (or serve `mobile/dist/` over HTTPS, e.g. via a local HTTPS tunnel) and open on iPhone Safari or Android Chrome. Camera capture (`getUserMedia`) requires `localhost` or HTTPS on mobile browsers.

## Repository Structure

- `docs/`
  - [ontology-brief.md](docs/ontology-brief.md) — Data & Ontology Layer specification.
  - [capture-ar-architecture.md](docs/capture-ar-architecture.md) — Capture, Stage 1/2 Vision & AR Rendering specification.
  - [implementation-decisions.md](docs/implementation-decisions.md) — Architecture Decision Record (ADRs, model choices, filter parameters, QA findings, and verification results).
- `vocabulary/` — Controlled vocabularies (`domains.yaml`, `objects.yaml`).
- `mechanisms/` — 16 YAML mechanism nodes (10 core mechanisms + 6 root prerequisites, 36 unique `(object, state)` triggers across 4 domains).
- `overlays/` — 10 reusable mechanism-level SVG AR primitives (`thermal_flow`, `ray_path`, `cutaway_schematic`, `wave_or_field`).
- `tools/` — Pydantic v2 schema (`models.py`), validator (`validate.py`), Edge Bundle compiler (`build.py`), and static prototype server (`serve.py`).
- `mobile/` — Mobile-first TypeScript + Vite PWA (Capacitor-ready) with Web Worker ONNX Runtime Web (`Xenova/yolos-tiny` Stage 1 + `Xenova/clip-vit-base-patch32` Stage 2), `IoUTracker` + `1-Euro Filter` + `N=3/M=5` hysteresis, Box-Locked 2D AR overlays, Safety Gate First, and draggable 5-tier bottom sheet.
- `tests/` — Python pytest suite for ontology validation and deterministic compilation.
- `web/` — Earlier desktop/tablet UX & ontology harness.
