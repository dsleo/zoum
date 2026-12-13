export interface WikipediaDeepenLink {
  label: string;
  url: string;
}

/**
 * Curated French Wikipedia articles paired with each mechanism's "Approfondir" accordion
 * (Lycée & Fac tiers) so curious students and adults can explore the formal models further.
 */
export const MECHANISM_WIKIPEDIA_LINKS: Record<string, WikipediaDeepenLink[]> = {
  air_is_matter: [
    { label: "Théorie cinétique des gaz", url: "https://fr.wikipedia.org/wiki/Th%C3%A9orie_cin%C3%A9tique_des_gaz" },
    { label: "Loi des gaz parfaits", url: "https://fr.wikipedia.org/wiki/Loi_des_gaz_parfaits" }
  ],
  pressure_temperature_link: [
    { label: "Processus adiabatique", url: "https://fr.wikipedia.org/wiki/Processus_adiabatique" },
    { label: "Effet Joule-Thomson", url: "https://fr.wikipedia.org/wiki/Effet_Joule-Thomson" }
  ],
  light_travels_straight: [
    { label: "Principe de Fermat", url: "https://fr.wikipedia.org/wiki/Principe_de_Fermat" },
    { label: "Optique géométrique", url: "https://fr.wikipedia.org/wiki/Optique_g%C3%A9om%C3%A9trique" }
  ],
  light_as_waves: [
    { label: "Interférence", url: "https://fr.wikipedia.org/wiki/Interf%C3%A9rence" },
    { label: "Réseau de diffraction", url: "https://fr.wikipedia.org/wiki/R%C3%A9seau_de_diffraction" }
  ],
  magnetism_basics: [
    { label: "Force de Lorentz", url: "https://fr.wikipedia.org/wiki/Force_de_Lorentz" },
    { label: "Ferromagnétisme", url: "https://fr.wikipedia.org/wiki/Ferromagn%C3%A9tisme" }
  ],
  electromagnetic_waves: [
    { label: "Onde électromagnétique", url: "https://fr.wikipedia.org/wiki/Onde_%C3%A9lectromagn%C3%A9tique" },
    { label: "Équations de Maxwell", url: "https://fr.wikipedia.org/wiki/%C3%89quations_de_Maxwell" }
  ],
  heat_conduction: [
    { label: "Conduction thermique", url: "https://fr.wikipedia.org/wiki/Conduction_thermique" },
    { label: "Équation de la chaleur", url: "https://fr.wikipedia.org/wiki/%C3%89quation_de_la_chaleur" }
  ],
  convection_and_buoyancy: [
    { label: "Convection", url: "https://fr.wikipedia.org/wiki/Convection" },
    { label: "Poussée d’Archimède", url: "https://fr.wikipedia.org/wiki/Pouss%C3%A9e_d%27Archim%C3%A8de" },
    { label: "Nombre de Rayleigh", url: "https://fr.wikipedia.org/wiki/Nombre_de_Rayleigh" }
  ],
  phase_change_latent_heat: [
    { label: "Enthalpie de changement d’état", url: "https://fr.wikipedia.org/wiki/Enthalpie_de_changement_d%27%C3%A9tat" },
    { label: "Formule de Clapeyron", url: "https://fr.wikipedia.org/wiki/Formule_de_Clapeyron" }
  ],
  vapor_compression_cycle: [
    { label: "Pompe à chaleur", url: "https://fr.wikipedia.org/wiki/Pompe_%C3%A0_chaleur" },
    { label: "Cycle de Carnot", url: "https://fr.wikipedia.org/wiki/Cycle_de_Carnot" },
    { label: "Réfrigérateur à compression de vapeur", url: "https://fr.wikipedia.org/wiki/R%C3%A9frig%C3%A9rateur_%C3%A0_compression_de_vapeur" }
  ],
  refraction_and_dispersion: [
    { label: "Lois de Snell-Descartes", url: "https://fr.wikipedia.org/wiki/Lois_de_Snell-Descartes" },
    { label: "Équation de Sellmeier", url: "https://fr.wikipedia.org/wiki/%C3%89quation_de_Sellmeier" },
    { label: "Dispersion (optique)", url: "https://fr.wikipedia.org/wiki/Dispersion_(optique)" }
  ],
  rayleigh_scattering: [
    { label: "Diffusion Rayleigh", url: "https://fr.wikipedia.org/wiki/Diffusion_Rayleigh" },
    { label: "Couleur du ciel", url: "https://fr.wikipedia.org/wiki/Couleur_du_ciel" }
  ],
  thin_film_interference: [
    { label: "Lame mince", url: "https://fr.wikipedia.org/wiki/Lame_mince" },
    { label: "Iridescence", url: "https://fr.wikipedia.org/wiki/Iridescence" },
    { label: "Bulle de savon", url: "https://fr.wikipedia.org/wiki/Bulle_de_savon" }
  ],
  dielectric_heating: [
    { label: "Pertes diélectriques", url: "https://fr.wikipedia.org/wiki/Pertes_di%C3%A9lectriques" },
    { label: "Four à micro-ondes", url: "https://fr.wikipedia.org/wiki/Four_%C3%A0_micro-ondes" },
    { label: "Cage de Faraday", url: "https://fr.wikipedia.org/wiki/Cage_de_Faraday" }
  ],
  electromagnetic_induction: [
    { label: "Induction électromagnétique", url: "https://fr.wikipedia.org/wiki/Induction_%C3%A9lectromagn%C3%A9tique" },
    { label: "Courant de Foucault", url: "https://fr.wikipedia.org/wiki/Courant_de_Foucault" },
    { label: "Effet de peau", url: "https://fr.wikipedia.org/wiki/Effet_de_peau" }
  ],
  atmospheric_pressure: [
    { label: "Pression atmosphérique", url: "https://fr.wikipedia.org/wiki/Pression_atmosph%C3%A9rique" },
    { label: "Équilibre hydrostatique", url: "https://fr.wikipedia.org/wiki/%C3%89quilibre_hydrostatique" }
  ],
  joule_heating_radiation: [
    { label: "Effet Joule", url: "https://fr.wikipedia.org/wiki/Effet_Joule" },
    { label: "Loi de Stefan-Boltzmann", url: "https://fr.wikipedia.org/wiki/Loi_de_Stefan-Boltzmann" },
    { label: "Loi de Planck", url: "https://fr.wikipedia.org/wiki/Loi_de_Planck" }
  ],
  lcd_polarization: [
    { label: "Polarisation (optique)", url: "https://fr.wikipedia.org/wiki/Polarisation_(optique)" },
    { label: "Loi de Malus", url: "https://fr.wikipedia.org/wiki/Loi_de_Malus" },
    { label: "Écran à cristaux liquides", url: "https://fr.wikipedia.org/wiki/%C3%89cran_%C3%A0_cristaux_liquides" }
  ],
  aerodynamic_lift: [
    { label: "Portance (mécanique des fluides)", url: "https://fr.wikipedia.org/wiki/Portance_(m%C3%A9canique_des_fluides)" },
    { label: "Théorème de Kutta-Jukowski", url: "https://fr.wikipedia.org/wiki/Th%C3%A9or%C3%A8me_de_Kutta-Jukowski" }
  ]
};

export function wikipediaLinksForMechanism(mechanismId: string): WikipediaDeepenLink[] {
  return MECHANISM_WIKIPEDIA_LINKS[mechanismId] ?? [];
}
