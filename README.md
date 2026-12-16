<div align="center">

<img src="mobile/public/icon.svg" alt="Zoum logo" width="84" height="84" />

# Zoum

### Point your phone at everyday objects and see the hidden physics inside.

**On-device computer vision · Real-time X-Ray overlays · 19-node Physics Knowledge Graph · 100% private & offline-ready PWA**

[![Try Zoum Live](https://img.shields.io/badge/Try_Live_App-dsleo.github.io%2Fzoum-1d5ec4?style=for-the-badge&logo=googlechrome&logoColor=white)](https://dsleo.github.io/zoum/)
[![Deploy Pages](https://img.shields.io/github/actions/workflow/status/dsleo/zoum/deploy-pages.yml?style=for-the-badge&label=Pages&logo=github)](https://github.com/dsleo/zoum/actions/workflows/deploy-pages.yml)
[![Verify CI](https://img.shields.io/github/actions/workflow/status/dsleo/zoum/verify.yml?style=for-the-badge&label=Verify_CI&logo=githubactions)](https://github.com/dsleo/zoum/actions/workflows/verify.yml)

![On-Device WASM](https://img.shields.io/badge/Inference-100%25_On--Device_WASM-0d9488?style=flat-square&logo=webassembly&logoColor=white)
![Custom YOLO26n](https://img.shields.io/badge/Detector-YOLO26n_39--Class_(4.95_MB)-d97706?style=flat-square)
![MobileCLIP-S0](https://img.shields.io/badge/Tiebreaker-MobileCLIP--S0_FP16-6366f1?style=flat-square)
![Offline PWA](https://img.shields.io/badge/PWA-Offline--First_(61_MB_Pack)-059669?style=flat-square)
![Languages](https://img.shields.io/badge/App_Language-French_(705_Neural_Audio_Clips)-e11d48?style=flat-square)

<br />

<a href="https://dsleo.github.io/zoum/">
  <img src="mobile/public/demo/zoum-hero.webp" alt="Zoum — Explore the hidden physics of everyday objects" width="520" />
</a>

<br />

[What is Zoum?](#-what-is-zoum) · [Inside the App](#-what-youll-find-inside) · [How It Works](#-how-it-works) · [Benchmarks](#-accuracy-size--browser-benchmarks) · [Physics Knowledge Graph](#-the-physics-knowledge-graph) · [Quick Start](#-quick-start--development)

</div>

---

## ✨ What is Zoum?

**Zoum** turns any smartphone browser into **superhero X-Ray vision for everyday science**. Point your camera at a refrigerator, a microwave, a soap bubble, a kettle, a smartphone, or a bicycle — Zoum recognizes the object locally on your device, overlays a live animated **X-Ray cross-section** showing the invisible heat flows, electromagnetic waves, pressure gradients, or light rays inside, and explains *why* it works in language tailored to the explorer's age.

Built as a lightweight, zero-backend **Progressive Web App (PWA)** in French for children (`5–13`) and curious parents/adults exploring together:

| Capability | What It Does |
|---|---|
| 🩻 **Instant X-Ray Vision** | Live bounding-box tracking across **39 everyday physical objects** (`+ sky` via Tap-Anywhere) launches directly into a full-screen 60 FPS interactive X-Ray overlay that moves with the object and dissolves cleanly when you look away. |
| 👧 **5 Age Tiers & 2 Modes** | Switch seamlessly between **Enfant** (autonomous kids mode with stories, micro-toys, and audio) and **Duo** (parent-child exploration with guided activities) across **5–7**, **8–10**, **11–13**, **14–18 (Lycée)**, and **Adulte** depth levels. |
| 🎙️ **Neural French Voiceover** | **705 pre-rendered neural French audio clips** bundled directly into the offline pack so young readers can listen to every explanation without robotic browser TTS or an internet connection. |
| 🔒 **100% On-Device & Private** | Camera frames never leave the phone. Both the custom **YOLO26n** detector and **MobileCLIP-S0** visual matcher run locally in single-threaded WebAssembly (`onnxruntime-web`), with zero tracking, zero accounts, and full airplane-mode support. |

> **Try it right now** at **[dsleo.github.io/zoum](https://dsleo.github.io/zoum/)** — no camera required! Two interactive real-photo **Demo Scenes** (*Cuisine* and *Parc & Jardin*) are built straight into the homepage.

---

## 🔍 What You'll Find Inside

<div align="center">
<table>
  <tr>
    <td align="center" width="50%">
      <img src="mobile/public/demo/kitchen-scene.webp" alt="Zoum Kitchen Demo Scene" width="260" /><br />
      <sub><b>Cuisine Démo</b> — Refrigerator, microwave, boiling pot, glass of water, metal spoon & sky</sub>
    </td>
    <td align="center" width="50%">
      <img src="mobile/public/demo/garden-scene.webp" alt="Zoum Park and Garden Demo Scene" width="260" /><br />
      <sub><b>Parc &amp; Jardin Démo</b> — Soap bubble, kite, airplane, party balloon, pond surface & sky</sub>
    </td>
  </tr>
</table>
</div>

- **40 Everyday Objects · 48 Guided Experiences**: Spanning kitchen appliances, optics, weather & fluids, electronics, and transport — including newly added objects like *smartphone*, *remote control*, *sports ball*, *boat*, *car*, and *bicycle*.
- **3-Beat Discovery Flow** (*Mystère* → *Coulisses* → *Teste !*):
  1. **Rayons X**: Tap any glowing pin in the viewfinder to peel open the object live on camera, tap numbered hotspots, or hit the **turbo boost** button to speed up heat pumps, waves, or airflow.
  2. **La Fiche**: Read or listen to an age-calibrated explanation with animated callout schematics, **interactive physics micro-toys** (spin a fridge compressor, tune microwave waves, bend light rays), **Variables clés** (what changes the effect), and **Approfondir** (`KaTeX` equations + Wikipedia links for high school & adults).
  3. **Suite de l'exploration**: After finishing a question, Zoum suggests other physics mysteries hidden inside the same object.
- **Mes découvertes (Interactive Visual Map)**: Four swipeable domain constellation maps showing how everyday objects connect through shared physical laws. Discovering objects with the real camera unlocks them on your map.
- **Carnet de trouvailles (On-Device Field Journal)**: Save any real-world discovery with a local photo snapshot and timestamp stored strictly in `localStorage` on your device.

---

## ⚙️ How It Works

Zoum splits perception into two coordinated loops so the viewfinder feels fluid on mobile CPUs (including iOS Safari with `numThreads = 1`): a **~8–17 Hz WebAssembly neural pipeline** for object detection and disambiguation, and a **60 FPS optical-flow + gyroscope Canvas loop** for rock-steady X-Ray rendering.

```mermaid
flowchart LR
    CAM["📱 Live Camera Frame<br/>(Native 4:3 / Cover Crop)"]

    subgraph WASM["On-Device ONNX Runtime Web (Single-Threaded WASM)"]
        YOLO["🎯 Custom YOLO26n v3 FP16<br/>39 Classes · 384×384 · 4.95 MB<br/>56.3 ms median"]
        CLIP["🔎 MobileCLIP-S0 Vision FP16<br/>40 Objects + Background · 22.9 MB<br/>1-Shot Tiebreaker & Tap-Anywhere"]
    end

    subgraph TRACK["Temporal & Spatial Stabilization"]
        IOU["🧲 Class-Agnostic Tracker<br/>IoU + Min-Overlap + 1-Euro Filter<br/>Sticky Conflict + 4.5s Zone Memory"]
        FLOW["⚡ 60 FPS Hybrid Patch Tracker<br/>Grayscale Optical Flow + Gyroscope<br/>Smart Look-Away Dissolve"]
    end

    subgraph EXP["Knowledge & Experience Layer"]
        KG["🧠 Physics Knowledge Graph<br/>19 Mechanisms · 48 Experiences<br/>5 Age Tiers · KaTeX · 705 Audio Clips"]
        XRAY["🩻 Full-Screen X-Ray Canvas<br/>Procedural Physics VFX & Hotspots"]
    end

    CAM --> YOLO
    CAM --> FLOW
    YOLO -- "Top-3 classes/box" --> IOU
    IOU -- "Hesitating track (1-shot)" --> CLIP
    CAM -- "Tap-Anywhere / Sky" --> CLIP
    CLIP -- "Lock winner or keep calm '?'" --> IOU
    IOU -- "Stable pin / locked box" --> FLOW
    FLOW --> XRAY
    IOU --> KG
    KG --> XRAY
```

Click any section below to expand the engineering details:

<details>
<summary><strong>1. Custom-Trained 39-Class YOLO26n Detector (<code>4.95 MB</code> FP16 ONNX)</strong></summary>

<br />

Off-the-shelf COCO detectors (`EfficientDet-Lite0`, standard YOLO) only cover **15 of Zoum's objects** and score **`0.0%` recall** on everyday science staples like *soap bubbles*, *glass prisms*, *bar magnets*, *tea kettles*, *induction cooktops*, *radiators*, *suction cups*, *compact discs*, or *wireless chargers*. Zero-shot open-vocabulary models (`YOLOE-26n-seg`) were tested first and hit only **`45.5%`** recall at **`101 ms`** (`384×384`) with noisy extra boxes.

To give all **39 physical objects** first-class live detection without exceeding a `5 MB` mobile budget, we built a reproducible training & distillation pipeline ([`tools/zoum_classes.py`](tools/zoum_classes.py), [`tools/yolo_train_and_export.py`](tools/yolo_train_and_export.py)):

- **Strictly Leak-Free Dataset (`v3_final`)**: `4,266` unique training images + `740` strictly disjoint MD5-locked validation images (`336` train / `64` val hard-negative background scenes with 0 Zoum objects). Combines human-labeled boxes from **OpenImages V7 / COCO** with real Creative Commons photos auto-labeled via a **`YOLOE-26L` + `MobileCLIP-S0` verification filter** for niche science classes.
- **Detection-Only Export**: Trained from `yolo26n.pt` at `384×384` (MPS on Apple Silicon), exported directly to **FP16 ONNX (`4.95 MB` raw / `4.50 MB` gzip)** with zero text encoder and zero unused segmentation branch. Input: `images [1, 3, 384, 384]` RGB `0..1` letterboxed (`RGB 114`); output: `output0 [1, 43, 3024]`.
- **Why FP16 over INT8?**: Weight-only `INT8_dyn` shrinks to `2.77 MB`, but degrades `YOLO26n`'s anchor-free DFL box coordinates (`0.744 → 0.590–0.644` Scene IoU) and runs `5.9 ms` *slower* in single-threaded ORT WASM due to runtime dequantization. Static `INT8 QDQ` collapsed precision (`0.306`). **FP16 matched FP32 accuracy identically (`0.586` vs `0.587` Macro F1)** while staying under `5 MB` and cutting **`-10.8 MB`** vs retiring MediaPipe (`15.7 MB`).

</details>

<details>
<summary><strong>2. Anti-Flicker Class-Agnostic Tracking &amp; 1-Shot MobileCLIP-S0 Tiebreaker</strong></summary>

<br />

Appliances like built-in kitchen ovens or wall units can legitimately look halfway between `microwave_oven`, `air_conditioner`, and `radiator` from frame to frame. Rather than letting labels jump around in the viewfinder, Zoum runs a 3-layer stabilization stack in [`mobile/src/vision/yoloDecoder.ts`](mobile/src/vision/yoloDecoder.ts), [`mobile/src/vision/tracker.ts`](mobile/src/vision/tracker.ts), and [`mobile/src/vision/visionEngine.ts`](mobile/src/vision/visionEngine.ts):

1. **Top-3 Competitor Decoding**: For every spatial anchor box (and every cross-class NMS-suppressed overlapping anchor), the decoder preserves up to **3 competing class scores**.
2. **Class-Agnostic Spatial Tracking + Sticky Conflict + 4.5s Zone Memory**:
   - Associates incoming boxes spatially (`IoU >= 0.22`, min-area containment `>= 0.45`, or center proximity `< 0.26`) regardless of class, smooths coordinates with a **1-Euro filter**, and absorbs simultaneous overlapping rival boxes — guaranteeing **1 physical object = 1 single pin**.
   - Once two distinct classes compete at the same physical spot (even sequentially across frames, or after a brief dropout via a **4.5-second spatial zone memory**), the track becomes **sticky-uncertain** instead of silently flip-flopping between labels.
3. **Non-Blocking 1-Shot `MobileCLIP-S0` Tiebreaker → Calm `Objet détecté ?` Modal**:
   - On a hesitating track, Zoum downloads (outside the WASM inference lock) and runs **one** background `MobileCLIP-S0` crop check (`~160 ms`) restricted strictly to those 2–3 candidate classes (plus calibrated negative background prompts).
   - If CLIP is decisive (`cosine >= 0.255`, `margin >= 0.032`), the track permanently locks to the winner.
   - If still ambiguous, the pin renders calmly in warm copper as **`Objet détecté ?`**; tapping it opens a clean 2–3 option confirmation sheet (*« Quel objet vois-tu ? »*) where one tap locks the object and launches straight into X-Ray.
   - `MobileCLIP-S0` also powers **Tap-Anywhere** (including **`sky`**) and hands-free **Steady-Reticle Auto-Assist** across all 40 objects.

</details>

<details>
<summary><strong>3. 60 FPS Superhero X-Ray Vision (Optical Flow + Gyroscope + Procedural Canvas)</strong></summary>

<br />

Running a 2D physics overlay purely at detector cadence (`~8–10 Hz`) feels sluggish when holding a phone by hand. In [`mobile/src/ar/patchTracker.ts`](mobile/src/ar/patchTracker.ts), [`mobile/src/ar/xrayCanvas.ts`](mobile/src/ar/xrayCanvas.ts), and [`mobile/src/ar/xrayCatalog.ts`](mobile/src/ar/xrayCatalog.ts):

- **Hybrid 60 FPS Registration**: Between YOLO frames, `HybridPatchTracker` tracks luminance patches at 60 FPS and fuses damped MEMS `DeviceOrientationEvent` gyroscope deltas (ignoring `< 0.18°` hand tremor). When a fresh YOLO box arrives, it smoothly re-anchors without snapping.
- **Smart Look-Away Dissolve**: If you pan away from the object (`missed > 0` for `> 1.15 s`, or rapid drift off-frame with low patch confidence), the X-Ray smoothly fades out with a subtle WebAudio sound cue and returns you to the live viewfinder.
- **Procedural Physics Cutaways**: Dedicated animated canvas renderers illustrate heat-pump refrigerant loops, microwave standing waves, induction eddy currents, convection plumes, thin-film interference, prism refraction, airfoil lift, and more — complete with tap-to-boost energy and interactive numbered hotspots.

</details>

<details>
<summary><strong>4. Offline-First PWA, Neural Audio Pack &amp; Deterministic Asset Pipeline</strong></summary>

<br />

Every runtime artifact is validated and hash-checked at build time (`npm --prefix mobile run assets:verify`):

- **Content Compilation**: [`tools/build.py`](tools/build.py) validates all YAML mechanism files against JSON Schema, enforces DAG acyclicity on prerequisites, and compiles [`mobile/public/edge-bundle/`](mobile/public/edge-bundle/).
- **Pinned ML Models & Embeddings**: [`tools/prepare_mobile.py`](tools/prepare_mobile.py) verifies SHA-256 checksums for `zoum_yolo26n_v3_384_fp16.onnx` (published via GitHub Release `model-yolo26n-v3`) and `mobileclip_s0_vision_fp16.onnx`, stages `onnxruntime-web` WASM binaries, and compiles L2-normalized 512-dim binary text embeddings (`stage1_embeddings.bin`, `stage2_embeddings.bin`) so **no text encoder ever runs on the phone**.
- **Pre-Rendered Neural Voice Pack**: [`tools/generate_audio.py`](tools/generate_audio.py) synthesizes **705 French MP3 clips** (`edge-tts`, voice `fr-FR-DeniseNeural`), cached across CI builds and backed up via GitHub Release `audio-pack`.
- **61 MB Complete Offline Pack**: Tapping *"Télécharger hors ligne"* caches all **811 files** (`61 MB` uncompressed — down from `72 MB` after retiring MediaPipe) through [`mobile/public/sw.js`](mobile/public/sw.js) and only reports ready after every asset verifies.

</details>

---

## 📊 Accuracy, Size & Browser Benchmarks

All browser latencies were measured on an idle Apple M2 CPU in headless Playwright Chromium using Zoum's exact production `ort.wasm.min.mjs` with **`numThreads = 1`** (matching iOS Safari / GitHub Pages). Accuracy was evaluated on a strictly held-out suite of **32 real photographs** (`36` labeled object targets across kitchen, garden, and single-object scenes, plus `4` negative distractor scenes) and **`740` strictly disjoint MD5-locked validation photos** (`64` hard negatives).

| Model | Scope | Raw Size *(Gzip)* | WASM Median *(p95)* | Single-Obj Recall *(26)* | All Held-Out *(36 / 33)* | **Non-COCO Recall** | Scene IoU | Neg FP *(4)* |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Legacy `EfficientDet-Lite0` *(+MediaPipe)* | 15 COCO | 4.42 MB *(15.7 MB tot.)* | 57.4 ms *(71.8 ms)* | — | 4/33 (`12.1%`) | **0/22 (`0.0%`)** | — | 0/4 |
| Zero-shot `YOLOE-26n-seg` @ 320 INT8 | 37 open-vocab | 3.16 MB *(1.98 MB)* | 73.9 ms *(75.3 ms)* | — | 15/33 (`45.5%`) | 9/22 (`40.9%`) | 0.534 | 0/4 |
| Zero-shot `YOLOE-26n-seg` @ 384 INT8 | 37 open-vocab | 3.17 MB *(1.98 MB)* | 100.7 ms *(105.7 ms)* | — | 15/33 (`45.5%`) | 8/22 (`36.4%`) | 0.578 | 0/4 |
| `zoum_yolo26n_v3` @ 384 **INT8 dyn** `@0.20` | **39 custom** | **2.77 MB** *(1.75 MB)* | 62.2 ms *(62.7 ms)* | **22/26 (`84.6%`)** | **27/36 (`75.0%`)** | **17/19 (`89.5%`)** | 0.644 | **0/4** |
| **`zoum_yolo26n_v3` @ 384 FP16 *(Shipped)*** | **39 custom** | **4.95 MB** *(4.50 MB)* | **56.3 ms** *(58.7 ms)* | **21/26 (`80.8%`)** | **26/36 (`72.2%`)** | **16/19 (`84.2%`)** | **0.744** | **0/4** |

- **Faster & smaller than before**: Replaces the `15.7 MB` MediaPipe + EfficientDet-Lite0 stack with a **`4.95 MB`** detector that runs **`1.1 ms` faster** (`56.3 ms` = **17.8 FPS** in single-threaded WASM) while jumping from **15 → 39 live-tracked objects** and cutting **`-11 MB`** from the total offline pack (`72 MB → 61 MB`).
- **Clean background rejection**: Only **`3/64 (4.7%)`** internal hard-negative scenes triggered any detection at `conf = 0.25`, and **`0/4`** negative distractor scenes triggered any false positive (`0.45` live floor in production).
- **Stage 2 / Tap-Anywhere `MobileCLIP-S0`**: `22.9 MB` FP16 vision-only ONNX (`~160 ms` on tap / 1-shot tiebreak), achieving **`94.7%` (`18/19`)** single-object accuracy on Zoum's benchmark crops.

<details>
<summary><strong>View all 39 live-tracked classes &amp; v1 → v3_final training gains</strong></summary>

<br />

**39 Live-Tracked Physical Classes (`ZOUM_YOLO_39_CLASSES`)** *(+ `sky` via Tap-Anywhere / Steady-Reticle = 40 total objects)*:
`aerosol_can`, `air_conditioner`, `airplane`, `bar_magnet`, `bicycle`, `bicycle_pump`, `boat`, `car`, `cast_iron_pan`, `compact_disc`, `drinking_straw`, `flashlight`, `glass_of_water`, `glass_prism`, `hair_dryer`, `heat_pump`, `hot_air_balloon`, `induction_cooktop`, `kite`, `laptop_screen`, `metal_spoon`, `microwave_oven`, `party_balloon`, `plastic_bottle`, `pond_surface`, `pot_of_water`, `radiator`, `radio_antenna`, `refrigerator`, `remote_control`, `sink`, `smartphone`, `soap_bubble`, `sports_ball`, `suction_cup`, `tea_kettle`, `toaster`, `tv_screen`, `wireless_charger`.

**Key `v1` → `v3_final` improvements** (after targeted `+253` verified real photos and strict MD5 deduplication):
- `aerosol_can` val F1: `0.11 → 0.58` (**5.3×**)
- `suction_cup` val F1: `0.14 → 0.50` (**3.6×**, held-out `0.948`)
- `induction_cooktop` val F1: `0.28 → 0.51` (held-out `0 dets → 0.962`)
- `radiator` val F1: `0.44 → 0.55` (clean separation from `heat_pump`)
- `Scene Mean IoU`: `0.659 → 0.744` (**+8.5 pts** tighter X-Ray alignment)
- `Hard-Negative FP`: `7/60 (11.7%) → 3/64 (4.7%)` (**-60%**)

</details>

---

## 🧠 The Physics Knowledge Graph

At the heart of Zoum is a **structured, machine-validated Physics Knowledge Graph** ([`mechanisms/*.yaml`](mechanisms/)) that intentionally separates **everyday objects** from **reusable physical laws**.

Instead of writing isolated trivia cards per object, every observable phenomenon maps an `(object, state)` trigger to one of **19 canonical mechanism nodes** anchored to **Wikidata QIDs** and organized as a strict **Directed Acyclic Graph (DAG)** of prerequisites across **4 physics domains** with **4 root mechanisms** (no prerequisites: `air_is_matter`, `heat_conduction`, `light_travels_straight`, `magnetism_basics`):

```mermaid
flowchart TD
    classDef heat fill:#fff1e6,stroke:#d97706,stroke-width:2px,color:#7c2d12
    classDef light fill:#eef2ff,stroke:#4f46e5,stroke-width:2px,color:#1e1b4b
    classDef em fill:#fdf2f8,stroke:#db2777,stroke-width:2px,color:#831843
    classDef fluid fill:#ecfeff,stroke:#0891b2,stroke-width:2px,color:#164e63

    subgraph FLUID["💨 Fluids & Pressure"]
        AIR["<b>air_is_matter</b><br/>Age 5+ · Q3230"]:::fluid
        ATM["atmospheric_pressure<br/>Age 7+ · Q81809"]:::fluid
        LIFT["aerodynamic_lift<br/>Age 8+ · Q191928"]:::fluid
        AIR --> ATM
        AIR --> LIFT
    end

    subgraph HEAT["🔥 Heat & Matter"]
        COND["<b>heat_conduction</b><br/>Age 6+ · Q177045"]:::heat
        CONV["convection_and_buoyancy<br/>Age 7+ · Q160329"]:::heat
        PHASE["phase_change_latent_heat<br/>Age 8+ · Q207067"]:::heat
        PT["pressure_temperature_link<br/>Age 8+ · Q178998"]:::heat
        VAPOR["vapor_compression_cycle<br/>Age 10+ · Q1756206"]:::heat
        COND --> CONV
        COND --> PHASE
        AIR --> PT
        PHASE --> VAPOR
        PT --> VAPOR
    end

    subgraph LIGHT["🌈 Light & Optics"]
        STRAIGHT["<b>light_travels_straight</b><br/>Age 5+ · Q9128"]:::light
        REFR["refraction_and_dispersion<br/>Age 8+ · Q72277"]:::light
        WAVES["light_as_waves<br/>Age 9+ · Q179807"]:::light
        RAY["rayleigh_scattering<br/>Age 10+ · Q193709"]:::light
        POL["lcd_polarization<br/>Age 11+ · Q83341"]:::light
        TFI["thin_film_interference<br/>Age 11+ · Q2142626"]:::light
        STRAIGHT --> REFR
        STRAIGHT --> WAVES
        WAVES --> RAY
        AIR --> RAY
        WAVES --> POL
        WAVES --> TFI
    end

    subgraph EM["⚡ Electricity & Magnetism"]
        MAG["<b>magnetism_basics</b><br/>Age 6+ · Q3294789"]:::em
        JOULE["joule_heating_radiation<br/>Age 7+ · Q214063"]:::em
        IND["electromagnetic_induction<br/>Age 10+ · Q988780"]:::em
        EMW["electromagnetic_waves<br/>Age 10+ · Q11386"]:::em
        DIEL["dielectric_heating<br/>Age 11+ · Q902496"]:::em
        COND --> JOULE
        MAG --> IND
        MAG --> EMW
        WAVES --> EMW
        EMW --> DIEL
    end
```

### Why a Knowledge Graph?
- **Cross-object transfer**: Kids immediately see that the *same* `vapor_compression_cycle` powers a **refrigerator**, an **air conditioner**, and a **heat pump** — or that `electromagnetic_waves` connect a **smartphone**, a **TV remote**, a **radio antenna**, and a **microwave oven**.
- **Prerequisite scaffolding**: Every edge is checked for acyclicity (`tools/build.py`) and age monotonicity, so advanced mechanisms (like `dielectric_heating` or `vapor_compression_cycle`) build cleanly on earlier intuitions (`light_travels_straight`, `air_is_matter`, `heat_conduction`, `magnetism_basics`).
- **Structured pedagogy per node**: Every mechanism stores **5 progressive explanation tiers** (`age_5_7` to `undergrad`), **common misconceptions**, **safety rules**, **AR callout coordinates**, and **observables** decoupled from French localization ([`i18n/fr.yaml`](i18n/fr.yaml) and [`i18n/experiences.fr.yaml`](i18n/experiences.fr.yaml)).

<details>
<summary><strong>Inspect a Mechanism YAML Node (<code>vapor_compression_cycle</code>)</strong></summary>

```yaml
id: vapor_compression_cycle
title: "Vapor-Compression Cycle"
wikidata_id: Q1756206
domain: heat_and_matter
min_age: 10
prerequisites: [phase_change_latent_heat, pressure_temperature_link]
safety:
  level: caution
  rules: ["Do not touch hot condenser coils behind a refrigerator ..."]
common_myths:
  - "A refrigerator does not 'create cold'; it pumps heat out into the room."
explanations:            # one entry per age tier, KaTeX allowed from high school up
  age_5_7: "..."
  age_8_10: "..."
  age_11_13: "..."
  high_school: "... $Q_H = Q_C + W$ ..."
  undergrad: "..."
observables:             # (object, state) triggers that map into this mechanism
  - {object: refrigerator,    state: warm_rear_panel,                 visual_cue: "..."}
  - {object: heat_pump,       state: outdoor_unit_blowing_cold_air,   visual_cue: "..."}
  - {object: air_conditioner, state: dripping_condensate_pipe,        visual_cue: "..."}
ar_overlay:              # X-Ray cutaway with age-tiered callout labels
  primitive: cutaway_schematic
  callouts:
    - {id: evaporator, position: [0.24, 0.50], labels: {age_5_7: "...", high_school: "..."}}
```

</details>

---

## 🚀 Quick Start & Development

### Prerequisites
- **Python 3.11+** (CI uses 3.12) with [`uv`](https://docs.astral.sh/uv/)
- **Node.js 24** (as used in CI) with `npm`

### 1. Install, Prepare Assets & Run Locally

```bash
# Install Python (ML/build) and mobile PWA dependencies
uv sync --group ml --frozen
npm --prefix mobile ci

# Validate knowledge graph, compile edge bundles, fetch pinned ONNX models & compile CLIP embeddings
uv run --group ml tools/prepare_mobile.py

# Launch local dev server (http://localhost:5173)
npm --prefix mobile run dev
```

> **Testing camera capture on a physical phone**: iOS Safari and Android Chrome require **HTTPS** for `getUserMedia`. Use a local HTTPS tunnel (and allow its hostname in [`mobile/vite.config.ts`](mobile/vite.config.ts)) or test directly on the deployed GitHub Pages build at **[dsleo.github.io/zoum](https://dsleo.github.io/zoum/)**.

### 2. Run the Full Verification Suite

```bash
uv run --group dev pytest -q                              # 16 Python graph, schema & bundle tests
npm --prefix mobile test                                  # 93 Vitest unit tests (vision, tracker, AR, audio, PWA)
npm --prefix mobile run build                             # Asset verification + tsc + Vite prod build + offline manifest
npm --prefix mobile exec -- playwright install chromium
npm --prefix mobile run test:e2e -- --workers=1           # 10 Playwright end-to-end browser & ONNX runtime tests
```

<details>
<summary><strong>Repository Structure</strong></summary>

```text
.
├── mechanisms/                 # 19 canonical physics mechanism YAML nodes (Wikidata-linked DAG)
├── i18n/
│   ├── fr.yaml                 # French localization overlay, object labels & synonyms
│   └── experiences.fr.yaml     # 48 object/state lessons (5 age tiers, micro-toys, safety, key variables)
├── schema/ & vocabulary/       # JSON schemas & controlled physics vocabulary
├── tools/
│   ├── build.py                # Knowledge graph DAG validation & deterministic bundle compiler
│   ├── prepare_mobile.py       # SHA-256 pinned ONNX model staging & CLIP embedding compilation
│   ├── generate_audio.py       # French neural TTS batch synthesizer (705 MP3 clips)
│   └── yolo_*.py / *.mjs       # Reproducible 39-class YOLO26n dataset, training & WASM benchmark suite
├── mobile/
│   ├── src/
│   │   ├── vision/             # YOLO26n decoder, class-agnostic EMA tracker, MobileCLIP matcher
│   │   ├── ar/                 # 60 FPS optical-flow patch tracker & procedural X-Ray canvas scenes
│   │   ├── lessonFlow.ts       # 3-beat discovery card, micro-toys, KaTeX & audio narration
│   │   ├── atlasMap.ts         # 4-domain swipeable constellation map ("Mes découvertes")
│   │   └── main.ts             # Viewfinder orchestration, camera lifecycle, field journal & PWA UI
│   └── e2e/                    # Playwright production end-to-end tests
├── tests/                      # Python schema, graph & compilation test suite
└── .github/workflows/          # Continuous verification (verify.yml) & GitHub Pages deploy (deploy-pages.yml)
```

</details>

<details>
<summary><strong>Editorial &amp; Content Review Status</strong></summary>

<br />

The current catalog (**19 mechanisms, 40 objects, 48 experiences**) ships as a **draft demonstration** while undergoing iterative pedagogical and scientific polish. The build pipeline supports strict reviewed-only releases via:

```bash
VITE_CONTENT_MODE=reviewed npm --prefix mobile run build
```

Promoting an experience to reviewed status requires human scientific/pedagogical sign-off, matching localized content hashes, claim-linked sources, and verified artwork hashes.

</details>
