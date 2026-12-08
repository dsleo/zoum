# Feuille de route UX & Produit — v7+

*Document de cadrage rédigé après le jalon `v6.2` (moteur IA 100 % embarqué, français intégral, cartes socratiques minimalistes).*

## Constat après `v6.2`

Le socle technique embarqué (`EfficientDet-Lite0` INT8 CPU SIMD + détecteur ciel temps réel + `MobileCLIP-S0` FP16 préchargé en Tap-Anywhere + couche `fr.json` validée + voix `fr-FR`) est désormais rapide, fiable et hors-ligne.

Le plus fort levier d'impact ne réside plus dans l'infrastructure ML, mais dans **la qualité perçue (UI/UX), la fluidité gestuelle et la boucle de curiosité**.

---

## Piste 1 — Finition UI/UX pure & « feeling app native » *(Priorité immédiate)*

Objectif : passer d'un prototype intelligent à une application mobile fluide, calme, tactile et mémorable, sans ajouter de texte ni de surcharge visuelle.

1. **Cartes socratiques swipables + indicateurs `● ○ ○`**
   - Remplacer les onglets texte encombrants (`1/3 · Panneau arrière chaud`, `2/3 · Air froid...`) par un **geste de glissement latéral gauche/droite** entre les phénomènes d'un même objet.
   - Afficher de discrets points de pagination `● ○ ○` (cliquables ou swipables) avec un sous-titre court uniquement pour la carte active.
   - Transition fluide (ressort/ease-out) entre les cartes, compatible tactile mobile et clic.
2. **Intégration visuelle de l'AR (« Blueprint lumineux transparent »)**
   - Supprimer les rectangles gris semi-opaques en arrière-plan des 13 schémas SVG (`overlays/*.svg`) lorsqu'ils sont projetés sur la caméra afin que seuls les flux, vecteurs et tracés lumineux se fondent directement sur l'objet réel.
   - Ajouter des transitions d'opacité et d'échelle douces (fondu entrant/sortant) lorsque l'AR s'active ou quand l'objet entre/sort du cadre.
3. **Lancement plus direct vers la caméra**
   - Mémoriser qu'un profil d'âge a déjà été choisi (`localStorage`) pour afficher un écran d'accueil ultra-épuré (ou permettre un démarrage direct en 1 geste vers le viseur sans relire l'onboarding complet à chaque ouverture).
   - Alléger encore le HUD supérieur (statuts ultra-courts, discrets).
4. **Micro-interactions & rythme**
   - Révélation douce (glissement + fondu) de la réponse socratique et des panneaux `Comment`, `Mythe`, `Plus`.
   - Animation subtile des points AR actifs et retour tactile visuel sur les boutons icônes, respectant `prefers-reduced-motion`.

---

## Piste 2 — Boucle de curiosité & rétention (« Pokédex de la physique »)

1. **Carnet de découvertes (100 % local via `localStorage`, sans compte)**
   - Enregistrer automatiquement chaque phénomène exploré (*« 4 / 19 découverts »*).
   - Dans la **Carte des mécanismes**, illuminer les phénomènes découverts et garder les autres en mode indice/mystère pour inciter à scanner le reste de la maison.
2. **Mini-défi « Essaye maintenant »**
   - Une expérience concrète de 5 secondes à faire directement sur l'objet devant soi (*« Pose un pied sur le carrelage et un sur un tapis »*, *« Incline des lunettes polarisées devant l'écran »*, *« Presse une bouteille fermée »*).
3. **Chaîne socratique « Et pourquoi ? »**
   - Relier naturellement une réponse révélée à une question-relais tirée du graphe des prérequis (*Frigo → « Mais pourquoi comprimer un gaz le fait-il chauffer ? »*).

---

## Piste 3 — Extension du contenu & validation scientifique

1. **Objets ultra-fréquents à la maison**
   - Étendre progressivement de 19 à ~30 mécanismes (miroir/réflexion, ampoule/LED, haut-parleur/ondes sonores, cafetière/capillarité, vélo/gyroscope & frottements, plantes/photosynthèse, nuages).
   - Multiplier les cartes multi-phénomènes par objet du quotidien (2 à 3 angles distincts par objet).
2. **Relecture scientifique (`reviewed` / Canon)**
   - Faire passer progressivement les nœuds validés de `ai_draft` vers `reviewed` avec relecture humaine et sources vérifiées.
