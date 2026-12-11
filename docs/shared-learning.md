# Learning together

The app serves a child and an accompanying adult. Both should leave with a new idea. The adult is a learning partner, not an examiner expected to know the answer.

Every object lesson follows the same sequence:

1. **Pour vous**: one key idea and a short adult explanation. Reading never blocks the next step.
2. **Avec l’enfant** (or **Explorer ensemble** for Lycée/Fac): words adapted to the chosen tier, a concrete invitation and optional guidance for responding to an explanation.
3. An optional practical follow-up: observe, experiment or construct a model. Conditions, materials when needed, steps, interpretation, limits, safety and sources are explicit. The family can finish without doing it.

Technical knowledge, mathematical depth, myths, sources and graph links remain optional references. The adult's depth setting is independent of the learner's age. Diagrams remain explanatory models; camera recognition does not measure hidden physics. The old **À deux** companion, generic question reveal and duplicate fact panels have been removed. See [the implementation and validation notes](adult-first-implementation.md).

All 37 objects and 45 object/state experiences remain in the demonstration catalog, with five age tiers. A simple lesson starts at age five; the mechanism's original minimum age is retained as knowledge metadata, rather than silently excluding a newly authored introduction. All five sharing tiers remain explicit; optional technical depth is available separately.

`i18n/experiences.fr.yaml` is the source for localized object-specific text, adult preparation, sharing materials, practical activities, safety, claim sources, artwork selection and semantic pins. `mechanisms/*.yaml` remains the reusable physics graph. The generated JSON and SVGs remain outputs.

No draft has been promoted to human-reviewed content. Demo mode clearly discloses this. A reviewed build uses `VITE_CONTENT_MODE=reviewed`, requires an admitted experience, and filters every route through the same admission rule. Admission includes all five scripts, adult guidance, safety, localized content, and illustration metadata in the content hash. A qualified human must review scientific accuracy, developmental fit and original artwork before that status changes.

The next validation should observe parent-child pairs: whether both learn something, whether the adult's prompt helps the child explain a causal idea, whether either person mistakes a schematic for a measurement, and whether families recover from a wrong object gracefully. Device recognition, accessibility with assistive technology, and learning outcomes remain separate checks.
