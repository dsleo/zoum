# Mobile lesson UI follow-up review

Reviewed the production mobile view for both microwave experiences and the refrigerator. The same cleanup is applied across object lessons.

## Changes

- Removed repeated distance/safety warnings, the camera-measurement disclaimer, per-object caution accordions and draft review status from lesson cards. Task-specific safety remains with practical activities where it affects the steps.
- Removed the technical references accordion and source lists from reader cards. Claim sources remain in the content/review data; activities no longer display source URLs inside the lesson.
- Replaced nested reference and myth chevrons with a visible, single “Idée reçue” note and direct related-topic/object pills. Moved “Autres découvertes de cet objet” to the bottom.
- Removed the redundant age selector and adult-depth dropdown. The age selected at the top controls learner content and optional technical depth.
- Added a first-screen **Duo / Enfant** choice. Duo opens adult preparation first; Enfant starts with the concise explanation and optional Socratic response reveal.
- Matched the numbered stage markers and replaced “Écouter” with an accessible speaker/stop icon.
- Removed the duplicate top map control; the map stays in the camera dock.
- Added KaTeX-rendered inline/display mathematics, including long equations that scroll within the card.
- Improved local speech voice selection by preferring installed French voices marked Enhanced, Natural, Neural or Siri and keeping narration on-device. Modern neural cloud voices can sound more natural, but would upload the text and require a service/account or app backend; this app currently promises local processing, so cloud synthesis is not silently introduced.

## Visual review notes

The microwave adult stage reads as one core statement, an optional adult extension through the selected top age tier, then the diagram. The child stage has one short script and one concrete invitation. The refrigerator exposes its common misconception directly and keeps heat-pump and air-conditioner links as compact pills. The diagram no longer competes with explanatory disclaimers or duplicated narration controls.

## Validation

The production build and TypeScript check passed. I inspected the updated mobile microwave and refrigerator cards at 390 × 844. No automated test suite was run for this follow-up.
