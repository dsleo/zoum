# Architecture Hardware Maker — Appareil photo de curiosité 100 % hors-ligne

*Note d'architecture matérielle pour embarquer l'Atlas des Mécanismes dans un vrai objet physique dédié (boîtier imprimé en 3D, vrais boutons, sans smartphone ni Wi-Fi, utilisable partout : parc, forêt, train, vacances).*

---

## Pourquoi notre architecture est déjà prête

Le dépôt compile déjà des artefacts légers et 100 % portables sous Linux ARM64 :
- `dist/all.json` & `dist/fr.json` : graphe scientifique + cartes socratiques en français (< 150 Ko).
- `dist/stage1_embeddings.bin` (86 Ko) & `dist/stage2_embeddings.bin` (28 Ko) : embeddings précompilés MobileCLIP-S0.
- `mobileclip_s0_vision_fp16.onnx` (22,9 Mo) : exécutable directement via `onnxruntime` ARM64 en Python natif (sans navigateur Chromium).
- `overlays/*.svg` : schémas vectoriels transparents « blueprint ».

---

## Comparatif des plateformes matérielles

| Plateforme | RAM / Calcul | Mode d'utilisation | Hors-ligne partout | Autonomie approx. | Budget |
|---|---|---|---|---|---|
| **Radxa Zero 3W (2–4 Go)** *(Recommandé compact)* | 2–4 Go RAM, ARM64 + NPU | Photo au déclencheur (~0,5 s) ou flux léger, Python natif | **Oui** | 3–5 h | ~95–115 € |
| **Raspberry Pi Zero 2 W** | 512 Mo RAM, Quad Cortex-A53 | Photo au déclencheur (~0,8–1,5 s), Python natif (`onnxruntime`) | **Oui** | 3–5 h | ~85–100 € |
| **Raspberry Pi 5 (4 Go)** | 4 Go RAM, ARM rapide | App PWA complète en mode kiosque (AR temps réel + tactile) | **Oui** | 2–3 h | ~140–170 € |
| **Adafruit MEMENTO (`ESP32-S3`)** | Quelques Mo RAM | Photo Wi-Fi vers serveur maison uniquement | **Non** (Wi-Fi requis) | 4–6 h | ~45–60 € |

---

## Recette recommandée : « Pokédex Physique » format appareil photo (~90–115 €)

### Liste de pièces (BOM)
- **Carte principale :** Radxa Zero 3W (2 Go) (~35 €) *ou* Raspberry Pi Zero 2 W (~18 €).
- **Caméra :** Raspberry Pi Camera Module 3 (~28 € — autofocus indispensable pour passer d'un objet proche au ciel/avion au loin).
- **Écran :** IPS 2,8" ou 3,5" SPI/DPI (Waveshare / Adafruit PiTFT, ~20–30 €).
- **Alimentation :** PiSugar 3 (~35 € — batterie LiPo clip-on, charge USB-C propre, bouton ON/OFF).
- **Audio :** Ampli I2S MAX98357A (~6 €) + petit haut-parleur 3 W (~3 €).
- **Contrôles physiques (GPIO) :**
  - **1 gros déclencheur** en haut → capture et identifie l'objet visé.
  - **1 molette rotative** (encodeur) ou **2 boutons `‹` / `›`** → naviguer entre les cartes (`▬ • •`) et les étapes `1–4` du schéma.
  - **2 boutons tactiles** → *Réponse / Comment* et *Écouter*.
- **Boîtier :** Coque imprimée en 3D style Adafruit MEMENTO / appareil photo compact avec dragonne.

### Astuce Voix Française 0 ms (Pré-synthèse au build)
Plutôt que de faire tourner un synthétiseur vocal à la volée sur le CPU :
- Ajouter une étape de build optionnelle utilisant **Piper TTS** (voix française neuronale locale) pour pré-générer les fichiers audio `.ogg`/`.mp3` de chaque carte (`hook`, `answer`, `explanations`, `callouts`) sur la carte SD (~15–25 Mo au total).
- Résultat : **latence 0 ms**, qualité livre audio et consommation CPU quasi nulle lors de l'écoute.

---

## Stratégie de développement
1. **Phase actuelle (Mobile PWA) :** valider toute l'UX (cartes socratiques, swipe, schémas AR, boucle de curiosité et contenu) sur téléphone, où chaque itération prend quelques minutes.
2. **Phase Hardware (quand l'UX est stabilisée) :** réutiliser directement `dist/fr.json` + les embeddings MobileCLIP + un mini-client Python (`picamera2` + `onnxruntime` + `pygame`/`SDL2`) branché sur les boutons GPIO.
