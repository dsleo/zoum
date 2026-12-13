# Roadmap — Détection Caméra Live pour les 37 Objets & Boucle « Défi du moment »

> **Statut :** Planifié pour la prochaine itération majeure (après l’extension des scènes Rayons X 60 FPS et des schémas/jouets interactifs).
> **Objectif :** Permettre à une famille de pointer la caméra arrière sur **n’importe lequel des 37 objets du quotidien** dans sa maison (et pas seulement les ~12 classes COCO natives) et de les débloquer naturellement dans **Mes découvertes**, sans surchauffe ni faux positifs.

---

## 1. Constat actuel & limite à lever

Aujourd’hui, le moteur de vision embarqué ([visionEngine.ts](../mobile/src/vision/visionEngine.ts)) fonctionne en deux temps :
1. **Stage 1 continu (MediaPipe `EfficientDet-Lite0`)** : rapide (15–30 FPS sur GPU/WebGL) mais limité aux classes COCO (`refrigerator`, `microwave`, `bottle`, `cup`, `spoon`, `tv`, `laptop`, `toaster`, `hair dryer`, `sink`, `kite`, `airplane` ≈ **12 / 37 objets**).
2. **Stage 2 à la demande (`MobileCLIP-S0` ONNX WASM)** : reconnaît l’ensemble des **37 objets**, mais uniquement quand l’utilisateur appuie manuellement sur le bouton central de scan (ou en repli total si WebGL est absent).

**Impact UX :** en mode **Explore le monde**, pointer un radiateur, une bouilloire, une plaque à induction, du carrelage, un aimant ou une casserole n’affiche aucune pastille lumineuse automatique. Les enfants pensent que « la caméra ne marche pas » pour ces objets et n’arrivent pas à les débloquer spontanément dans **Mes découvertes**.

---

## 2. Architecture cible — Stage 1.5 Hybride (COCO + Open-Vocabulary périodique)

### A. Double cadence maîtrisée (zéro surcharge batterie)
- **Voie rapide (`~120 ms` / 8 Hz) — COCO + heuristique Ciel :** conserve le suivi fluide 60 FPS (filtre One-Euro + `HybridPatchTracker`) pour les objets COCO et le ciel par fenêtre.
- **Voie ouverte (`~1,2 s` / 0,8 Hz) — MobileCLIP-S0 en tâche de fond :**
  - N’exécute une passe `MobileCLIP-S0` sur le **cadre central** (crop `55 %` centré sur le réticule optique) que lorsque :
    1. l’appareil est relativement stable (faible mouvement inter-frames sur la miniature luminance 32×32) ;
    2. aucun objet COCO n’est déjà verrouillé au centre ;
    3. aucune fiche ni vue Rayons X n’est ouverte.
  - Exige **2 détections consécutives cohérentes** (hystérésis temporelle ~2,4 s) + marge cosinus calibrée (`top1 - top2 ≥ margin` et `score ≥ threshold`) avant d’afficher une pastille douce centrée.
  - Met automatiquement en pause la voie ouverte si la durée d’inférence ONNX dépasse `450 ms` sur un appareil lent (évite tout gel UI / surchauffe iOS Safari).

### B. Enrichissement des prompts & prototypes visuels (`tools/compile_embeddings.py`)
- Enrichir les prompts textuels français/anglais de `MobileCLIP-S0` pour les **25 objets hors-COCO** avec des descriptions de cadrages domestiques réels (vue de près, lumière intérieure chaude, angles en plongée) :
  - *Cuisine :* `pot_of_water`, `tea_kettle`, `induction_cooktop`, `cast_iron_pan`, `drinking_straw`.
  - *Maison :* `radiator`, `tile_floor`, `wireless_charger`, `radio_antenna`, `bar_magnet`, `suction_cup`, `air_conditioner`, `heat_pump`.
  - *Quotidien & Extérieur :* `party_balloon`, `bicycle_pump`, `aerosol_can`, `glass_prism`, `soap_bubble`, `oil_puddle`, `compact_disc`, `flashlight`, `pond_surface`, `hot_air_balloon`, `wet_skin`.
- Ajouter une **classe négative explicite (« background / mur / main / meuble générique »)** dans la matrice d’embeddings afin que les scènes neutres soient rejetées proprement plutôt que forcées sur l’objet le plus proche.

### C. Calibration sur photos réelles de maison (Benchmark anti-faux-positifs)
- Constituer un jeu d’évaluation local de **80–100 photos réelles** (cuisine, salon, salle de bain, extérieur + 20 photos « hors-catalogue » de murs, mains, meubles).
- Optimiser les seuils par objet (`min_score`, `min_margin`) dans `stage1_objects.json` avec pour objectif :
  - **Précision ≥ 90 %** (quasi zéro mauvaise étiquette affichée en live) ;
  - **Taux d’abstention ≥ 95 %** sur les photos hors-catalogue ;
  - **Rappel ≥ 75 %** sur les 25 objets hors-COCO en cadrage naturel.

---

## 3. Boucle de jeu « Défi du moment » (Chasse aux découvertes)

Pour donner un objectif concret quand on ouvre **Explore le monde** :
1. **Bandeau discret optionnel (1 ligne)** en haut du viseur lorsque l’utilisateur vient d’une mission **Mes découvertes** ou clique sur un indice :
   - Exemple : *« Défi : trouve un objet qui transfère la chaleur dans ta cuisine »* ou *« Mission ciblée : Bouilloire »*.
2. **Aide douce au cadrage :** si un objet non-COCO ciblé est recherché, une pulsation subtile autour du réticule invite à cadrer l’objet 2 secondes (le temps des 2 passes MobileCLIP-S0) — ou à appuyer directement sur le déclencheur central.
3. **Récompense immédiate :** dès l’objet détecté et ouvert, le toast tappable **`★ Bouilloire débloquée (4/37) ›`** célèbre la trouvaille et ramène en 1 tap sur la constellation **Mes découvertes**.

---

## 4. Plan de déploiement en 3 phases

| Phase | Contenu | Critère de validation |
| :--- | :--- | :--- |
| **Phase 1 — Prompts & négatifs** | Enrichir `compile_embeddings.py` + classe négative + benchmark sur photos réelles | Précision ≥ 90 %, faux positifs < 5 % sur benchmark local |
| **Phase 2 — Stage 1.5 stable** | Intégrer la passe MobileCLIP-S0 throttled (`1,2 s`, détection de stabilité, hystérésis 2 frames) dans `visionEngine.ts` | Zéro chute FPS sur iPhone / Android, détection live confirmée pour radiateur, bouilloire, casserole, carrelage |
| **Phase 3 — Défi du moment** | Relier `#atlas-mission-modal` → bannière mission discrète dans le viseur caméra + tests E2E Playwright | Parcours complet Mission → Caméra → Déblocage → Toast → Mes découvertes validé en E2E |
