# Everyday science, explored together

A mobile-first TypeScript/Vite PWA for a child and an accompanying adult. Point at a familiar object: the adult learns the key idea, gets age-appropriate words and prompts to share, then chooses a practical follow-up when available. The catalog retains **19 mechanisms, 37 objects, 45 object/state experiences and five age tiers**.

The full catalog is a clearly marked **draft demonstration**. No text or illustration has been promoted to human-reviewed status. Read [the adult-first implementation](docs/adult-first-implementation.md), [shared-learning direction](docs/shared-learning.md) and [audit remediation status](docs/audit-remediation.md).

## Prepare and verify

From the repository root:

```bash
uv sync --group ml --frozen
npm --prefix mobile ci
uv run --group ml tools/prepare_mobile.py
uv run pytest -q
npm --prefix mobile test
npm --prefix mobile run build
npm --prefix mobile exec -- playwright install chromium
npm --prefix mobile run test:e2e -- --workers=1
npm --prefix mobile run dev
```

Asset preparation validates/compiles content, downloads pinned models with SHA-256 verification, stages the locked MediaPipe/ONNX runtimes, and compiles matching text embeddings. Models, generated bundles, runtime copies and generated art are ignored build outputs. A frontend build now fails if required assets are missing, stale or incompatible. Run preparation again after changing capture/object manifests or model/runtime dependencies; run `uv run tools/build.py` after lesson edits.

For production-like local checks, use `npm --prefix mobile run preview` after building. The **Prepare offline** action downloads and verifies the complete pack, reporting completion only after all files succeed. First use needs a connection; audio uses installed local French voices. Fonts, model inference, and photo analysis are local. Device storage limits and eviction still need phone testing.

Development defaults to localhost. Camera capture on a phone requires HTTPS; when using a named local tunnel, explicitly allow its hostname in `mobile/vite.config.ts`. LAN-only HTTP does not grant camera permission on a phone.

## Sources and runtime

- `mechanisms/*.yaml`: reusable scientific knowledge, prerequisite graph and safety facts.
- `i18n/fr.yaml`: French knowledge overlay, object names and search synonyms.
- `i18n/experiences.fr.yaml`: all 45 object-specific lessons, five scripts each, adult learning guidance, safety, sources, review hashes, artwork and pins.
- `overlays/scenes/`: original microwave, refrigerator and rainbow scenes. Other generated illustrations remain draft schematics.
- `tools/build.py`, `tools/experiences.py`: schema validation and deterministic compilation.
- `tools/prepare_mobile.py`, `tools/compile_embeddings.py`: pinned ML assets, runtimes and embeddings.
- `mobile/src/experiences.ts`: common admission/search rules; `offline.ts`, `network.ts`, `overlayFocus.ts`: reliability boundaries.
- `tests/`, `mobile/src/**/*.test.ts`, `mobile/e2e/`: content, logic and served-production behavior checks.
- `.github/workflows/verify.yml`: complete preparation, tests, build, browser checks and dependency audit.

EfficientDet-Lite0 supports **14 label-compatible continuous classes**; all 37 objects retain tap-to-scan. Ambiguous labels such as “oven” do not establish induction technology: the family confirms the type before opening that specific lesson. Kettle, pan and sky use tap/frozen-image support. The sky pixel heuristic remains disabled. Model compatibility is distinct from real-image recognition validation, which remains outstanding.

Age selects the sharing script and invitation; adult technical depth is selected independently. Every catalog experience has an introduction from age five; advanced material remains optional. Camera, search and topic navigation preserve the same object experience. Multi-topic taps choose a stable lesson rather than infer an unobserved mechanism state. AR is an optional 2D explanatory schematic, not contour/depth tracking or a measurement.

## Reviewed releases

```bash
VITE_CONTENT_MODE=reviewed npm --prefix mobile run build
```

This intentionally fails while no experience is fully admitted. Approval requires qualified human review, current localized content hashes, claim-linked sources, matching reviewed illustration hashes and review of any practical follow-up. The ordinary demo build preserves all drafts with visible review status.

## Current limitations

Scientific/educational approval, VoiceOver/TalkBack assessment, real-image precision/abstention, iPhone/Android memory and thermal behavior, AR crop alignment and parent-child comprehension need direct validation. A passing build is software verification, not approval of science or evidence of recognition accuracy.
