# Phenomenon content model

## The unit of content

The app should publish an **experience record** for each `(object, observable state, phenomenon)` combination. A mechanism can be reused by several experiences, but the observation, questions, one-line explanation, visual mapping, age copy, and sources belong to the specific experience. This avoids showing a toaster explanation on a hair dryer just because both use a resistive wire.

Each record has two connected knowledge graphs:

1. **Everyday graph:** object → observable cue → phenomenon → explanation.
2. **Physics graph:** domain → concepts → laws/models → prerequisites.

An explicit `explained_by` edge connects the phenomenon to one or more physics concepts. A shared concept can explain several everyday phenomena. A phenomenon may use more than one physics domain.

## Required record sections

| Section | Required content |
|---|---|
| Identity | Stable ID, object, observed state, linked mechanism(s), minimum age, safety level |
| Observation | What the camera or person can actually see; what the system must not claim to observe |
| Socratic prompts | A small set of open questions, ordered from noticing to causal reasoning; reveal one at a time |
| One-line explanation | A concise, vetted answer available without opening the deeper material |
| Visual | One layered source of truth with standalone composition and AR projection settings, callout anchors, and visible-model caveats |
| Explanation ladder | Human-edited 5–7, 8–10, 11–13, high-school, and undergraduate versions |
| Mathematics | TeX source, rendered display, symbols/units, assumptions, and the level where it first appears |
| References | Claim-level sources, exact locators, source type, age fit, review state, and reuse rights |
| Graph edges | Links into the everyday graph and the physics graph; explicit prerequisite edges |

## Example record: toaster warms bread across a gap

```yaml
id: toaster_bread_warmed_by_radiation
object: toaster
observable_state: glowing_red_heating_coils
mechanisms: [joule_heating_radiation]
observation:
  visible_cue: "Nichrome elements glow while bread browns inside the slot."
  observed_facts: [glowing_element, bread_in_slot]
  inferred_state: "The app does not infer that the toaster is powered from object detection alone."
socratic_prompts:
  - "What changes first when the toaster starts?"
  - "How can the bread warm if it does not touch the glowing wire?"
  - "What part of the bread faces the wires? What do you notice there?"
one_line: "The hot nichrome wires warm the bread mainly by infrared radiation across the air gap."
visual:
  source: toaster_radiant_heating.svg
  layers: [object, cutaway, current_path, hot_element, radiant_transfer, labels]
  standalone: {composition: portrait_card, background: warm_paper}
  ar: {projection: box_locked_2d, object_shape: toaster, preserve_camera_visibility: true}
  caveat: "Schematic heat rays show a model; they are not measured camera data."
explanations:
  age_5_7: "The hot wires send invisible heat across the gap and warm the bread."
  age_8_10: "Electric current makes the thin nichrome wires hot. They send infrared heat to the bread without touching it."
  age_11_13: "Electrical resistance heats the nichrome elements. Their thermal radiation transfers energy across the air gap and browns the bread's facing surfaces."
  high_school: "The element converts electrical power to heat, $P_J=I^2R=VI$. A hot element emits thermal radiation; a gray-body approximation gives net radiative power $P_{rad}=\\epsilon\\sigma A(T^4-T_{sur}^4)$. Convection also contributes."
  undergrad: "The Joule source is $\\dot q'''=\\mathbf J\\cdot\\mathbf E$. Net radiative exchange can be modeled with surface emissivity, view factors, and spectral properties; the Stefan–Boltzmann relation is only a gray, diffuse approximation."
mathematics:
  - latex: "P_J=I^2R=VI"
    level: high_school
    meaning: "Electrical power dissipated in the element."
    assumptions: ["resistive element", "effective RMS quantities for AC"]
  - latex: "P_{rad}=\\epsilon\\sigma A(T^4-T_{sur}^4)"
    level: high_school
    meaning: "Approximate net radiation to large surroundings."
    assumptions: ["gray diffuse surface", "view factor approximately one", "not the toaster's total heat balance"]
references:
  - type: explanation
    title: "Heat Coil demonstration — UCSB Physics"
    url: "https://web.physics.ucsb.edu/~lecturedemonstrations/Composer/Pages/64.21.html"
    supports: ["nichrome resistance heating", "toaster element construction", "electrical power"]
    review: verified_locator
  - type: teaching_experiment
    title: "Simple Experiments for the Thermal and Fluid Sciences — ASEE"
    url: "https://peer.asee.org/simple-experiments-for-the-thermal-and-fluid-sciences.pdf"
    supports: ["toaster as a demonstration of radiation heat transfer"]
    review: verified_locator
  - type: video
    title: "What your toaster can teach you about the Universe — BBC Reel"
    url: "https://www.youtube.com/watch?v=S75XtHjYLr4"
    supports: ["why a hot toaster element glows orange", "thermal radiation / Planck spectrum"]
    review: visual_match_not_full_mechanism_source
graph:
  everyday: [toaster, glowing_red_heating_coils, bread_warmed_without_contact]
  explained_by: [joule_heating, thermal_radiation]
  physics: [electricity_and_magnetism, heat_and_matter, electrical_resistance, infrared_radiation]
```

## Graph reading order

```text
EVERYDAY WORLD                               PHYSICS KNOWLEDGE
Toaster                                      Electricity & Magnetism
  └─ glowing wire + browning bread             └─ current, resistance
       └─ bread warms across a gap                  └─ Joule heating: P = I²R
                    ╲                              ╱
                     └── explained by ────────────┘
                    ╱                              ╲
                   └── thermal radiation ──────────┘
                                                Heat & Matter
                                                  └─ emission / absorption
                                                     └─ Stefan–Boltzmann model
```

The experience graph answers **“What am I looking at?”** The physics graph answers **“Which ideas explain it, and what do those ideas depend on?”** The bridge makes both traversable: a child can start at the toaster; an older learner can start at radiation or Joule heating and see the everyday examples it explains.

## Product and data decisions

- Keep `mechanisms/*.yaml` for reusable mechanism knowledge and safety facts. Add a separate experience layer for object/state-specific prompts, one-line copy, links, illustration registration, and claims.
- Store math as TeX plus structured meaning and assumptions. Render it with a real math typesetter (for example KaTeX) bundled with the app; do not strip commands into approximate plain text. The current `formatScienceText()` is a lightweight token formatter and is not sufficient for equations such as fractions, vectors, or subscripts.
- Treat illustrations as layered vector scenes. The same object and phenomenon layers compose into a standalone card or an AR overlay; only the background, crop/anchor, and optional labels change.
- Store sources against the exact claims they support. A video can be an engaging visual reference without being the scientific authority for every sentence.
- The example is a prototype record, not a human-reviewed or validated content record. Apply the schema to all 45 object/state cards after agreeing on this model.
