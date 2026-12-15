export interface KeyVariableItem {
  symbol: string;
  label: string;
  effect: string;
}

export interface MechanismKeyVariables {
  variables: readonly KeyVariableItem[];
  limit: string;
}

/**
 * Curated Éduscol / undergrad "Variables clés" & model limits for all 19 physics mechanisms,
 * bridging intuitive understanding to equations inside `Approfondir (Lycée / Fac)`.
 */
const VARIABLES_BY_MECHANISM: Record<string, MechanismKeyVariables> = {
  vapor_compression_cycle: {
    variables: [
      { symbol: "ΔT", label: "Écart de température", effect: "Plus l’intérieur est froid par rapport à la pièce, plus le compresseur dépense d’énergie." },
      { symbol: "Lᵥ", label: "Chaleur latente", effect: "Énergie absorbée par kilogramme de fluide lorsqu’il s’évapore dedans." },
      { symbol: "W", label: "Travail électrique", effect: "S’ajoute à la chaleur prélevée : la grille arrière rejette toujours davantage que ce qui est pris dedans." }
    ],
    limit: "Un cycle réel a un rendement inférieur à la borne de Carnot (pertes thermiques et frottements du compresseur)."
  },
  dielectric_heating: {
    variables: [
      { symbol: "f", label: "Fréquence (2,45 GHz)", effect: "Inverse le champ électrique 2,45 milliards de fois par seconde sans être une résonance de l’eau." },
      { symbol: "H₂O", label: "Teneur en eau libre", effect: "Les molécules polaires d’eau absorbent fortement ; la céramique sèche ou la glace beaucoup moins." },
      { symbol: "δ", label: "Profondeur de pénétration", effect: "Les ondes chauffent les 1 à 3 premiers centimètres, puis la conduction prend le relais vers le cœur." }
    ],
    limit: "La distribution d’ondes stationnaires dans la cavité crée des zones plus chaudes, d’où le plateau tournant."
  },
  convection_and_buoyancy: {
    variables: [
      { symbol: "Δρ", label: "Écart de masse volumique", effect: "Le fluide chauffé se dilate et devient moins dense que le fluide frais qui le pousse vers le haut." },
      { symbol: "g", label: "Pesanteur", effect: "Indispensable à la poussée d’Archimède : sans gravité, la convection naturelle disparaît." },
      { symbol: "ΔT", label: "Gradient thermique", effect: "Plus le fond est chaud par rapport à la surface, plus les boucles tournent vite." }
    ],
    limit: "Au-delà d’un certain écart de température, les boucles régulières deviennent turbulentes."
  },
  refraction_and_dispersion: {
    variables: [
      { symbol: "n", label: "Indice optique", effect: "Mesure le ralentissement de la lumière dans le milieu (n ≈ 1,33 dans l’eau, ≈ 1,5 dans le verre)." },
      { symbol: "i₁, i₂", label: "Angles à la normale", effect: "Reliés par la loi de Snell-Descartes : n₁ sin i₁ = n₂ sin i₂." },
      { symbol: "λ", label: "Longueur d’onde", effect: "L’indice varie légèrement avec la couleur, ce qui sépare le violet du rouge (dispersion)." }
    ],
    limit: "Au-delà de l’angle limite depuis un milieu plus réfringent, le rayon ne sort plus (réflexion totale interne)."
  },
  atmospheric_pressure: {
    variables: [
      { symbol: "P₀", label: "Pression atmosphérique", effect: "Environ 101,3 kPa au niveau de la mer : l’air extérieur pousse en permanence sur toutes les surfaces." },
      { symbol: "ΔP", label: "Différence de pression", effect: "C’est l’écart P₀ − Pᵢₙₜ qui produit la poussée nette, jamais une « traction » du vide." },
      { symbol: "ρ g h", label: "Hauteur de colonne", effect: "Équilibre hydrostatique : pour l’eau, même le vide parfait plafonne à environ 10,3 m." }
    ],
    limit: "La pression atmosphérique baisse avec l’altitude, et l’écoulement réel subit la viscosité du fluide."
  },
  joule_heating_radiation: {
    variables: [
      { symbol: "I", label: "Intensité du courant", effect: "La puissance dissipée par effet Joule croît comme le carré du courant (P = R I²)." },
      { symbol: "R", label: "Résistance du fil", effect: "Un alliage résistant comme le nichrome transforme efficacement l’énergie électrique en chaleur." },
      { symbol: "T", label: "Température absolue", effect: "Le rayonnement thermique explose en T⁴ (Stefan-Boltzmann) et bascule vers le rouge visible (Wien)." }
    ],
    limit: "Un métal réel n’est pas un corps noir parfait : son émissivité ε < 1 et la convection de l’air participent aussi."
  },
  magnetism_basics: {
    variables: [
      { symbol: "B", label: "Champ magnétique (T)", effect: "Diminue très vite avec la distance (environ comme 1/d³ pour un dipôle)." },
      { symbol: "μᵣ", label: "Nature du matériau", effect: "Fer, acier et nickel s’aimantent fortement (ferromagnétiques), contrairement à l’aluminium ou au bois." },
      { symbol: "N / S", label: "Orientation des pôles", effect: "Pôles opposés s’attirent, pôles identiques se repoussent ; impossible d’isoler un pôle seul." }
    ],
    limit: "Au-dessus de la température de Curie ou sous un fort champ inverse, l’aimantation permanente peut disparaître."
  },
  air_is_matter: {
    variables: [
      { symbol: "n", label: "Quantité d’air", effect: "Plus on enferme de molécules dans un volume donné, plus les chocs sur la paroi sont nombreux." },
      { symbol: "V", label: "Volume disponible", effect: "Réduire le volume augmente la fréquence des chocs, donc la pression (loi de Boyle-Mariotte)." },
      { symbol: "T", label: "Température (K)", effect: "Plus l’air est chaud, plus les molécules vont vite et frappent fort (PV = nRT)." }
    ],
    limit: "Le modèle du gaz parfait suppose des molécules ponctuelles sans interaction ; il dévie à très haute pression."
  },
  rayleigh_scattering: {
    variables: [
      { symbol: "λ", label: "Longueur d’onde", effect: "L’intensité diffusée varie en 1/λ⁴ : le bleu (~450 nm) est diffusé ~4,4× plus que le rouge (~650 nm)." },
      { symbol: "d", label: "Taille des diffuseurs", effect: "Valable pour les molécules N₂ et O₂, bien plus petites que λ (sinon diffusion de Mie blanche)." },
      { symbol: "L", label: "Épaisseur d’air traversée", effect: "À l’horizon au coucher du Soleil, le trajet est ~5× plus long : le bleu est éliminé en route." }
    ],
    limit: "Nuages, brume et poussières (grosses particules) diffusent toutes les couleurs de façon égale (diffusion de Mie)."
  },
  aerodynamic_lift: {
    variables: [
      { symbol: "v", label: "Vitesse de l’air", effect: "La portance croît comme le carré de la vitesse relative de l’écoulement (∝ v²)." },
      { symbol: "α", label: "Angle d’incidence", effect: "Incliner l’aile ou le cerf-volant dévie davantage l’air vers le bas et augmente la portance." },
      { symbol: "ρ, S", label: "Densité de l’air & surface", effect: "Une plus grande surface portante ou un air plus dense (à basse altitude) augmente la force." }
    ],
    limit: "Si l’angle d’incidence devient trop grand, l’écoulement se décolle brutalement : c’est le décrochage."
  },
  electromagnetic_induction: {
    variables: [
      { symbol: "dΦ/dt", label: "Variation du flux magnétique", effect: "Un champ fixe ne crée rien : il faut une variation rapide du champ pour induire une tension." },
      { symbol: "f", label: "Fréquence du courant", effect: "Des fréquences élevées (20–100 kHz) amplifient fortement la tension induite sans gros aimants." },
      { symbol: "d", label: "Distance entre bobines", effect: "Le couplage magnétique chute très vite dès que l’objet s’éloigne de quelques millimètres." }
    ],
    limit: "Pour l’induction de cuisson, la casserole doit contenir un matériau ferromagnétique conducteur (acier, fonte)."
  },
  electromagnetic_waves: {
    variables: [
      { symbol: "λ", label: "Longueur d’onde", effect: "Détermine si une ouverture laisse passer l’onde ou la bloque (cage de Faraday si trou ≪ λ)." },
      { symbol: "f", label: "Fréquence (c = λ f)", effect: "Radio, Wi-Fi, micro-ondes et lumière visible sont la même onde à des fréquences différentes." },
      { symbol: "σ", label: "Conductivité de l’obstacle", effect: "Les métaux réfléchissent les ondes radio, tandis que le plâtre ou le bois sec les laissent passer." }
    ],
    limit: "Le béton armé, les vitrages métallisés et l’eau atténuent fortement les signaux haute fréquence."
  },
  heat_conduction: {
    variables: [
      { symbol: "k", label: "Conductivité thermique", effect: "Le métal conduit la chaleur des centaines de fois plus vite que le bois ou l’air immobile." },
      { symbol: "ΔT", label: "Écart de température", effect: "Le flux thermique circule toujours du chaud vers le froid, proportionnellement à ΔT." },
      { symbol: "e", label: "Épaisseur traversée", effect: "Plus la paroi ou le manche est long et fin, plus la chaleur met de temps à le traverser." }
    ],
    limit: "Nos doigts mesurent le flux de chaleur quittant notre peau (effusivité), pas la température exacte de l’objet."
  },
  lcd_polarization: {
    variables: [
      { symbol: "θ", label: "Angle entre filtres", effect: "La lumière transmise suit la loi de Malus : I = I₀ cos²(θ) — extinction totale à 90°." },
      { symbol: "E", label: "Champ électrique LCD", effect: "Réoriente les cristaux liquides pour tourner ou non la polarisation de chaque pixel." },
      { symbol: "I₀", label: "Rétroéclairage polarisé", effect: "Le filtre d’entrée ne laisse passer qu’une seule direction de vibration lumineuse." }
    ],
    limit: "Les écrans OLED récents n’utilisent pas tous le même polariseur linéaire qu’un écran LCD classique."
  },
  light_as_waves: {
    variables: [
      { symbol: "λ", label: "Longueur d’onde", effect: "Fixe l’espacement des franges colorées et l’angle de diffraction sur les pistes d’un CD." },
      { symbol: "a", label: "Pas du réseau / obstacles", effect: "La diffraction est marquée lorsque la taille des motifs est proche de λ (~1,6 µm sur un CD)." },
      { symbol: "Δφ", label: "Déphasage", effect: "Ondes en phase s’additionnent (constructif), en opposition s’annulent (destructif)." }
    ],
    limit: "Une source lumineuse trop large ou incohérente brouille les motifs d’interférence."
  },
  light_travels_straight: {
    variables: [
      { symbol: "d₁, d₂", label: "Distances lampe-objet-mur", effect: "Le théorème de Thalès fixe la taille de l’ombre : plus l’objet est proche de la lampe, plus l’ombre grandit." },
      { symbol: "D", label: "Taille de la source", effect: "Une source large crée une zone de pénombre floue autour de l’ombre portée nette." },
      { symbol: "n", label: "Homogénéité du milieu", effect: "La lumière ne va strictement tout droit que dans un milieu transparent homogène." }
    ],
    limit: "À l’échelle microscopique (fentes fines), la diffraction courbe légèrement la propagation."
  },
  phase_change_latent_heat: {
    variables: [
      { symbol: "Lᵥ", label: "Chaleur latente de vaporisation", effect: "Énergie considérable (~2 260 kJ/kg pour l’eau) absorbée à température constante lors du changement d’état." },
      { symbol: "HR", label: "Humidité de l’air", effect: "Un air sec favorise l’évaporation (refroidissement rapide), un air humide favorise la condensation." },
      { symbol: "Tᵣ", label: "Point de rosée", effect: "Dès qu’une surface descend sous Tᵣ, la vapeur invisible de l’air se condense en gouttelettes." }
    ],
    limit: "La température d’ébullition dépend aussi de la pression atmosphérique (plus basse en haute montagne)."
  },
  pressure_temperature_link: {
    variables: [
      { symbol: "ΔP", label: "Variation de pression", effect: "Comprimer rapidement un gaz fournit un travail qui élève sa température ; le détendre le refroidit." },
      { symbol: "τ", label: "Vitesse de transformation", effect: "Plus le geste est rapide, moins la chaleur a le temps de s’échapper (quasi adiabatique)." },
      { symbol: "γ", label: "Nature du gaz", effect: "Relie température et pression lors d’une compression adiabatique réversible." }
    ],
    limit: "Dans une pompe réelle, le frottement du piston ajoute aussi une petite part d’échauffement."
  },
  thin_film_interference: {
    variables: [
      { symbol: "e", label: "Épaisseur du film", effect: "Quelques centaines de nanomètres suffisent pour sélectionner une couleur précise par interférence." },
      { symbol: "n", label: "Indice du film", effect: "Allonge le chemin optique parcouru à l’intérieur de la bulle ou de la couche d’huile (2 n e cos r)." },
      { symbol: "θ", label: "Angle d’observation", effect: "Incliner la tête change la longueur du trajet dans le film, faisant glisser les couleurs (iridescence)." }
    ],
    limit: "Si le film est beaucoup plus épais que quelques micromètres, toutes les couleurs se mélangent et l’iridescence disparaît."
  }
};

export function keyVariablesForMechanism(mechanismId: string): MechanismKeyVariables | null {
  return VARIABLES_BY_MECHANISM[mechanismId] ?? null;
}

export const ALL_KEY_VARIABLE_MECHANISM_IDS = Object.keys(VARIABLES_BY_MECHANISM);
