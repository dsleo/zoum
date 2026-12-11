# Phenomenon source catalog

`phenomenon-source-catalog.csv` inventories the current 19 mechanisms and 45 object/state pairs in `mechanisms/*.yaml`. Each row points to a source that can ground an explanation and a visual reference. The existing five-tier explanations remain marked `ai_draft`; the catalog is a research index, not approval of those scripts. The source text itself is not copied into the catalog.

## Recommended source stack

- **Ages 5–7:** start with a visible, safe everyday observation and one causal action. Use the row's references as fact-check material, not as child-facing copy. The existing knowledge base has no consistently age-tested source for every mechanism at this age; new wording needs human review and testing with children.
- **Ages 8–10:** build on the same visible event, then introduce one invisible cause at a time (air pressure, heat transfer, light path). Lou Bloomfield's *How Things Work: The Physics of Everyday Life* is a strong everyday-phenomena text to consult; his author site also offers *How Everything Works* resources. These are copyrighted; cite/consult them, but do not reproduce prose or illustrations without permission.
- **Ages 11–13:** explain the causal sequence and introduce accurate terms. OpenStax College Physics is conceptually clear but its full algebra-based text is above much of this age band; adapt selectively and review for comprehension.
- **High school:** use OpenStax College Physics 2e section links in the CSV as the shared conceptual/quantitative spine. It provides examples, misconception alerts, take-home investigations, and diagrams.
- **Undergraduate:** deepen with OpenStax University Physics and, selectively, *The Feynman Lectures on Physics* (Caltech's official online edition). Feynman is excellent for conceptual depth, but it is a lecture-text reference for university students, not a beginner script or universal source for consumer-device details.

The age columns in the CSV describe how to use the linked source at each tier, not a claim that the linked source is written for that reading age. Each object/state row points to its mechanism YAML file, where the five current explanation drafts (ages 5–7, 8–10, 11–13, high school, undergraduate) live. The best low-dependence product flow is: stable source citations and checked factual notes → human-approved explanation variants by age → generated text limited to selecting/rephrasing approved material. Avoid asking an LLM to invent the mechanism from a detected object label.

## Visual reference and rights

- The selected OpenStax **College Physics 2e** pages often pair a mechanism diagram with a real-world phenomenon. Its current license is **CC BY-NC-SA 4.0**, not CC BY: commercial reuse/adaptation is not permitted under that license without separate permission. Its terms also prohibit feeding the content into LLM training or generative AI offerings without prior written permission. Keep the link as a human fact-check reference only; do not send its text to an LLM or reuse its prose/figures. Attribution alone does not remove the noncommercial/share-alike conditions. Review each illustration's own credit line; figures can have separate rightsholders.
- OpenStax's first edition **College Physics** has different CC BY 4.0 terms. Do not mix the two editions' license assumptions. For this catalog, citations target 2e unless noted otherwise.
- PhET HTML simulations are useful visual/interactivity references for pressure, gases, buoyancy, fields, circuits, waves, and optics. PhET currently identifies the regular HTML simulations as **CC BY-NC 4.0**. Treat them as inspect-and-learn references only in a commercial product unless separately licensed; a screenshot or redraw closely derived from a sim can still raise reuse questions.
- NASA/NWS government pages can offer accessible explanations and compelling diagrams, but verify the exact asset credit/rights before copying or adapting it. A government host does not automatically make every embedded image public domain.
- For production AR, use sources to verify causal relationships, then draw original object-conforming visuals for the app. Avoid lifting textbook diagrams or treating an illustrative diagram as a live measurement of what's physically happening in the scanned object.

## Reference set

- [OpenStax College Physics 2e](https://openstax.org/books/college-physics-2e/pages/preface) — free, peer-reviewed introductory text, but CC BY-NC-SA 4.0. Recommended as a stable factual backbone from high school upward.
- [OpenStax College Physics (first edition)](https://openstax.org/books/college-physics/pages/preface) — CC BY 4.0, but older edition. Check errata/currentness and each figure's credit before use.
- [The Feynman Lectures on Physics, Vol. I contents](https://www.feynmanlectures.caltech.edu/I_toc.html) — official Caltech online edition; useful selective undergrad reference for waves, optics, heat, gas theory and molecular motion.
- [How Things Work, 6th edition, Wiley](https://www.wiley.com/en-us/shop/general-physics/how-things-work-the-physics-of-everyday-life-6th-edition-p-9781119188544) — strong everyday-device framing and animations; commercial copyright, so consult and cite rather than reuse.
- [How Everything Works, Lou Bloomfield](https://howeverythingworks.org/books-by-lou-bloomfield/) — everyday-science resource by the same author; helpful for nontechnical analogies and demonstrations, but not a complete source for every current ontology item.
- [PhET licensing](https://phet.colorado.edu/en/licensing) — check current simulation-specific terms and required attribution before any product embedding or reuse.
- [NGSS performance expectations](https://www.nextgenscience.org/) — useful for developmental scope and prerequisite sequencing, not a primary explanation source or source of child-tested copy.

## Gaps in the current content

1. Every YAML source list should be reviewed against this catalog: several entries have no URL, and `audit.status` is currently `ai_draft` rather than expert-reviewed.
2. The ontology has excellent everyday hooks but unevenly observed state specificity: some objects are only detectable as a class while their mechanism state (e.g. active boiling, glowing coils, warm handle, blowing cold air) cannot be inferred from appearance alone. The content should say what is actually observed and ask the user to confirm transient states.
3. Some existing scripts encode simplifications that need review. The CSV calls out concrete examples: lift wording, suction/pressure, kettle mist vs vapor, conduction vs temperature, CD diffraction, and microwave-food heating.
4. There is no single strong, age-tested, openly reusable visual library covering all 19 mechanisms. Current best-fit is source-specific trusted diagrams plus original app-created illustrations, with expert review and per-image rights checks.

## Public-web alternatives to book-only citations

The companion `phenomenon-reference-audit.csv` now lists a directly reachable public-web reference for each of the 19 mechanisms where a suitable source was found. The alternatives include university teaching demonstrations, science education pages, government agencies, professor-authored explainers, and classroom resources. They supplement the existing book citations; they do not prove every object-specific sentence or make the five age-tier scripts approved.

Some sources are designed for teachers or older students (the age label is recorded in the source name where the source states one). They are fact-check and visual-planning references, not copy for ages 5–7. “Available on the web” also does not mean “licensed for reuse”: check each image, video, simulation, and page license before using it in the app. In particular, TU Delft's ShowingPhysics resource is CC BY-NC 4.0, so its illustrations or activities should not be reproduced in a commercial product without permission.
