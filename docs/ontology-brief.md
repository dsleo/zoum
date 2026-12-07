# Project Brief: Everyday World Mechanism Graph (Data & Ontology Layer)

## 1. Objective & Scope
Build the **data repository, ontology schema, validation pipeline, and deterministic compiler** for a vetted knowledge graph that maps everyday real-world observations to shared physical/scientific mechanisms and multi-depth explanations.

**In scope:**
- Controlled vocabularies, Pydantic v2 data schemas, and exported JSON Schemas.
- File-per-node YAML authoring structure with strict provenance and review tracking.
- Deterministic validation (schema, DAG integrity, pedagogical sanity, audit completeness).
- Deterministic build step producing compiled JSON artifacts, a reverse observable index, and a coverage/audit report.
- Initial seed dataset: 10 core mechanisms (+ root prerequisite nodes) and 25+ everyday observables across 4 domains.
- Optional `ar_overlay` schema extension for forward compatibility with the Capture & AR pipeline.

## 2. Core Design Principles
1. **States trigger phenomena, not bare objects.** Every entry point is an `(object, observable_state)` pair (e.g., `(sky, red_sunset)` -> `rayleigh_scattering`).
2. **One invariant mechanism graph, five explanation projections.** Age/expertise depth is a rendering layer attached to each node (`age_5_7`, `age_8_10`, `age_11_13`, `high_school`, `undergrad`), never a separate graph.
3. **Shallow prerequisite DAG + explicit safety gates.** Conceptual prerequisites form a directed acyclic graph (recommended max depth: 3). Safety rules are first-class fields surfaced before explanations.
4. **Full traceability & auditability.** Every node carries explicit review status, authorship, reviewer sign-off, and verifiable source citations. AI-generated drafts live in the repo as `ai_draft`, and only human-verified `reviewed` nodes compile into `dist/canon.json`.
5. **Lightweight Python stack.** Python 3.11+, `uv`, `pydantic>=2.7`, `pyyaml>=6.0`, and stdlib (`graphlib`, `hashlib`, `json`).

## 3. Repository Layout
```text
.
├── pyproject.toml
├── docs/
├── vocabulary/
│   ├── domains.yaml
│   └── objects.yaml
├── mechanisms/
│   └── <mechanism_id>.yaml
├── overlays/
│   └── <overlay_asset>.svg
├── schema/
│   └── mechanism.schema.json
├── templates/
│   └── mechanism.yaml
├── tools/
│   ├── models.py
│   ├── validate.py
│   ├── build.py
│   └── serve.py
├── tests/
│   └── test_pipeline.py
├── web/
└── dist/
    ├── canon.json
    ├── all.json
    ├── observable_index.json
    ├── stage1_objects.json
    └── stage2_states.json
```

## 4. Validation & Audit Rules
- **Hard Errors (exit code 1):**
  - Schema & filename parity (`node.id == path.stem`, no duplicate IDs)
  - Vocabulary integrity (`domain` in `domains.yaml`, `observable.object` in `objects.yaml`)
  - Safety integrity (`caution` or `hazard` requires non-empty `safety.rules`)
  - DAG integrity (all prerequisites exist; zero cycles via `graphlib.TopologicalSorter`)
  - Audit integrity (`reviewed` requires `reviewed_by`, `reviewed_at`, >=1 source, and all prerequisites must also be `reviewed`)
- **Warnings (non-fatal):**
  - Age monotonicity (`prereq.min_age > node.min_age`)
  - DAG depth > 3
  - Missing explanation tiers
  - Missing declared `ar_overlay.asset` file
