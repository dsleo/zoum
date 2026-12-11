# Capture & AR Rendering Architecture

**Project:** Ontology-Driven Real-World Science Explainer  
**Scope:** End-to-end specification for on-device camera capture, two-stage visual recognition, spatial anchoring, mechanism-driven AR rendering, and multi-tier pedagogical UI.

## 1. System Overview & End-to-End Pipeline
The camera acts as an entry point into a fixed, human-vetted mechanism graph. Work is split into a fast, continuous on-device detection loop and a lazy, tap-triggered state-resolution and AR rendering pipeline.

```text
[Build Time]
  YAML Ontology Graph ──► Validator (DAG/Schema) ──► Edge Bundle:
                                                      ├── canon.json / all.json
                                                      ├── stage1_objects.json
                                                      ├── stage2_states.json
                                                      └── overlays/*.svg

[Runtime: On-Device]
  Camera Feed (30–60 FPS)
      │
      ▼
  Stage 1: Live Object Detector (15–30 FPS, ~10–30 ms)
      │  ──► Box Smoothing (EMA / 1-Euro) ──► Subtle Viewfinder Dots
      │
  [User Taps Object]
      │
      ├──► Single-state object ──► Direct Graph Lookup
      │
      └──► Multi-state object
               │
               ▼
           Stage 2: Cropped Visual State Matcher (MobileCLIP / Tiny VLM)
               │
               ▼
  Resolved Mechanism Node
      │
      ├──► AR Layer: Anchor (Box-2D or World-2.5D) + Mechanism Primitive
      └──► UI Layer: Safety Gate + 5-Tier Depth Slider + Shared-Mechanism Map
```

## 2. Capture Layer
- **Stage 1 (Live Viewfinder Detection):** Throttled 15–20 FPS background inference (YOLOE / YOLO-World in Phase 1; fine-tuned YOLO26-Nano in Phase 2), IoU tracking (ByteTrack/SORT), 1-Euro/EMA smoothing, hysteresis (N=3 frames to appear, M=5 frames to fade).
- **Stage 2 (Tap-Triggered State Resolution):** Runs only for multi-state objects. Option A: MobileCLIP/SigLIP cosine similarity against precomputed state embeddings (with 2-option disambiguation chip below threshold). Option B: Tiny on-device VLM with constrained enum decoding.
- **Calibrated Abstention:** Never fabricate an ontology link; display clear *Unvetted* state when confidence is below threshold or background is tapped.

## 3. AR Rendering Layer
- **Tier 1 (Box-Locked 2D):** Pins animated 2D SVG overlays to smoothed bounding box or frozen frame (`sky`, `soap_bubble`, `pot_of_water`, `glass_of_water`).
- **Tier 2 (World-Anchored 2.5D):** Raycasts into ARKit/ARCore depth mesh to anchor a 2.5D cutaway schematic (`refrigerator`, `heat_pump`, `microwave_oven`, `induction_cooktop`), degrading gracefully to Tier 1 when depth is unavailable.
- **Mechanism-Driven Visual Primitives:**
  - `thermal_flow`
  - `ray_path`
  - `cutaway_schematic`
  - `wave_or_field`

## 4. Interaction Loop & Pedagogical UI
- Uncluttered live viewfinder (subtle pulsing dots; minimal pill for center-reticle object).
- Tap-to-inspect opens:
  1. **Safety Gate First** for `caution` / `hazard`.
  2. **AR Overlay** with interactive callout pins that dynamically update with depth tier.
  3. **Bottom Explanation Drawer** with 5-tier depth slider (`5–7`, `8–10`, `11–13`, `High School`, `Undergrad`), Common Myth callout, Prerequisites, and Shared-Mechanism Map.

## 5. Prototype 1 (Web / PWA)
The `web/` directory provides a zero-install Tier 1 (Box-Locked 2D) PWA prototype consuming the compiled `dist/` Edge Bundle and `overlays/*.svg` assets, featuring curated interactive scenes, live camera mode, Stage 2 state disambiguation, calibrated abstention, real-time 5-tier slider + AR callout syncing, and a browsable mechanism DAG map.

## 6. Current Mobile AR Coverage and Registration Limits
- The mobile build generates one object-shaped SVG per active `(object, state, mechanism)` observable. Each asset uses the ontology-selected object silhouette and mechanism-specific visual primitive; the app selects it from the resolved trigger and fits its SVG viewBox to the smoothed Stage 1 bounding box.
- The illustration is explanatory artwork. Current EfficientDet + IoU tracking supplies a rectangular box, not a segmentation mask, keypoints, camera pose, or depth mesh. Therefore, the silhouette is fitted to the box and cannot be guaranteed to trace the photographed object's true contour or perspective. Do not present drawn internals or heat/light fields as measured camera data.
- True contour registration requires an instance-segmentation mask for the selected target, temporal mask tracking, and occlusion handling. Camera-pose or depth alignment additionally requires a native ARKit/ARCore layer or equivalent device capability. Until then, the box-fitted vector cutaway is a transparent schematic that must preserve enough real-object visibility for users to judge the match.
