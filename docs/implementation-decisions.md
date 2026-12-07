# Implementation Decisions & Engineering Record

This document records the concrete architectural, algorithmic, mobile UX, and testing choices made while building the **Everyday World Mechanism Graph** and its **Mobile Camera-Capture App (`mobile/`)**.

---

## ADR-001: Mobile Delivery Stack (Mobile-First PWA + Capacitor-Ready Shell vs. Native Swift/Kotlin)

**Context & Host Environment Verification:**
- The target product is a **smartphone camera-capture application** (`390×844` / portrait `100dvh`, rear-facing camera, thumb-zone interaction).
- Environment audit on this host machine found:
  - `/Applications/Xcode.app` is an empty stub directory (no `xcodebuild`, no iOS SDK, no `simctl` iOS Simulator).
  - No Android SDK, `adb`, Gradle, Flutter, or React Native CLI is installed.
  - Installed and verified: `uv 0.10.12`, Python 3.13/3.14, Node.js `v25.9.0`, `npm 11.12.1`, and `agent-browser` (Chromium CDP with iPhone 14 device emulation).

**Decision:**
- Build the mobile phone app in `mobile/` as a **strictly mobile-first TypeScript + Vite installable PWA** with **on-device ONNX Runtime Web ML (`@huggingface/transformers`)** and a ready-to-wrap **Capacitor configuration (`mobile/capacitor.config.ts`)**.
- Keep the compiled **Edge Bundle** (`dist/` → synced automatically by `tools/build.py` into `mobile/public/edge-bundle/` and `mobile/public/overlays/`) completely platform-agnostic so a future Native iOS (`Swift + CoreML + ARKit`) or Native Android (`Kotlin + LiteRT + ARCore`) shell consumes the exact same artifacts with zero ontology changes.

**Trade-offs & Future Path:**
- **Gain:** Runs directly on real iOS Safari / Android Chrome today (no App Store signing needed), supports standalone Home Screen installation (`manifest.webmanifest` + `sw.js`), runs real on-device neural networks with zero cloud uploads, and is 100% unit- and E2E-testable on this machine right now.
- **Limitation:** Tier-2 3D world-anchored ARKit/ARCore raycasting requires native Swift/Kotlin (or Capacitor native plugin) once Xcode / Android Studio are installed. Today, Tier-2 appliance mechanisms gracefully degrade to Tier-1 freeze-frame + Box-Locked 2D AR overlays (explicitly following Section 4.1 Fallback Rule in `docs/capture-ar-architecture.md`).

---

## ADR-002: Build-Time Edge Bundle Compilation & Ontology Boundary

**Decision:**
- `tools/build.py` acts as the single deterministic compiler from `mechanisms/*.yaml` + `vocabulary/*.yaml` → immutable runtime Edge Bundle:
  - `all.json` (all non-deprecated nodes with explicit `audit.status`)
  - `canon.json` (strictly `status == "reviewed"` nodes; starts at 0 until human review)
  - `observable_index.json` (flat sorted `(object, state) -> mechanism_id` index)
  - `stage1_objects.json` (unique ontology objects with `synonyms`, `detector_aliases` mapping COCO detector outputs to canonical ontology IDs, `requires_stage2`, and `direct_mechanism_id`)
  - `stage2_states.json` (multi-state objects paired with compiled `clip_prompt` strings for Stage 2 zero-shot visual state matching)
  - `overlays/*.svg` (reusable mechanism-level primitives)
- Whenever `mobile/` exists, `tools/build.py` automatically syncs the compiled Edge Bundle and SVG overlays into `mobile/public/` (gitignored as generated artifacts).

---

## ADR-003: On-Device Two-Stage Vision Pipeline (`mobile/src/vision/`)

**Decision:**
- All neural network inference runs inside a **dedicated ES Module Web Worker (`mlWorker.ts`)** so the 60 FPS mobile camera preview never stalls.
- **Backend selection:** Auto-detects WebGPU (`navigator.gpu.requestAdapter()`) with automatic fallback to quantized `q8` ONNX Runtime WASM.
- **Stage 1 (Live Object Detection):** `Xenova/yolos-tiny` (`dtype: "q8"`), fed downscaled frames (`maxDim = 416px`) throttled to `>= 65 ms` (~15 FPS max) with strict single-in-flight backpressure.
  - Raw detector labels are mapped deterministically to canonical ontology IDs via `mapDetectorLabelToOntology()` (`detector_aliases` → canonical ID/display name → `synonyms`). Unknown labels are ignored rather than fabricated.
- **Stage 2 (Tap-Triggered Visual State Matching):** `Xenova/clip-vit-base-patch32` (`dtype: "q8"`), **lazy-loaded only on tap** and **bypassed completely** for single-state objects (`refrigerator`, `induction_cooktop`, etc.) for instant `<50 ms` response.
  - Crops the tapped object bounding box with `+10%` context padding (`padNormalizedBox(box, 0.1)`), resized to `224px`.
  - Evaluates candidate visual state prompts via `evaluateStage2Scores()`:
    - Auto-resolves if `topScore >= 0.55` AND `margin >= 0.14`.
    - Shows the mobile Stage 2 Disambiguation Sheet if `topScore >= 0.12` without clear margin.
    - Triggers Calibrated Abstention (`Unvetted`) below `0.12`.
- **Thermal Throttling Mitigation:** Opening the explanation bottom sheet immediately pauses the Stage 1 loop (`pausedForSheet = true`) and pauses the camera video element, resuming cleanly when the user taps **Resume Camera**.

---

## ADR-004: Temporal Smoothing & Track Persistence (`oneEuroFilter.ts`, `tracker.ts`)

**Decision:**
- Implemented an **IoU multi-object tracker (`IoUTracker`)** + **1-Euro adaptive low-pass filter (`BoxOneEuroFilter`)** + **N/M hysteresis** matching Architecture Spec Section 3.2:
  - `iouThreshold = 0.25` (same-class greedy highest-IoU matching)
  - `confirmFrames (N) = 3` consecutive frames before rendering a pulsing dot
  - `maxMissedFrames (M) = 5` missed frames tolerated before removing a confirmed dot
  - `minCutoff = 1.2 Hz`, `dCutoff = 1.0 Hz`, **`beta = 4.5`**
- **Key bug caught during unit testing:** Initial `beta = 0.08` (a typical pixel-space default) caused lag during fast pans because our boxes are normalized to `[0..1]` where pan velocities are ~`1.4 / s` instead of `~1400 px / s`. Rescaling `beta = 4.5` for normalized coordinates eliminated pan lag (`> 0.75` tracking on a `0.1 -> 0.8` sweep) while keeping stationary jitter reduction under 50% of input spread.

---

## ADR-005: Mobile-First Ergonomics & Visual QA Findings

**Design Choices:**
- Full-bleed `100dvh` portrait camera viewfinder (`viewport-fit=cover`, safe-area padding) with zero neon bounding boxes or confidence clutter.
- Pulsing anchor dots use `48×48px` hit targets (exceeding Apple HIG 44pt minimum) with solid rings for single-state objects and dashed rings for multi-state objects.
- Draggable/snap-height bottom sheet (`52dvh` peek ↔ `86dvh` expanded) pins **Safety Gate First** at top, keeps the **5-tier depth slider** synced in real time with both explanation prose and Box-Locked 2D AR callout pins in the upper `39dvh` frame, and surfaces **Common Myths**, **Also Explains**, and **Prerequisite DAG** navigation.
- Three capture entry modes: **Start Rear Camera** (`facingMode: { ideal: "environment" }`), **Snap / Pick Photo** (`<input type="file" accept="image/*" capture="environment">` running live ONNX Stage 1/2), and **Preview with Live Tracker Feed** (an animated handheld-jitter portrait canvas feeding the exact same `IoUTracker` + `1-Euro Filter` + `N=3/M=5` pipeline for offline testing and headless E2E QA).

**Defects Caught & Fixed During Real iPhone 14 Browser E2E Verification (`agent-browser`):**
1. **`[hidden]` CSS specificity override:** Explicit `display: flex` rules on `.map-sheet`, `.inspector-sheet`, and `.ar-layer` overrode the HTML `hidden` attribute on initial load. Fixed globally with `[hidden] { display: none !important; }`.
2. **Dark AR callout equation contrast:** In Undergrad tier (`UG`), `.math-inline` inside dark `.ar-pin-label` pills inherited the light bottom-sheet background, creating white-on-cream unreadable formulas. Fixed with `.ar-pin-label .math-inline { background: rgba(255, 255, 255, 0.14); color: #ffd98a; }`.
3. **Top HUD status pill clipping & peek fold:** Added proper inner `.status-text` ellipsis, tightened HUD copy, adjusted peek height (`52dvh`) vs AR layer (`39dvh`) so explanation copy peeks above the fold, and prevented `Age 7+ · AR` wrapping in the Mechanism Map sheet.

---

## ADR-006: Real-Phone iOS Safari Field Test Fix (TF.js MobileNetV2 SSD + Cover Projection)

**Real-Device Field Report:**
Testing `v0.2.0` (`@huggingface/transformers` + `Xenova/yolos-tiny` + 21.6 MB ORT WASM) on a real smartphone via `trycloudflare.com` revealed two critical mobile bugs:
1. **Repeated Safari tab reloads (iOS Jetsam OOM):** `startLiveCamera()` started `warmupStage1()` and `scheduleFrameLoop()` concurrently without an in-flight singleton promise guard, causing two copies of `yolos-tiny` + ORT WASM to load simultaneously and exceed iOS Safari's ~300–500 MB WebContent memory ceiling.
2. **Missed fridge/microwave detections & off-screen drift:** `yolos-tiny` ViT inference was too slow/heavy on mobile WASM, `confirmFrames = 3` at high latency stalled dot confirmation, and raw 16:9 camera bounding boxes were not projected through CSS `object-fit: cover` onto tall portrait phone screens.

**Fixes Implemented (`v0.3.0`):**
1. **Swapped Stage 1 to `@tensorflow/tfjs` + `@tensorflow-models/coco-ssd` (`base: "lite_mobilenet_v2"`):** ~3.5 MB weights, ~25–40 MB RAM footprint, ~15–35 ms inference on mobile WebGL GPUs (eliminating the 21.6 MB ORT WASM download and iOS Safari Jetsam crashes).
2. **Strict singleton loader + readiness gate:** `VisionEngine.ensureModel()` deduplicates concurrent loads via `loadingPromise`, and `scheduleFrameLoop()` strictly requires `vision.stage1Ready === true` before invoking `detectFrame()`.
3. **`object-fit: cover` coordinate projection (`mapVideoBoxToViewport`):** Added and unit-tested exact cover-crop coordinate projection in `mobile/src/vision/pipeline.ts` so pulsing dots land dead-center on appliances in portrait viewports.
4. **Live HUD diagnostics & responsive tracking:** Reduced `confirmFrames` from 3 to 2, tuned confidence threshold to `0.25`, bumped SW cache to `v2`, and surfaced live latency + raw class telemetry in the top HUD (`AI · 24ms · 1 locked` or `AI · 24ms · saw oven 48%`).

---

## ADR-007: v2 Upgrades — MediaPipe EfficientDet-Lite2, Age-First Filtering & Live Box-Locked AR

**Drivers from v1 Real-Phone Testing:**
1. Initial JS bundle was 1.9 MB (307 KB gzipped) and TF.js re-fetched model shards from Google Cloud Storage on every cold load.
2. `lite_mobilenet_v2` at `minScore = 0.25` and `N = 2` produced false positives on kitchen doors/surfaces, amplified by loose COCO aliases.
3. Showing all household mechanisms to young children overloaded the viewfinder.
4. AR schematics rendered in a detached upper banner rather than locked over the detected object's bounding box.

**Decisions Implemented in `v2` (`mobile/` v2.0.0):**
1. **MediaPipe Tasks Vision (`@mediapipe/tasks-vision`) + `EfficientDet-Lite2` (INT8, ~33.9% COCO mAP):**
   - Dynamically imported (`await import("@mediapipe/tasks-vision")`), cutting initial JS bundle from **307 KB gzip → 14.0 KB gzip** (22× faster initial UI paint) and silently preloading in the background 350 ms after paint.
   - Self-hosted WASM (`mobile/public/mediapipe/`) and INT8 model (`mobile/public/models/efficientdet_lite2.tflite`) cached with a **Cache-First Service Worker (`sw.js` v3)** for instant repeat loads.
   - Automatic `GPU` → `CPU` delegate fallback for maximum mobile Safari/Chrome resilience.
2. **False-Positive Suppression:**
   - Tightened `COCO_DETECTOR_ALIASES` in `tools/build.py` (dropped `fork`, `knife`, `cell phone`).
   - Added calibrated per-class thresholds & geometry priors (`passesDetectionGuard()`: e.g., `refrigerator >= 0.45`, `minArea >= 0.035`, `aspect <= 2.1`; `microwave_oven >= 0.42`; `pot_of_water >= 0.50`).
   - Restored `confirmFrames = 3` (`N=3` / `M=5` hysteresis) and added a one-tap `"Wrong object?"` dismissal button in the bottom sheet.
3. **Age-First Mode (`min_age` compiled into Edge Bundle):**
   - Exported `min_age` on `stage1_objects.json` and `stage2_states.json`.
   - Added an Age-First picker (`5–7`, `8–10`, `11–13`, `HS`, `UG`, persisted in `localStorage`) on both launch screen and top HUD.
   - Filters live Stage 1 dots, Stage 2 choices, and Mechanism Map by `min_age <= maxAge` and automatically sets the default explanation & AR callout tier.
4. **True Box-Locked Live-Follow 2D AR Overlay:**
   - Pins optical corner brackets directly to `track.box` and locks the SVG cutaway schematic (`computeBoxLockedOverlayRect()`) over the detected object above the bottom sheet.
   - Supports **Live AR** (keeps 1-Euro tracker smoothly following the locked object at ~8 FPS) vs **Frozen** toggle, plus an **X-Ray opacity slider (25%–100%)** to blend the cutaway over the real appliance.

---

## ADR-008: v2.1 Field Fix — MediaPipe CPU XNNPACK SIMD (`EfficientDet-Lite0` INT8) & Cover-Crop Input

**Real-Phone Bug Diagnosed via Head-to-Head Kitchen Photo Benchmark:**
Testing `v2` (`efficientdet_lite2` INT8 + `delegate: "GPU"`) on a real kitchen photograph revealed why detections failed on phones:
- `lite2_int8 + GPU`: **6,705 ms** cold frame, **0 detections** (TFLite WebGL GPU delegate cannot accelerate INT8 quantized graphs cleanly and fails on WebKit video textures).
- `lite0_fp16 + GPU`: **5,973 ms** cold shader-compile stall, 51 ms warm.
- `lite2_int8 + CPU`: 428 ms cold, 304 ms warm.
- **`lite0_int8 + CPU` (XNNPACK SIMD, 4.4 MB): 117 ms cold, 99 ms warm**, detecting `microwave (75%)`, `bowl (59%)`, and `oven (43%)` cleanly with zero WebGL texture bugs!

**Additional Fixes in `v2.1`:**
1. **Switched to `efficientdet_lite0_int8.tflite` (4.4 MB) on `delegate: "CPU"` (XNNPACK SIMD)** with Cache-First SW `v4`.
2. **Exact Visible Cover-Crop Frame Extraction (`computeCoverSourceCrop`):** Live camera frames are cropped to the exact visible `object-fit: cover` viewport and downscaled to `384px` before `detectForVideo()`, removing landscape-hint distortion on portrait phones and giving 1:1 viewport coordinates.
3. **Uploaded Photo `object-fit: contain` + `rawNorm` Guard Evaluation:** Evaluated `passesDetectionGuard()` in raw image coordinates before viewport letterboxing so wide photos never fail `minArea` checks.
4. **No silent error swallowing:** Surfaced any runtime inference error directly in the top HUD pill and verified end-to-end on real kitchen photography (`AI 215ms · 3 locked` → pulsing dots dead-center on microwave `72%`, bowl `52%`, oven `43%` → Stage 2 + Box-Locked Microwave AR cutaway).

---

## ADR-009: v3 — 15 Live Auto-Detected Objects + Precompiled MobileCLIP-S0 Tap-Anywhere & Real Stage 2

**Goals:**
1. Expand live Stage 1 pulsing dots beyond the original ~7 COCO classes without adding heavy runtime models.
2. Unlock **all 37 ontology objects + real Stage 2 visual state matching** via Tap-Anywhere using precompiled binary embeddings and a vision-only encoder on the phone (zero text encoder on device).

**Decisions Implemented in `v3` (`mobile/` v3.0.0):**
1. **Live Auto-Detection Expanded from 7 → 15 Everyday Objects:**
   - Added 3 high-frequency everyday mechanisms with animated SVG overlays (`joule_heating_radiation` → `toaster`, `hair_dryer`; `lcd_polarization` → `tv_screen`, `laptop_screen`; `aerodynamic_lift` → `kite`, `airplane`) plus `sink` on `atmospheric_pressure`, lifting live COCO Stage 1 from 7 → 14 objects with zero retraining.
   - Added a **~1 ms live Sky/Sunset pixel-band detector (`skyDetector.ts`)** running directly on the 384px frame canvas, giving live pulsing dots on `blue_sky` / `red_sunset` (`rayleigh_scattering`) outdoors.
2. **Build-Time Precompiled Embeddings (`tools/compile_embeddings.py`):**
   - Uses lightweight Python `onnxruntime` + `tokenizers` (no PyTorch) with `Xenova/mobileclip_s0` **FP16 text encoder** to precompute L2-normalized 512-dim Float32 embeddings into:
     - `dist/stage1_embeddings.bin` (86 KB: 37 ontology objects + 6 calibrated negative background prompts `__bg_wall__`, `__bg_floor__`, `__bg_table__`, `__bg_person__`, `__bg_furniture__`, `__bg_clutter__`).
     - `dist/stage2_embeddings.bin` (22 KB: all 11 visual states across the 5 multi-state objects).
   - **Key empirical finding:** Benchmarking `vision_model_int8.onnx` vs `vision_model_fp16.onnx` on real kitchen crops proved INT8 quantization on MobileOne RepConv destroys zero-shot cosine alignment (misfiring `microwave_crop` as `radiator 0.156`), whereas **FP16 (`22.9 MB`)** scored 4/4 bullseyes (`microwave_oven 0.285` vs `0.196`, `pot_of_water 0.257`, `blank_cabinet -> __bg_wall__ 0.262`, `blue_sky -> sky 0.231`).
3. **On-Tap Vision-Only `MobileClipCropMatcher` (`cropMatcher.ts`):**
   - Dynamically imports `onnxruntime-web/wasm` (`25.5 KB` gzip JS + single-threaded `numThreads = 1` SIMD WASM cached Cache-First in SW `v5`), keeping initial mobile paint at **17.1 KB gzip**.
   - Tapping **anywhere** on the viewfinder (or pressing the center shutter button when no dot is locked) crops around the tap point, runs MobileCLIP-S0 in **~340–600 ms once on tap**, checks calibrated negative backgrounds + Explorer Age filter, and either opens the Box-Locked AR overlay directly, opens a Top-3 confirmation sheet, or abstains honestly (`Unvetted`).
   - Verified end-to-end in iPhone 14 browser WASM: blank kitchen wall → `Tap-Scan 604ms · unvetted` (`__bg_wall__`), stove/pot tap → `Tap-Scan 342ms · Induction Cooktop` → `Electromagnetic Induction & Eddy Currents` AR overlay + Safety Gate (`27/27` Vitest tests, `9/9` pytest).

---

## ADR-010: v4 — Interactive Numbered AR Pins, Voice Read-Aloud Guided Tour & Wonder Hunt

**UX Problem Solved:**
In `v1–v3`, AR callouts were static (`pointer-events: none`) and all 3–4 text bubbles rendered simultaneously over the schematic, crowding small `390px` phone screens and providing no audio path for 5–7-year-old non-fluent readers.

**Decisions Implemented in `v4` (`mobile/` v4.0.0):**
1. **Interactive Numbered Pins (`1`, `2`, `3`, `4`) + Docked Active Pin Caption (`#ar-focus-caption`):**
   - Defaults to **Pins: Focus** mode (cycleable `Pins: Focus` → `Pins: All` → `Pins: Off`).
   - E2E interactive testing on iPhone 14 caught that an inline horizontal callout bubble beside Pin `1` spanned across and blocked clicks on Pin `3` on narrow box-locked schematics. Moving the active pin label into a docked `<  1  Label  >` caption pill cleanly above the bottom sheet guarantees **zero pin overlap** on any diagram size, full tappability for every numbered pin, and clean prev/next stepping.
2. **Offline Voice Read-Aloud + Guided Pin Tour (`mobile/src/speech.ts`):**
   - Uses built-in Web Speech Synthesis (`0 KB` download, works offline) with `cleanTextForSpeech()` stripping inline `$...$` LaTeX into natural spoken English and slowing slightly (`rate = 0.90`) for `age_5_7`.
   - **Listen** reads the current tier explanation aloud; **Tour Pins** walks sequentially through intro + `Pin 1 → Pin N`, pulsing each numbered pin on the AR schematic as it speaks; tapping any individual pin immediately speaks just that part.
3. **"Find Another One!" Wonder Hunt Card:**
   - Surfaces age-tailored scavenger hunt prompts from the mechanism's other everyday observables (`buildWonderHuntPrompt()`) with a 1-tap **Hunt with Camera** button back to the live viewfinder.
4. **Verification:** `9/9` Python pytest, `29/29` Vitest unit tests (`speech.test.ts` added), strict `tsc --noEmit` + Vite build (`19.36 KB` gzip initial JS), and iPhone 14 interactive E2E + visual screenshot QA (0 console errors).

---

## ADR-011: v5 — Full French Localization Overlay (`i18n/fr.yaml` → `fr.json`) with Zero ML Regression

**Goal:**
Deliver the entire mobile camera explainer in natural, idiomatic, scientifically accurate French (UI chrome, all 19 mechanisms across all 5 explanation tiers, safety rules, common myths, 37 object names, 43 observable state titles & cues, all AR pin callouts, SVG schematic captions, `fr-FR` Web Speech Synthesis read-aloud, Wonder Hunt prompts, and PWA manifest) with zero English leakage on screen and zero degradation to on-device ML accuracy.

**Key Architectural Decisions:**
1. **English Canonical Ontology & ML Prompts Preserved:**
   - MediaPipe `EfficientDet-Lite0` outputs English COCO labels, and `MobileCLIP-S0` (`Xenova/mobileclip_s0`) was trained on English image-text pairs. Rather than translating `mechanisms/*.yaml` or recomputing `stage1_embeddings.bin` / `stage2_embeddings.bin` in French (which would weaken CLIP cosine margins), canonical YAML files and binary embeddings remain in English.
   - All French copy lives in a single authoritative overlay [`i18n/fr.yaml`](file:///Users/leodreyfusschmidt/Desktop/Repos/laser/i18n/fr.yaml).
2. **Build-Time 100% Coverage Gate (`tools/build.py`):**
   - `tools/build.py` parses `i18n/fr.yaml` and fails the build if any active domain, object, state, mechanism title, safety rule count, common myth count, explanation tier, observable visual cue, or AR callout tier is missing.
   - Compiles validated `dist/fr.json` and syncs it into `mobile/public/edge-bundle/fr.json` (precached by Service Worker `v8`).
3. **Runtime Overlay + `fr-FR` Speech Narration:**
   - `mobile/src/main.ts` loads `fr.json` alongside the edge bundle and overlays all display strings while keeping internal IDs (`refrigerator`, `vapor_compression_cycle`) and `detector_aliases` / `clip_prompt` intact for MediaPipe + MobileCLIP matching.
   - Translated all 6 SVG schematics that contained English `<text>` captions (`joule_heating.svg`, `microwave_cavity.svg`, `thermal_conduction.svg`, `thin_film_waves.svg`, `vapor_compression.svg`, `wing_lift.svg`).
   - Updated `mobile/src/speech.ts` (`utter.lang = "fr-FR"`, French LaTeX-to-speech sanitizer, `"Étape X."` guided tour announcements, and French Wonder Hunt prompts).
4. **Verification:** `10/10` Python pytest (including `test_french_locale_has_complete_coverage`), `29/29` Vitest tests, strict `tsc --noEmit` + Vite build (`20.25 KB` gzip initial JS), and 5-screen iPhone 14 visual E2E inspection verifying zero English leakage and 0 console errors.

---

## ADR-012: v6 — Progressive Socratic Cards, Strict Object-Locked On-Demand AR & Embedded Card Schematics

**UX Problems Solved (from real iPhone testing of `v5`):**
1. **Floating AR Ghost on Camera Pan:** When moving the phone away from the detected object, the AR overlay stayed stuck at its last screen coordinates over blank walls.
2. **Mobile Information Overload:** Opening an object dumped 8 simultaneous UI blocks (AR controls bar, schematic, caption, large safety box, 3 meta pills, depth slider, explanation, myth, wonder hunt, DAG, sources) onto a 390 px screen.

**Decisions Implemented in `v6`:**
1. **Strict Object-Locked & On-Demand AR (`computeStrictObjectOverlayRect` + `isLiveARTargetVisible`):**
   - Tapping a detected object keeps the camera viewfinder clean — only delicate optical corner brackets hug the detected bounding box.
   - The live X-Ray AR overlay only activates when the user explicitly taps the **`Voir en rayon X`** CTA (inside **`Comment ça marche ?`**) and hugs strictly inside the object's live bounding box.
   - If the user pans away from the object beyond a `700 ms` hysteresis grace window (`isLiveARTargetVisible`), the live AR overlay and brackets hide cleanly from the viewfinder while the embedded interactive schematic (`#card-diagram-box`) remains right inside the bottom card (`Objet hors champ · schéma interactif ici`) so users can lower their phone and still explore pins `1–4` + **`Visite guidée`**.
2. **Single-Focus Progressive Socratic Cards (`i18n/fr.yaml` `card` schema):**
   - Every mechanism in [`i18n/fr.yaml`](file:///Users/leodreyfusschmidt/Desktop/Repos/laser/i18n/fr.yaml) now carries a validated `card` (`kind: "question" | "fact"`, short `hook`, crisp `answer`, and `curiosity`), enforced at build time by [`tools/build.py`](file:///Users/leodreyfusschmidt/Desktop/Repos/laser/tools/build.py).
   - Opening a card shows **one single spark**: a compact 1-line Safety Gate strip (expandable on tap so safety stays #1 above the fold without pushing content off-screen), a Socratic **`Question`** (with **`Voir la réponse`**) or a short **`Fait étonnant`**, a compact **`Écouter`** button, and 3 progressive pull chips (**`Comment ça marche ?`**, **`Le saviez-vous ?`**, **`Aller plus loin`**) that open one focused panel at a time.
   - Multi-state objects (e.g. `microwave_oven`, `glass_of_water`, `pot_of_water`, `sky`, `plastic_bottle`) display crisp 1-tap topic tabs (`1/2`, `2/2`) at the top of the card so each phenomenon has its own focused card.
3. **Verification:** `10/10` Python pytest, `30/30` Vitest tests (added `isLiveARTargetVisible` and `computeStrictObjectOverlayRect` unit tests), strict `tsc --noEmit` + Vite build (`21.57 KB` gzip initial JS), Service Worker bumped to `v9`, and iPhone 14 visual E2E QA across Socratic question → reveal → embedded interactive diagram → on-demand strict AR X-Ray → `Fait étonnant` + multi-card tabs (0 console errors).

---

## ADR-013: v6.2 — Minimalist Icon-First Mobile Card, Reliable AR Presence & iOS Safari TTS Fix

**Real-Device Issues Diagnosed & Fixed:**
1. **Disappearing AR Overlay & Tap-Anywhere Expiry:**
   - In `v6.1`, `syncLiveLockedOverlay()` expired `targetInFrame` after `700 ms` AND ran even on Tap-Anywhere (non-COCO) objects that Stage 1 cannot re-detect, hiding both the AR overlay and the AR button on real phones.
   - **Fix:** Added `canLiveTrackObject()` so Tap-Anywhere / static photo objects stay anchored cleanly without expiring, raised live-camera grace hysteresis to `2000 ms` (absorbing real mobile detector dips while still fading AR off blank walls when panning away), and kept the **`AR`** footer tab always visible whenever a schematic exists (opening the embedded card diagram if the object is out of frame).
2. **Dropped Taps on Moving Anchor Dots:**
   - `renderTracks()` previously cleared `el.anchorLayer.innerHTML = ""` every `85 ms`, dropping `pointerdown → click` taps on iPhone Safari. Reconciling `.anchor-dot` DOM nodes in-place by `data-object` eliminates dropped taps.
3. **iOS Safari Web Speech Synthesis Silent Drop (`mobile/src/speech.ts`):**
   - Calling `speechSynthesis.cancel()` synchronously right before `speak()` when idle causes WebKit/iOS Safari to silently drop utterances, and missing explicit French voice binding / utterance retention caused flaky playback.
   - **Fix:** Only call `cancel()` when `speaking || pending` (with a `40 ms` queue-flush yield), bind an explicit `fr-FR` voice via `getVoices()` / `voiceschanged`, retain `activeUtterance` against GC, and call `resume()` if paused.
4. **Minimalist Icon-First UI (`mobile/index.html`, `styles.css`, `main.ts`):**
   - Replaced text chrome (`Agrandir`/`Réduire`, `Fermer`, `Mauvais objet ?`, `Écouter`, `Visite guidée`, `Masquer AR`) with crisp circular SVG icon buttons; removed `Prudence`/safety banners and age/meta pills from the card; replaced the floating AR slider bar with a single corner `×` icon; and pinned a minimalist 4-tab iOS-style footer bar (`AR` · `Comment` · `Mythe` · `Plus`).

---

## Verification Summary

| Suite | Command | Result |
|---|---|---|
| Ontology & Schema Validation | `uv run tools/validate.py` | PASS — 19 nodes, 0 errors, 0 warnings |
| Deterministic Compiler + i18n + Mobile Bundle Sync | `uv run tools/build.py` | PASS — `all.json` (19), `fr.json` (100% coverage), 37 objects, 43 observables, 5 multi-state objects |
| Python Pipeline & i18n Coverage Tests | `uv run pytest -v` | PASS — 10/10 tests |
| Mobile Vision/Tracker/Speech Unit Tests | `npm --prefix mobile test` | PASS — 29/29 Vitest tests (`oneEuroFilter`, `tracker`, `pipeline`, `cropMatcher`, `speech`) |
| Strict TypeScript + Vite Production Build | `npm --prefix mobile run build` | PASS — `tsc --noEmit` + Vite production bundle + ONNX WASM + French edge bundle |
| iPhone 14 Emulated Mobile E2E + Visual Inspection | `agent-browser set device "iPhone 14"` | PASS — verified French launch screen, French live tracker dots, French Box-Locked AR cutaway + SVG labels + docked Pin 1 caption, Safety Gate First, 5-tier French explanations + `Idée reçue`, French `Carte des mécanismes`, and 0 console errors |
