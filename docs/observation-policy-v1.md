# Camera and shared learning policy

Updated 9 December 2026 after audit remediation. This file describes current software behavior and outstanding release evidence.

## Learning together

A child and an adult should both learn something. Show one age-adapted idea immediately, followed by an optional question to discuss and an optional **À deux** companion section with an adult insight, conversation prompt and listening guide. An adult is a learning partner, not an examiner. See [shared-learning.md](shared-learning.md).

All 37 objects and 45 object/state lessons remain in demo mode, across five age tiers. Each has an introductory minimum age of five; original mechanism minimum ages remain knowledge metadata. Selecting advanced depth is explicit. No question about an unobserved state blocks the explanation.

## Camera claims

1. Recognizing an object opens a lesson about what that object can teach. It does not prove that the object is powered, hot, cooling, boiling, or otherwise in a transient state.
2. Use general or conditional wording. Multiple lessons are chosen by a stable default and visible topic controls, not image-state ranking.
3. The current EfficientDet label file supports 14 continuous mappings. Kettle and pan aliases are not in that model. All 37 objects retain explicit tap-to-scan, including sky; those paths require real-image validation.
4. A broad detector label such as “oven”, “bowl” or “bottle” is not proof of induction technology, contents or material. Show a broad detection label and ask the family to confirm the object type before the more specific lesson.
5. Keep the sky pixel heuristic disabled. Do not treat sky, kettle or pan as live-trackable by the current detector. Freeze tap-only image regions for explanation.
6. Track actual object instances rather than reusing the first object of the same class. Unsupported labels and insufficient matches abstain.

## Search and eligibility

Search is another route to an exact object/topic lesson. It indexes French names and synonyms with accent normalization. It must preserve the matched object rather than open the mechanism's first observable. All entry points use the same experience admission rule; age/corpus changes dismiss an open lesson before rechecking eligibility.

Demo mode clearly marks drafts and retains the complete catalog as requested. Reviewed mode requires reviewed mechanisms, current localized experience approval, reviewed illustration metadata and build checks; the empty reviewed corpus currently blocks a reviewed release. No draft is implicitly admitted because it is mapped or bundled.

## Safety and illustrations

Display concise object-specific safety guidance. Never ask a child to activate, open, service, taste or touch a hazardous appliance for a lesson. Never imply that a plate or induction surface stays cool. A photograph does not establish temperature.

AR remains user-activated, box-locked 2D or a standalone diagram. Label flows and hidden internals as explanatory schematics rather than live measurements. Use pins only when registered to that exact scene. Microwave and refrigerator have dedicated source scenes; other schematic artwork remains draft material. Scientific and age-fit review is still required for every experience.

## Evidence still required

Before a family-facing reviewed release, validate each capture path on representative images and devices, obtain human scientific/artwork review, observe parent-child understanding, test assistive technology, and record performance, storage/eviction and real offline results. A build or unit test cannot establish those outcomes.
