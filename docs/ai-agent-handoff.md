# AI agent handoff for the camera science app

Updated 9 December 2026 after audit remediation. Preserve the existing dirty working tree; no commit or revert was performed.

## Product direction

Build for a child and an accompanying adult, with something to learn for each. All **37 objects, 45 object/state experiences, 19 mechanisms and five age tiers** remain in the demonstration catalog. Start refinement with microwave and refrigerator, while applying shared fixes across the whole app. The child sees an immediate explanation; optional questions and the **À deux** adult guide support joint exploration. One Atelier style applies to all ages.

## Implemented

- `i18n/experiences.fr.yaml` is the new object-experience source: five scripts, adult insights/conversation/listening guidance, safety, sources, review metadata, scene asset and semantic pins. `mechanisms/` remains the reusable physics graph.
- Every demo experience has an introduction available from age five. Mechanism minimum ages remain knowledge metadata; depth selection is explicit. Camera, search, topic switching and graph navigation use common eligibility rules.
- Search normalizes accents, includes French synonyms such as “frigo”, and opens the exact matching object/topic.
- The current EfficientDet model has 14 actual continuous class paths. All 37 objects retain tap-to-scan. Pan, kettle and sky use the frozen-image path. Broad class labels require object-type confirmation before a narrow lesson.
- Object taps use a stable lesson default, prioritizing the refrigeration cycle for refrigerators. State-ranking code exists but is not called by the live lesson handoff. Do not reconnect it without a separate product decision and validation.
- The sky pixel heuristic remains disabled. Detection dots/AR use instance IDs. AR is an optional box-locked 2D explanatory model, with the schematic caveat visible.
- Microwave and refrigerator have dedicated source artwork in `overlays/scenes/` and matching pins. Other scenes remain drafts; unregistered mechanism-level pins are suppressed.
- Safety and review status are visible. Photo decode failures, missing illustrations and bundle loading have recovery paths. Photo controls work with keyboard, overlay focus/Escape and selected states are handled, and the audited coral button contrast is corrected.
- Fonts are self-hosted. Narration uses only installed local French voices. Production offline-pack preparation verifies asset hashes and reports partial failures; it must not claim initial offline readiness before preparation.
- Asset preparation stages matching runtimes, pinned/hash-checked models and compatible embeddings. The frontend build verifies required assets, then emits a complete offline manifest. CI prepares assets and runs Python, TypeScript logic, production-browser tests and npm audit.

## Trust boundary

All scientific scripts and artwork remain AI drafts pending human review. Demo mode retains the full catalog with visible disclosure. `VITE_CONTENT_MODE=reviewed` blocks a release while no experience is admitted. Approval requires current content hashes, reviewer/date, claim-linked sources and reviewed illustration metadata/hashes. Do not mark anything reviewed on the basis of AI wording changes or passing tests.

## Run and verify

Follow the exact root-level setup in `README.md`: install locked Python/Node dependencies, run `uv run --group ml tools/prepare_mobile.py`, then Python tests, mobile tests, build and Playwright production checks. Generated JSON, SVG copies, models and runtime files are ignored outputs. Editing experiences requires the content compiler; changing capture/model manifests also requires compatible embeddings. Development server hostnames are explicitly allowed.

## Outstanding

Human scientific, child-development and artwork approval; real-image capture accuracy/abstention; complete refinement of the remaining generated art; VoiceOver/TalkBack; physical iPhone/Android latency, memory, thermal and offline storage/eviction checks; AR alignment on real objects; parent-child comprehension and adult-learning observations. See `docs/audit-remediation.md` for implemented versus externally validated work and `docs/shared-learning.md` for the shared-learning principles.
