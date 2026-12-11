#!/usr/bin/env python3
"""Build a static review page and a mechanism-level reference audit."""
from __future__ import annotations

import csv
import html
import json
import re
from pathlib import Path
import yaml

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "docs/phenomenon-source-catalog.csv"
NODES = ROOT / "dist/all.json"
OUT = ROOT / "docs/phenomenon-card-review.html"
AUDIT = ROOT / "docs/phenomenon-reference-audit.csv"
AGE_GUIDE = ROOT / "docs/age-reference-guide.csv"

# This audit is deliberately about support for the product's actual claims,
# rather than whether a linked page merely mentions the same broad topic.
REVIEWS = {
    "aerodynamic_lift": ("Partial", "NASA is a solid aerodynamics explainer and correctly rejects equal-transit-time reasoning, but the selected core link is broad. The cited older NASA downwash page is more precise for the air-deflection claim.", "NASA Glenn: Downwash Effects on Lift; use a simple wing + downward airflow visual. The app needs a simple wing + downward airflow cutaway."),
    "air_is_matter": ("Partial", "OpenStax supports gas particles, pressure and temperature, but its molecular model is far above ages 5–7 and is not the same as the balloon's visible expansion. NGSS 5-PS1-1 is a learning target, not a phenomenon explanation.", "Use the original balloon cutaway; pair with an adult-led balloon/bottle observation. Use particle models as adult fact-checks, not app artwork."),
    "atmospheric_pressure": ("Partial", "OpenStax 11.6 defines absolute/gauge pressure and measurement; it does not precisely teach straw drinking or suction-cup adhesion. Avoid using 'suction pulls' as the explanation.", "Exploratorium hand-on pressure demonstrations or a custom pressure-arrow sketch around a straw/suction cup. Generic fluid-pressure models do not show straw or suction-cup geometry."),
    "convection_and_buoyancy": ("Strong", "OpenStax 14.6 directly explains convection, density-driven motion and buoyancy; still adapt the explanation to each object's specific geometry.", "OpenStax convection figure is a good mechanism reference; original app cutaway should show loops in a pot or rising warm air, not generic arrows."),
    "dielectric_heating": ("Partial", "OpenStax 24.3 does cover polar molecules responding to an alternating electric field and dielectric heating. Virginia Tech adds food composition and penetration-depth caveats. Together they support the basic mechanism, but keep the child wording away from 'molecules rub' and uniform heating.", "Virginia Tech is a food-specific written explainer; use it to shape an original field-and-food diagram. Show uneven energy absorption, not uniform 'inside-out' heating."),
    "electromagnetic_induction": ("Partial", "OpenStax chapter 23 explains induction, but not the induction-cooktop object. A general induction model does not show a pan heating through eddy currents.", "PNNL's induction-cooking poster gives a direct cooktop diagram. Original visual should place the coil under the glass, field through the cooktop, and induced heating in compatible cookware."),
    "electromagnetic_waves": ("Partial", "OpenStax 24.3 supports wavelength, reflection and absorption. Caltech's radiation manual explicitly identifies the oven-door mesh; the new OWL simulator makes the wavelength/holes relationship visual, but is a simplified model, not a safety certification.", "Use the Caltech manual to check the shielding claim. The OWL simulator is the clearest size comparison found; do not state that the mesh guarantees zero leakage."),
    "heat_conduction": ("Strong", "OpenStax 14.5 directly covers conduction and the tile-versus-rug same-temperature example. Strong factual fit for the tactile comparison.", "Use the source's contact/conduction diagram as inspiration only; current custom cutaways can show faster energy flow from skin into tile."),
    "joule_heating_radiation": ("Partial", "OpenStax 20.4 supports electric power and resistance but not the exact toaster element, glow, or thermal radiation. A circuit simulator is not a heater/toaster illustration.", "Add a reliable appliance/electrical-heating explainer. Draw current through a high-resistance element, glow and radiant heat separately; dryer airflow needs a distinct convection cue."),
    "lcd_polarization": ("Partial", "OpenStax 27.8 teaches polarization but not LCD operation; the UW–Madison MRSEC page supplies the missing layer-by-layer LCD mechanism and a diagram. Its example is a segmented watch display, so adapt carefully to the scanned screen.", "UW–Madison's six-layer watch diagram is the best precise mechanism reference found; create a simpler original layer stack for the app."),
    "light_as_waves": ("Strong", "OpenStax 27.4 explicitly discusses reflective diffraction gratings and CDs. It supports the CD sheen; pond-ripple overlap remains an analogy and must be labeled as such.", "Use a magnified track-grating graphic plus a real CD sheen reference. Do not depict pond water as optical interference."),
    "light_travels_straight": ("Partial", "OpenStax 25 introduces geometric optics and straight-ray models, but the dust-visible flashlight beam is made visible by scattering. Generic lens models do not show a flashlight beam in a dusty room.", "Add Illinois Physics Van or NOAA Light Beams for the dusty beam. Show most light continuing forward and a little scattered toward the eye."),
    "magnetism_basics": ("Strong", "OpenStax 22.1 directly discusses magnets attracting iron and includes a refrigerator magnet example. The exact refrigerator door material/contact still varies by object.", "Use a field/attraction sketch; generic field models are not a fridge-door illustration."),
    "phase_change_latent_heat": ("Partial", "OpenStax 13.6 supports evaporation, boiling, condensation and humidity. It does not by itself resolve the visible kettle plume distinction for young users; white mist is droplets, water vapor is invisible.", "Use a photo/diagram of an invisible vapor region becoming visible droplets. Existing generated kettle cutaway should mark mist droplets, not draw white vapor molecules."),
    "pressure_temperature_link": ("Partial", "OpenStax 13.3 supports pressure-volume-temperature relations for gases, but pump-barrel warming also involves friction and aerosol cooling varies with formulation and expansion/evaporation.", "Gas-law particle models are general only. The original visual should split compression and expansion examples rather than imply one mechanism explains both."),
    "rayleigh_scattering": ("Strong", "NWS Why Is the Sky Blue directly describes wavelength-dependent Rayleigh scattering and sunset color. It also discusses dust/water particles, which must be distinguished from molecular Rayleigh scattering.", "The NWS page has a simple labeled diagram, but the catalog's linked Winter 2021 PDF is not clearly the relevant illustration. Use NWS page image 107 only after asset-level rights review; app should draw its own sky rays."),
    "refraction_and_dispersion": ("Strong", "OpenStax 25.5 directly covers prisms and rainbows; for the straw, add a ray path into the eye and avoid implying the straw itself bends.", "OpenStax has prism/rainbow visuals; interactive ray models are useful references, not reusable stills."),
    "thin_film_interference": ("Strong", "OpenStax 27.7 directly supports thin-film interference. The selected visual link duplicates the same textbook page; it is a useful diagram, not a child-facing asset.", "ACS Secret Science of Bubbles has a clear age-accessible bubble-color diagram; check the ACS image rights before reuse. Original app visual should prioritize shifting colors and thin-film layers."),
    "vapor_compression_cycle": ("Strong", "OpenStax 15.5 directly covers refrigerators and heat pumps. For a household fridge, make clear heat is moved from inside to the room and compressor work is involved.", "OpenStax refrigerator/heat-pump schematic is a strong mechanism reference; an original simplified four-step loop is best for the app."),
}

# Visual links are references to inspect, not assets licensed for reuse.
# In many cases the generated, object-matched app cutaway remains the best
# child-facing visual. The link documents the strongest outside model found.
VISUALS = {
    "aerodynamic_lift": ("OpenWorldLab · wind tunnel", "https://openworldlab.org/fun/wind-tunnel", "Interactive model", "Polished live flow visualization; 2D and more advanced than the child-facing app card."),
    "air_is_matter": ("Concord · gas and particle interactives", "https://mw.concord.org/nextgen/interactives/", "Interactive model collection", "Useful particle model, not an everyday balloon illustration; child-facing simplification still needed."),
    "atmospheric_pressure": ("Concord · gas-law interactives", "https://mw.concord.org/nextgen/interactives/", "Interactive model collection", "Shows gas pressure at particle scale; does not model straw or suction-cup geometry."),
    "convection_and_buoyancy": ("LearnChemE · heat-transfer simulations", "https://learncheme.com/simulations/heat-transfer/", "Interactive model collection", "Good live heat-flow models, but engineering-style rather than child-facing art."),
    "dielectric_heating": ("Original app cutaway · microwave", "../mobile/public/overlays/generated/microwave_oven__heating_food_while_plate_stays_cool.svg", "App artwork", "No modern, directly matched open visual found; keep the original object-matched cutaway."),
    "electromagnetic_induction": ("DOE Better Buildings · induction-heating schematic", "https://betterbuildingssolutioncenter.energy.gov/sites/default/files/attachments/FINAL%20Industrial%20Electrification%20Booklet.pdf#page=6", "Technical diagram", "Clear coil/eddy-current schematic, but industrial; the app cutaway should show a household cooktop and compatible pan."),
    "electromagnetic_waves": ("OpenWorldLab · microwave door mesh", "https://openworldlab.org/fun/electromagnetism/mesh-screen", "Interactive model", "Clean wave/mesh comparison with stated simplifications; visual reference only, not a safety test."),
    "heat_conduction": ("LearnChemE · heat-transfer simulations", "https://learncheme.com/simulations/heat-transfer/", "Interactive model collection", "Useful thermal fields, but not a hand/tile/rug scene; app cutaway should carry the everyday visual."),
    "joule_heating_radiation": ("UCSB Physics · nichrome heating demonstration", "https://web.physics.ucsb.edu/~lecturedemonstrations/Composer/Pages/64.21.html", "Live demonstration", "Direct real apparatus reference; app art should distinguish glowing element, radiant heat and moving air."),
    "lcd_polarization": ("UW–Madison MRSEC · liquid-crystal layer diagram", "https://education.mrsec.wisc.edu/liquid-crystals/", "Technical diagram", "Mechanism-specific, but older and more technical; simplify into a clean original layer stack."),
    "light_as_waves": ("OpenWorldLab · waves and interference", "https://openworldlab.org/fun/waves", "Interactive model", "Modern wave visualization; not a CD surface, so pair with the app's grating cutaway."),
    "light_travels_straight": ("OpenWorldLab · laser and scattering lab", "https://openworldlab.org/fun/laser-lab", "Interactive model", "Clean beam/scattering model; not a flashlight in a dusty room."),
    "magnetism_basics": ("OpenWorldLab · electromagnetism lab", "https://openworldlab.org/fun/electromagnetism", "Interactive model", "Modern field visualization; app art still needs the actual magnet and fridge surface."),
    "phase_change_latent_heat": ("Concord · phase-change interactives", "https://mw.concord.org/nextgen/interactives/", "Interactive model collection", "Particle-state model; use a separate real plume image to distinguish invisible vapor from visible droplets."),
    "pressure_temperature_link": ("Concord · gas-law interactives", "https://mw.concord.org/nextgen/interactives/", "Interactive model collection", "Good for gas relationships; separate the pump and aerosol mechanisms in the app artwork."),
    "rayleigh_scattering": ("National Weather Service · Why Is the Sky Blue?", "https://www.weather.gov/fgz/SkyBlue", "Illustrated explainer", "Directly relevant science, but not a modern art direction reference; retain the app's own sky-ray illustration."),
    "refraction_and_dispersion": ("OpenWorldLab · laser lab / prism spectrum", "https://openworldlab.org/fun/laser-lab", "Interactive model", "Crisp ray/prism visualization; the app still needs separate straw and rainbow object scenes."),
    "thin_film_interference": ("American Chemical Society · bubble-color diagram", "https://www.acs.org/education/whatischemistry/adventures-in-chemistry/secret-science-stuff/bubbles.html", "Illustrated explainer", "Clear, colorful, age-accessible diagram; check the image's reuse rights before copying."),
    "vapor_compression_cycle": ("LearnChemE · refrigeration-cycle simulation", "https://learncheme.com/quiz-yourself/interactive-self-study-modules/refrigeration-cycle/refrigeration-cycle-introduction/", "Interactive model", "Strong live cycle diagram, but technical; app art should simplify the four parts and heat direction."),
}

SUPPLEMENTS = {
    "aerodynamic_lift": ("NASA downwash diagram", "https://www.grc.nasa.gov/WWW/K-12/VirtualAero/BottleRocket/airplane/downwash.html"),
    "air_is_matter": ("TU Delft: weighing air with balloons (ages 10–12)", "https://interactivetextbooks.tudelft.nl/showthephysics/demos/demo30/demo30.html"),
    "atmospheric_pressure": ("Harvard Project Zero: air pressure & straw", "https://pz.harvard.edu/sites/default/files/AirPressureModule.pdf"),
    "convection_and_buoyancy": ("Physics Classroom: heat-transfer methods", "https://www.physicsclassroom.com/class/thermalP/Lesson-1/Methods-of-Heat-Transfer"),
    "dielectric_heating": ("Virginia Tech microwave food processing", "https://www.pubs.ext.vt.edu/content/pubs_ext_vt_edu/en/FST/FST-324/FST-324.html"),
    "electromagnetic_induction": ("DOE: induction cooking", "https://www.energy.gov/articles/making-switch-induction-stoves-or-cooktops"),
    "electromagnetic_waves": ("Caltech radiation manual: microwave door mesh", "https://safety.caltech.edu/documents/17971/Non-Ionizing_Radiation_Manual.pdf"),
    "heat_conduction": ("Physics Classroom: heat-transfer methods", "https://www.physicsclassroom.com/class/thermalP/Lesson-1/Methods-of-Heat-Transfer"),
    "joule_heating_radiation": ("UCSB Physics: nichrome heat-coil demo", "https://web.physics.ucsb.edu/~lecturedemonstrations/Composer/Pages/64.21.html"),
    "lcd_polarization": ("UW–Madison LCD layer diagram", "https://education.mrsec.wisc.edu/liquid-crystals/"),
    "light_travels_straight": ("NOAA Light Beams activity", "https://psl.noaa.gov/outreach/education/activities/light_beams.html"),
    "light_as_waves": ("University of Sydney: CD diffraction activity", "https://www.physics.usyd.edu.au/super/physics_tut/volume3/waveact.pdf"),
    "magnetism_basics": ("Physics Classroom: magnetism", "https://www.physicsclassroom.com/class/Magnetic-Fields-and-Electromagnetism"),
    "phase_change_latent_heat": ("TU Delft: kettle vapor vs visible droplets (ages 12–14)", "https://interactivetextbooks.tudelft.nl/showthephysics/demos/demo09/demo09.html"),
    "pressure_temperature_link": ("Harvard Physics: adiabatic bicycle-pump demo", "https://sciencedemonstrations.fas.harvard.edu/presentations/adiabatic-heating"),
    "rayleigh_scattering": ("National Weather Service: Why Is the Sky Blue?", "https://www.weather.gov/fgz/SkyBlue"),
    "refraction_and_dispersion": ("Physics Classroom: cause of refraction", "https://www.physicsclassroom.com/class/refrn/Lesson-1/The-Cause-of-Refraction"),
    "thin_film_interference": ("ACS bubble-color illustration", "https://www.acs.org/education/whatischemistry/adventures-in-chemistry/secret-science-stuff/bubbles.html"),
    "vapor_compression_cycle": ("NIST refrigeration-cycle diagram", "https://www.nist.gov/image-22753"),
}

AGE_ROWS = [
    ("5–7", "Child-facing", "Exploratorium teacher-checked activities; ACS Adventures in Chemistry / Inquiry in Action", "Use one thing the child can see, one simple cause, and a safe observation. No single direct, age-tested source covers all 19 mechanisms; these are adult-facilitated resources, not approved app scripts.", "https://annex.exploratorium.edu/wsw/progress_snacks/snackintro.html", "https://www.acs.org/education/whatischemistry/adventures-in-chemistry.html", "Age fit is activity/family-resource based, not demonstrated comprehension for every 5–7-year-old."),
    ("8–10", "Child-facing + adult review", "NASA STEM for Kids; Exploratorium activities; ACS K–8 resources", "Introduce one invisible cause at a time; favor diagrams and guided activities. NASA pages are topic-specific, so verify their intended grade range per item.", "https://www.nasa.gov/learning-resources/for-kids-and-students/", "https://www.acs.org/education/elementary-middle-school.html", "Collections span multiple ages; choose the specific lesson/page by its stated grade level."),
    ("11–13", "Bridge / middle school", "NGSS middle-school performance expectations; PhET with an adult/teacher", "NGSS specifies expected learning, not complete explanations. PhET is interactive and conceptually useful, but its current regular sims license is noncommercial only.", "https://www.nextgenscience.org/", "https://phet.colorado.edu/en/licensing", "NGSS grade bands align; PhET is a model, not child-facing explanation text."),
    ("High school", "Fact-check / deeper explanation", "OpenStax College Physics (prefer the first edition for reuse checks); College Physics 2e for reference only", "Use relevant sections and diagrams with a teacher/editor. College Physics 2e is CC BY-NC-SA 4.0, so do not assume commercial reuse rights.", "https://openstax.org/books/college-physics/pages/preface", "https://openstax.org/books/college-physics-2e/pages/preface", "College Physics 2e is algebra-based; adapt conceptual sections and do not assume its figures are commercially reusable."),
    ("Undergraduate", "Technical review", "OpenStax University Physics; Feynman Lectures on Physics (selectively)", "Use for deeper mechanisms and derivations, not as beginner copy. Device-specific claims still need a device or engineering source.", "https://openstax.org/subjects/science", "https://www.feynmanlectures.caltech.edu/I_toc.html", "Both are advanced references; the official Feynman site returned 403 in the automated link check, though the official URL remains the intended source."),
]


def slug(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", value.lower()).strip("_")


def write_audits(rows):
    by_mechanism = {}
    for row in rows:
        by_mechanism.setdefault(row["mechanism_id"], row)
    with AUDIT.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["mechanism_id", "mechanism_title", "catalog_core_reference", "reference_coverage_review_core_plus_supplement", "what_it_supports_or_does_not", "visual_reference", "visual_url", "visual_source_type", "visual_reference_review", "recommended_visual_direction", "supplementary_reference", "supplementary_url", "existing_yaml_references", "yaml_reference_check", "related_objects"])
        for mid, row in by_mechanism.items():
            verdict, exact, _ = REVIEWS[mid]
            visual_title, visual_url, visual_type, visual_fit = VISUALS[mid]
            objects = "; ".join(sorted({r["object_id"] for r in rows if r["mechanism_id"] == mid}))
            supplement = SUPPLEMENTS.get(mid, ("", ""))
            source_doc = yaml.safe_load((ROOT / row["existing_explanation_record"]).read_text(encoding="utf-8"))
            refs = []
            has_unlinked_book = False
            for source in source_doc.get("audit", {}).get("sources", []):
                title = source.get("title", "Untitled")
                locator = source.get("locator", "")
                url = source.get("url", "")
                refs.append(" — ".join(x for x in [title, locator, url] if x))
                has_unlinked_book = has_unlinked_book or (not url and any(x in title.lower() for x in ["how things work", "flying circus", "thermodynamics"]))
            ref_check = "Existing catalog URL targets checked; exact support assessed in this row. Supplementary public-web reference is listed separately."
            if has_unlinked_book:
                ref_check += " Book title/chapter locators are copied from YAML but not independently checked against the cited edition/page."
            if any("ngss" in source.get("title", "").lower() for source in source_doc.get("audit", {}).get("sources", [])):
                ref_check += " NGSS entries are learning standards, not explanatory sources."
            w.writerow([mid, row["mechanism_title"], row["recommended_core_explanation_source"], verdict, exact, visual_title, visual_url, visual_type, visual_fit, visual_fit, supplement[0], supplement[1], " || ".join(refs), ref_check, objects])
    with AGE_GUIDE.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["age_band", "use", "recommended_source_stack", "how_to_use", "source_1", "source_2", "age_fit_caveat"])
        w.writerows(AGE_ROWS)


def main():
    rows = list(csv.DictReader(CATALOG.open(encoding="utf-8")))
    nodes = json.loads(NODES.read_text(encoding="utf-8"))["nodes"]
    node_map = {n["id"]: n for n in nodes}
    write_audits(rows)
    cards = []
    for row in rows:
        node = node_map.get(row["mechanism_id"], {})
        obs = next((o for o in node.get("observables", []) if o.get("object") == row["object_id"] and o.get("state") == row["observable_state"]), {})
        asset = f"../mobile/public/overlays/generated/{slug(row['object_id'])}__{slug(row['observable_state'])}.svg"
        verdict, exact, _ = REVIEWS[row["mechanism_id"]]
        visual_title, visual_url, visual_type, visual_fit = VISUALS[row["mechanism_id"]]
        cards.append({
            "object": row["object_id"].replace("_", " "), "objectId": row["object_id"], "state": row["observable_state"].replace("_", " "),
            "mechanism": node.get("title", row["mechanism_title"]), "mechanismId": row["mechanism_id"], "age": node.get("min_age", row["mechanism_min_age"]),
            "cue": obs.get("visual_cue", ""), "copy": node.get("explanations", {}), "asset": asset,
            "core": row["recommended_core_explanation_source"], "visual": visual_url, "visualTitle": visual_title, "visualType": visual_type, "verdict": verdict,
            "audit": exact, "visualNote": visual_fit, "visualFit": visual_fit,
            "supplement": SUPPLEMENTS.get(row["mechanism_id"], ("", ""))[0], "supplementUrl": SUPPLEMENTS.get(row["mechanism_id"], ("", ""))[1],
        })
    data = json.dumps(cards, ensure_ascii=False).replace("</", "<\\/")
    OUT.write_text(HTML.replace("__CARDS__", data), encoding="utf-8")
    print(f"Wrote {OUT.relative_to(ROOT)} ({len(cards)} cards), {AUDIT.relative_to(ROOT)} and {AGE_GUIDE.relative_to(ROOT)}")


HTML = r'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Phenomenon cards · review atelier</title>
<style>
:root{--paper:#f5eddf;--card:#fffaf0;--ink:#232932;--muted:#6c6d68;--blue:#2850cf;--coral:#e6765b;--sun:#f3c64e;--green:#597a55;--line:#ded3bf;--shadow:0 12px 28px #473b2415;--round:22px}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.45 ui-rounded,"Avenir Next",Avenir,system-ui,sans-serif}
.shell{max-width:1440px;margin:auto;padding:28px clamp(16px,4vw,56px) 72px}.mast{display:flex;align-items:center;justify-content:space-between;gap:20px;margin-bottom:26px}.brand{display:flex;align-items:center;gap:12px;font-weight:800;letter-spacing:.02em}.stamp{width:42px;height:42px;border-radius:14px;background:var(--blue);color:white;display:grid;place-items:center;box-shadow:4px 4px 0 var(--sun);font-size:21px}.eyebrow{text-transform:uppercase;letter-spacing:.13em;font-size:11px;font-weight:800;color:var(--green)}
h1{font-size:clamp(34px,5.5vw,66px);letter-spacing:-.055em;line-height:.96;max-width:820px;margin:12px 0 16px}.intro{max-width:750px;color:#535750;font-size:17px}.hero{position:relative;padding:clamp(22px,4vw,44px);border-radius:30px;background:var(--card);box-shadow:var(--shadow);overflow:hidden}.hero:after{content:"";position:absolute;right:5%;top:-90px;width:210px;height:210px;border-radius:50%;background:#f3c64e55}.hero>*{position:relative;z-index:1}.metrics{display:flex;gap:10px;flex-wrap:wrap;margin-top:24px}.pill{padding:8px 13px;border:1px solid var(--line);border-radius:999px;background:#fffdf8;font-size:13px;font-weight:700}.pill strong{color:var(--blue)}
.notice{display:grid;grid-template-columns:38px 1fr;gap:12px;margin:22px 0;padding:16px 18px;border-radius:18px;background:#e8edff;border:1px solid #cbd6ff}.notice .star{font-size:24px;color:var(--blue)}.notice p{margin:0;color:#3e4969}.notice strong{color:#1f3f9f}
.controls{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:28px 0 16px}.search{flex:1 1 270px;min-width:220px;border:1px solid var(--line);border-radius:14px;padding:13px 15px;background:#fffaf0;color:var(--ink);font:inherit}.select{border:1px solid var(--line);border-radius:14px;padding:12px 14px;background:#fffaf0;color:var(--ink);font:inherit}.count{margin-left:auto;font-size:13px;color:var(--muted);font-weight:700}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,360px),1fr));gap:18px}.card{background:var(--card);border:1px solid #e8dfd0;border-radius:var(--round);box-shadow:var(--shadow);overflow:hidden;display:flex;flex-direction:column}.art{height:240px;background:#f8f2e7;position:relative;display:grid;place-items:center;border-bottom:1px solid var(--line);overflow:hidden}.art img{width:100%;height:100%;object-fit:contain;padding:8px}.art .tag{position:absolute;left:14px;top:14px;background:var(--blue);color:white;padding:6px 10px;border-radius:999px;font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase}.art .index{position:absolute;right:14px;top:14px;background:#fffaf0dd;border:1px solid var(--line);border-radius:999px;padding:5px 9px;font-size:11px;font-weight:800}.body{padding:18px 19px 20px;display:flex;flex-direction:column;gap:12px;flex:1}.objline{display:flex;align-items:center;justify-content:space-between;gap:8px}.obj{font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);font-weight:850}.age{white-space:nowrap;background:#f7e5df;color:#9b4537;border-radius:999px;padding:5px 9px;font-size:11px;font-weight:800}.title{font-size:21px;letter-spacing:-.02em;line-height:1.1;margin:0}.cue{font-size:13px;color:#69695f;margin:0}.copy{font-size:17px;line-height:1.4;margin:0;padding:14px 15px;background:#fff3d4;border-radius:15px;border-left:4px solid var(--sun)}.age-tabs{display:flex;gap:6px;flex-wrap:wrap}.age-tabs button{border:1px solid var(--line);background:#fffaf0;border-radius:99px;padding:6px 9px;font:700 11px inherit;color:#5d5c56;cursor:pointer}.age-tabs button.active{background:var(--blue);border-color:var(--blue);color:white}.sources{margin-top:auto;border-top:1px solid var(--line);padding-top:12px;display:grid;gap:9px}.source-head{display:flex;align-items:center;gap:8px;font-size:11px;text-transform:uppercase;letter-spacing:.1em;font-weight:850}.status{border-radius:999px;padding:3px 7px;text-transform:uppercase;font-size:9px;letter-spacing:.06em}.status.strong{background:#e2eee0;color:#366239}.status.partial{background:#fff0c4;color:#785b0b}.status.gap{background:#f9ded8;color:#963c30}.source-detail{font-size:12px;color:#5f6059;margin:0}.links{display:flex;gap:8px;flex-wrap:wrap}.links a{color:var(--blue);font-size:12px;font-weight:750;text-decoration:none;border-bottom:1px solid #aebcf3}.links a:hover{color:#1739a7}.footer{margin-top:42px;border-top:1px solid var(--line);padding-top:20px;display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap;color:var(--muted);font-size:12px}.footer a{color:var(--blue)}
@media(max-width:600px){.shell{padding-top:16px}.mast{margin-bottom:16px}.art{height:210px}.count{margin-left:0;width:100%}.controls{align-items:stretch}.select{flex:1}}
</style></head>
<body><main class="shell">
<div class="mast"><div class="brand"><div class="stamp">✳</div><div><div class="eyebrow">Mechanism Atlas · content atelier</div><div>Card review</div></div></div><div class="pill">Static review · 09 Dec 2026</div></div>
<section class="hero"><div class="eyebrow">45 object moments · 19 mechanisms</div><h1>Science hiding in<br>plain sight.</h1><p class="intro">A review sheet for the phenomenon cards as they could appear in the app. Each card pairs its current child-facing explanation with the generated cutaway illustration and the source links behind it.</p><div class="metrics"><div class="pill"><strong>45</strong> object/state cards</div><div class="pill"><strong>5</strong> explanation levels</div><div class="pill"><strong>Atelier pop-up</strong> visual direction</div></div></section>
<div class="notice"><div class="star">✳</div><p><strong>Reference audit:</strong> “Strong” means the source directly supports the core mechanism; “Partial” means it needs an object-specific supplement or wording caveat; “Gap” means the current source is too broad. These are research references, not expert approval of the app copy. Current 5–7 scripts are still drafts.</p></div>
<div class="notice"><div class="star">✳</div><p><strong>Visual sources:</strong> The cards show our original cutaways as the app artwork. For more contemporary interactive models, see <a href="https://openworldlab.org/learn" target="_blank" rel="noopener">OpenWorldLab</a>; <a href="https://learncheme.com/simulations/" target="_blank" rel="noopener">LearnChemE</a> is stronger for heat and refrigeration models, and <a href="https://mw.concord.org/nextgen/interactives/" target="_blank" rel="noopener">Concord Consortium</a> for particle-scale gas and phase-change models. Links on each card identify fit and limitations. External visuals are references; check rights before reuse.</p></div>
<div class="controls"><input id="q" class="search" type="search" placeholder="Find an object or phenomenon…" aria-label="Search cards"><select id="ageFilter" class="select" aria-label="Filter by age"><option value="">All age groups</option><option value="5–7">5–7</option><option value="8–10">8–10</option><option value="11–13">11–13</option><option value="high_school">High school</option><option value="undergrad">Undergraduate</option></select><select id="qualityFilter" class="select" aria-label="Filter by source review"><option value="">All source reviews</option><option>Strong</option><option>Partial</option><option>Gap</option></select><div id="count" class="count"></div></div>
<section id="cards" class="grid" aria-live="polite"></section>
<footer class="footer"><div>Illustrations shown are the app’s original generated SVG cutaways. They are schematic, not live measurements or contour-matched AR artwork.</div><div><a href="phenomenon-reference-audit.csv">Open full 19-mechanism reference audit</a> · <a href="age-reference-guide.csv">Open age reference guide</a></div></footer>
</main><script id="cards-data" type="application/json">__CARDS__</script><script>
const cards=JSON.parse(document.querySelector('#cards-data').textContent);let selectedAge='age_5_7';const labels={age_5_7:'5–7',age_8_10:'8–10',age_11_13:'11–13',high_school:'High school',undergrad:'Undergrad'};const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function render(){const q=document.querySelector('#q').value.trim().toLowerCase(),age=document.querySelector('#ageFilter').value,quality=document.querySelector('#qualityFilter').value,ageKeys={'5–7':'age_5_7','8–10':'age_8_10','11–13':'age_11_13','high_school':'high_school','undergrad':'undergrad'};const filtered=cards.filter(c=>(!q||[c.object,c.state,c.mechanism].join(' ').toLowerCase().includes(q))&&(!quality||c.verdict===quality)&&(!age||((c.copy[ageKeys[age]]||'').length>0)));document.querySelector('#count').textContent=`Showing ${filtered.length} of ${cards.length} cards`;document.querySelector('#cards').innerHTML=filtered.map((c,i)=>{const copy=c.copy[selectedAge]||c.copy.age_5_7||'';const cls=c.verdict.toLowerCase();return `<article class="card"><div class="art"><span class="tag">${esc(c.state)}</span><span class="index">${String(cards.indexOf(c)+1).padStart(2,'0')} / 45</span><img src="${esc(c.asset)}" alt="Cutaway illustration for ${esc(c.object)}: ${esc(c.state)}" loading="lazy"></div><div class="body"><div class="objline"><div class="obj">${esc(c.object)}</div><span class="age">from age ${esc(c.age)}</span></div><h2 class="title">${esc(c.mechanism)}</h2><p class="cue">Look for: ${esc(c.cue)}</p><p class="copy">${esc(copy)}</p><div class="age-tabs" aria-label="Explanation depth">${Object.entries(labels).map(([k,v])=>`<button data-age="${k}" class="${selectedAge===k?'active':''}">${v}</button>`).join('')}</div><div class="sources"><div class="source-head">Reference check <span class="status ${cls}">${esc(c.verdict)}</span></div><p class="source-detail">${esc(c.audit)}</p><p class="source-detail"><strong>${esc(c.visualType)}:</strong> ${esc(c.visualFit)}</p><div class="links"><a href="${esc(c.core)}" target="_blank" rel="noopener">Core source ↗</a><a href="${esc(c.visual)}" target="_blank" rel="noopener">${esc(c.visualTitle)} ↗</a>${c.supplementUrl?`<a href="${esc(c.supplementUrl)}" target="_blank" rel="noopener">${esc(c.supplement)} ↗</a>`:''}</div></div></div></article>`}).join('');document.querySelectorAll('[data-age]').forEach(b=>b.onclick=()=>{selectedAge=b.dataset.age;render()})}
document.querySelector('#q').addEventListener('input',render);document.querySelector('#ageFilter').addEventListener('change',render);document.querySelector('#qualityFilter').addEventListener('change',render);render();
</script></body></html>'''

if __name__ == "__main__":
    main()
