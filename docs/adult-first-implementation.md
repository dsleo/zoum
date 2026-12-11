# Adult-first reader — 10 December 2026

The card UI/UX review’s six findings are implemented in the app, across the existing 37 objects, 45 object/state experiences and five age tiers. Camera recognition paths, exact experience identities, mechanism graph and the optional schematic AR remain available.

| Finding | Implemented change |
| --- | --- |
| Competing adult and child roles | Each experience opens with **Pour vous**, then **Avec l’enfant** (or **Explorer ensemble** for Lycée/Fac), then an optional practical stage. The first transition is always available; there is no comprehension gate. |
| Dense, bold paragraphs and meta labels | Normal-weight body text, short headings, one primary action and a scrollable reader. Deleted the phenomenon-context label, À comprendre badge and competing footer tabs. |
| Repeated introductions, answers and fact panels | Replaced the old intro/question/answer/adult-guide data with `flow`: one adult key idea/detail and one script/invitation/support per tier. Retained scientific depth under optional references. No duplicated fact/answer panels. |
| Adult facts without teaching materials | Concrete object-specific invitations and response guidance replace the generic “explain together” paragraph. Adult depth is separate from the learner’s age. |
| Unclear question reveal | Removed the answer reveal. The child stage explicitly gives words to say and an action to propose. Support for responding stays optional. Predictions precede the relevant experiment. |
| Missing practical follow-ups | Added 11 placements covering observations, experiments and a paper model, with conditions, materials when needed, 2–3 steps, expected observations, interpretation, limits, safety and public sources. Activities are optional and can be skipped. |

## Practical coverage

- Rainbow: where to look (Sun behind, illuminated droplets ahead), conditional visibility and optional full-circle explanation.
- Straw/refraction: compare before adding water, after immersion and after removal, with an incassable vessel.
- Fridge heat transfer: three paper tokens trace removed heat plus electrical work; numbers are illustrative.
- Both microwave experiences: look for the mesh from outside, only with the appliance stopped and door closed. This observes the door, not food heating or leakage.
- Spoon and tile-floor experiences: compare room-temperature metal/wood sensations; fingers cannot establish equal temperatures.
- CD: observe changing reflections under diffuse indoor lighting.
- Flashlight: predict and compare shadow size/position, using an ordinary cool LED lamp.
- Condensation: conditional droplets on a cool vessel; a negative result does not disprove condensation.
- Suction cup: an adult admits air under the edge on a tabletop support, without suspended loads.

Other experiences finish after the shared explanation. They retain their diagrams and concrete diagram-based invitations; no physical manipulation of a hazardous object is required.

## Interaction and validation

- Back navigation preserves the selected learner tier, adult depth and stage scroll position. Sources, technical explanations, myths, prerequisite/successor links and other object examples remain optional.
- Topic selection for multi-experience objects is tucked under “Autres découvertes de cet objet”.
- Narration reads the current stage and remains local-only. Diagram pin narration does not repeat the full technical introduction.
- Native selects and reference links participate in keyboard focus handling. Stage navigation focuses the new heading; tier changes retain select focus.
- The compiler enforces five sharing tiers, content budgets, complete activity structure and source URLs. Reviewed admission additionally requires activity review. All changed content remains **AI draft** and content hashes cover the new flow.

Browser checks cover all 225 experience/tier combinations, stage navigation, optional/no-activity endings, age/depth independence, image failure, narrow-screen text reflow, keyboard behavior, offline reload and actual local ONNX inference. See the accompanying tests for the exact assertions.

Human scientific/art/activity approval, real-phone recognition/thermal checks, assistive-technology testing and family usability sessions are still required. Automated checks do not establish learning effectiveness or approve the science.

## Final automated results

- Repository/content tests: **16 passed**.
- TypeScript unit tests: **36 passed**.
- Production browser suite: **7 passed**, including all 225 experience/tier combinations, a 320 px viewport with 200% text, offline reload and actual ONNX inference.
- Production build, pinned assets and `git diff --check`: passed.
- Reviewed-only admission: correctly blocked, because no experience has qualified human approval.

One intermittent offline startup failure appeared during regression. Five isolated repetitions passed; prepared content-hashed JS/CSS/font assets now use cache-first loading, and the final full browser suite passed. This is not a substitute for offline/storage testing on real phones.

The reader scripts currently contain **10–28 words**. The compiler caps them at 32 words and invitations at 24 words; optional response support and technical references stay outside the main explanation.
