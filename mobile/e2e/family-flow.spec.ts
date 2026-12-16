import { test, expect } from '@playwright/test';

test('adult brief leads to age-specific sharing, Duo-only Atelier à deux, and preserves Atlas back-stack', async ({ page }) => {
  await page.goto('/');
  // Clean Home copy & CTAs: "Zoum", no "ensemble", "Explore le monde", "Découvertes" (no count), zero "Photo" CTA
  await expect(page.locator('#launch-title')).toHaveText('Zoum');
  await expect(page.locator('#launch-copy')).toHaveText('Pointe un objet du quotidien et découvre comment il fonctionne !');
  await expect(page.locator('#btn-start-camera-label')).toHaveText('Explore le monde');
  await expect(page.locator('#btn-home-atlas')).toContainText('Découvertes');
  await expect(page.locator('#btn-home-atlas')).not.toContainText('40');
  await expect(page.locator('[data-photo-picker]')).toHaveCount(0);
  // Consistent top bar: Découvertes on top-left, Profile chip on top-right (matching viewfinder HUD)
  const topBarOrder = await page.evaluate(() => ({
    atlasLeft: document.getElementById('btn-home-atlas')!.getBoundingClientRect().left,
    profileLeft: document.getElementById('btn-home-profile')!.getBoundingClientRect().left,
  }));
  expect(topBarOrder.atlasLeft).toBeLessThan(topBarOrder.profileLeft);

  // Set age 5–7 from Home unified Profile sheet (clean: vertically centered, no offline row, no age summary, no X-Ray toggle)
  await page.locator('#btn-home-profile').click();
  await expect(page.locator('#settings-age-summary')).toHaveCount(0);
  await expect(page.locator('#btn-sfx-toggle')).toHaveCount(0);
  await expect(page.locator('#btn-prepare-offline')).toHaveCount(0);
  await expect(page.locator('#settings-corpus-row')).toBeHidden();
  const modalCenterDelta = await page.evaluate(() => {
    const r = document.getElementById('settings-sheet')!.getBoundingClientRect();
    return Math.abs((r.top + r.height / 2) - window.innerHeight / 2);
  });
  expect(modalCenterDelta).toBeLessThan(8);
  await page.locator('#settings-age-pills [data-age-idx="0"]').click();
  await page.locator('#btn-close-settings').click();
  await page.locator('#btn-home-atlas').click();
  // Pure Carousel Atlas: 4 domain maps on top, external pager below, veiled objects waiting to be unlocked (no mission strip pills)
  await expect(page.locator('#atlas-carousel .atlas-island-slide')).toHaveCount(4);
  await expect(page.locator('#atlas-missions-strip')).toHaveCount(0);
  await expect(page.locator('.atlas-mission-pill')).toHaveCount(0);
  await expect(page.locator('[data-atlas-object]')).toHaveCount(40);
  await expect(page.locator('[data-atlas-object="refrigerator"]')).toHaveAttribute('data-unlocked', 'false');
  await expect(page.locator('.atlas-island-sub')).toHaveCount(0);
  await expect(page.locator('#atlas-view-toggle')).toHaveCount(0);
  await expect(page.locator('#map-domain-filters')).toHaveCount(0);
  await expect(page.locator('#map-show-all-ages')).toHaveCount(0);
  await expect(page.locator('.search-label')).toHaveCount(0);
  const atlasOrder = await page.evaluate(() => ({
    mapTop: document.getElementById('map-sheet-body')!.getBoundingClientRect().top,
    pagerTop: document.getElementById('atlas-pager')!.getBoundingClientRect().top,
  }));
  expect(atlasOrder.mapTop).toBeLessThan(atlasOrder.pagerTop);
  // Tapping an undiscovered object opens the Exploration Mission modal with Escape/Demo/Peek paths
  await page.locator('[data-atlas-object="refrigerator"]').click();
  await expect(page.locator('#atlas-mission-modal')).toBeVisible();
  await expect(page.locator('#btn-mission-demo')).toBeVisible();
  await page.locator('#btn-close-mission-modal').click();
  await expect(page.locator('#atlas-mission-modal')).toBeHidden();
  // External carousel arrows navigate between domain maps cleanly
  await page.locator('#btn-atlas-next').click();
  await expect(page.locator('.atlas-pager-dot[data-domain="light_and_optics"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#btn-atlas-prev').click();
  await expect(page.locator('.atlas-pager-dot[data-domain="heat_and_matter"]')).toHaveAttribute('aria-pressed', 'true');

  await page.locator('#map-search-input').fill('frigo');
  await expect(page.locator('[data-experience]')).toHaveCount(3);
  await page.locator('[data-experience="refrigerator__warm_rear_panel"]').click();
  await expect(page.locator('#lesson-reader')).toHaveAttribute('data-stage', 'adult');
  await expect(page.locator('#btn-sheet-back')).toBeVisible();
  await expect(page.locator('#sheet-back-label')).toHaveText('Découvertes');
  await expect(page.locator('.lesson-lead')).toContainText('frigo');
  await expect(page.locator('#lesson-next')).toHaveText('Avec l’enfant →');

  // Decluttered sheet: no flag/expand/top-switcher/progress/related pills; contextual audio & picker footer instead
  await expect(page.locator('#btn-wrong-object')).toHaveCount(0);
  await expect(page.locator('#btn-expand-sheet')).toHaveCount(0);
  await expect(page.locator('#card-switcher')).toHaveCount(0);
  await expect(page.locator('.stage-progress')).toHaveCount(0);
  await expect(page.locator('.lesson-related')).toHaveCount(0);
  await expect(page.locator('[data-speak-section="key_idea"]')).toBeVisible();
  await expect(page.locator('[data-speak-section="adult_detail"]')).toBeVisible();
  await expect(page.locator('#card-caption-bar')).toBeVisible();

  // Decluttered sheet: no inline other-questions clutter; object pill is horizontally centered
  await expect(page.locator('#btn-other-questions')).toHaveCount(0);
  await expect(page.locator('#btn-next-secret')).toHaveCount(0);
  const pillCenterDelta = await page.evaluate(() => {
    const bar = document.querySelector('.sheet-chrome-actions')!.getBoundingClientRect();
    const pill = document.getElementById('sheet-object-pill')!.getBoundingClientRect();
    return Math.abs((pill.left + pill.width / 2) - (bar.left + bar.width / 2));
  });
  expect(pillCenterDelta).toBeLessThan(8);

  // Switch to Fac tier via sheet profile button without losing the open lesson, verify KaTeX Approfondir
  await page.locator('#btn-sheet-profile').click();
  await page.locator('#settings-age-pills [data-age-idx="4"]').click();
  await page.locator('#btn-close-settings').click();
  await expect(page.locator('#inspector-sheet')).toBeVisible();
  await expect(page.locator('#sheet-profile-label')).toHaveText('Fac');
  await page.locator('.lesson-deepen > summary').click();
  await expect(page.locator('.lesson-key-vars')).toBeVisible();
  await expect(page.locator('.lesson-key-var-item')).toHaveCount(3);
  await expect(page.locator('.lesson-key-vars-limit')).toBeVisible();
  await expect(page.locator('.lesson-math .katex-pending')).toHaveCount(0);
  await expect(page.locator('.lesson-math')).toContainText('Carnot');
  await expect(page.locator('.lesson-math .katex-error')).toHaveCount(0);

  // Navigate through Stage 2 (still at Fac tier) and switch in-place to 8–10 via sheet profile
  await page.locator('#lesson-next').click();
  await expect(page.locator('#lesson-heading')).toBeFocused();
  await expect(page.locator('#lesson-reader')).toHaveAttribute('data-stage', 'sharing');
  await expect(page.locator('[data-speak-section="script"]')).toBeVisible();
  await expect(page.locator('.lesson-support')).toHaveCount(0);
  await expect(page.locator('.lesson-invitation-card')).toHaveCount(0);
  await expect(page.locator('.lesson-lead')).toContainText('détente');
  await page.locator('#btn-sheet-profile').click();
  await page.locator('#settings-age-pills [data-age-idx="1"]').click();
  await page.locator('#btn-close-settings').click();
  await expect(page.locator('#sheet-profile-label')).toHaveText('8–10');
  await expect(page.locator('.lesson-lead')).toContainText('liquide spécial vole la chaleur');
  // Refrigerator has 3 questions: finishing offers the remaining questions modal or Quitter back to Atlas!
  await expect(page.locator('#lesson-next')).toHaveText('Terminer ✓');
  await page.locator('#lesson-next').click();
  await expect(page.locator('#discovery-modal')).toBeVisible();
  await expect(page.locator('#discovery-modal .discovery-option')).toHaveCount(2);
  await expect(page.locator('#btn-discovery-modal-quit')).toBeVisible();
  await page.locator('#btn-discovery-modal-quit').click();
  await expect(page.locator('#discovery-modal')).toBeHidden();
  await expect(page.locator('#inspector-sheet')).toBeHidden();
  await expect(page.locator('#map-sheet')).toBeVisible();
  await expect(page.locator('#map-search-input')).toHaveValue('frigo');

  // Verified STEM-sourced "Atelier à deux" Stage 3 opens in Duo mode and returns cleanly to Atlas
  await page.locator('#map-search-input').fill('paille');
  await page.locator('[data-experience="glass_of_water__bent_straw"]').click();
  // Stage 1 (Brief) shows object-specific myth (about straw, never prism!) and no duplicate micro-toy
  await expect(page.locator('.duo-stage-stepper [data-duo-stage]')).toHaveCount(3);
  await expect(page.locator('#lesson-toy-card')).toHaveCount(0);
  await expect(page.locator('.lesson-myth')).toContainText('paille');
  await expect(page.locator('.lesson-myth')).not.toContainText('prisme');
  await page.locator('#lesson-next').click();
  // Stage 2 (Avec l’enfant) shows Devinez ensemble mystery + exclusive 1-slider "Teste en direct" micro-toy
  await expect(page.locator('.kid-mystery-card.is-duo-mystery')).toBeVisible();
  await expect(page.locator('#lesson-toy-card')).toBeVisible();
  const initialToyCaption = await page.locator('#lesson-toy-caption').textContent();
  await page.locator('#lesson-toy-slider').fill('5');
  await page.locator('#lesson-toy-slider').dispatchEvent('input');
  await expect(page.locator('#lesson-toy-caption')).not.toHaveText(initialToyCaption ?? '');
  await expect(page.locator('#lesson-toy-caption')).toContainText('Sans eau');
  await expect(page.locator('#lesson-next')).toHaveText('Atelier à deux →');
  await page.locator('#lesson-next').click();
  await expect(page.locator('#lesson-reader')).toHaveAttribute('data-stage', 'practical');
  await expect(page.locator('.lesson-role')).toContainText('Atelier à deux');
  await expect(page.locator('[data-speak-section="practical"]')).toBeVisible();
  await expect(page.locator('.lesson-steps li').first()).not.toBeEmpty();
  await expect(page.locator('.lesson-precaution')).not.toBeEmpty();
  // Diagram stays parked in storage on Stage 3 (no detached DOM errors)
  expect(await page.locator('#lesson-diagram-storage #card-diagram-box').count()).toBe(1);
  await expect(page.locator('#lesson-next')).toHaveText('Terminer ✓');
  await page.locator('#lesson-next').click();
  if (await page.locator('#discovery-modal').isVisible()) {
    await page.locator('#btn-discovery-modal-quit').click();
  }
  await expect(page.locator('#inspector-sheet')).toBeHidden();
  await expect(page.locator('#map-sheet')).toBeVisible();

  // Microwave card opens with its dedicated SVG diagram, then closing Atlas returns cleanly to Home
  await page.locator('#map-search-input').fill('micro ondes');
  await page.locator('[data-experience="microwave_oven__heating_food_while_plate_stays_cool"]').click();
  await expect(page.locator('.lesson-lead')).toContainText('récipient peut aussi devenir chaud');
  await expect(page.locator('#card-svg-img')).toHaveAttribute('src', './overlays/scenes/microwave.svg');
  await expect(page.locator('#card-svg-img')).toBeVisible();
  await page.locator('#btn-sheet-back').click();
  await expect(page.locator('#map-sheet')).toBeVisible();
  await page.locator('#btn-close-map').click();
  await expect(page.locator('#map-sheet')).toBeHidden();
  await expect(page.locator('#launch-card')).toBeVisible();
});

test('age changes refresh open content in place, reviewed corpus does not retain draft cards, and browser Back pops cleanly', async ({ page }) => {
  await page.goto('/');
  await page.locator('#btn-home-atlas').click();
  await page.locator('#map-search-input').fill('micro-ondes');
  await page.locator('[data-experience="microwave_oven__heating_food_while_plate_stays_cool"]').click();
  await page.locator('#btn-sheet-profile').click();
  await page.locator('#settings-age-pills [data-age-idx="0"]').click();
  await page.locator('#btn-close-settings').click();
  await expect(page.locator('#inspector-sheet')).toBeVisible();
  await expect(page.locator('#sheet-profile-label')).toHaveText('5–7');

  // Browser Back pops Fiche -> Découvertes -> Home cleanly!
  await page.goBack();
  await expect(page.locator('#inspector-sheet')).toBeHidden();
  await expect(page.locator('#map-sheet')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#map-sheet')).toBeHidden();

  await page.goto('/?dev=1');
  await page.locator('#btn-home-profile').click();
  await expect(page.locator('#settings-corpus-row')).toBeVisible();
  await page.locator('#btn-toggle-corpus').click();
  await page.locator('#btn-close-settings').click();
  await page.locator('#btn-home-atlas').click();
  await expect(page.locator('[data-experience]')).toHaveCount(0);
});

test('live/demo tap launches straight into X-Ray even in Lycée mode, Fiche reveals Variables clés & Wiki, and finish offers remaining questions', async ({ page }) => {
  await page.goto('/');
  await page.locator('#btn-home-profile').click();
  await page.locator('.mode-choice[data-mode="kid"]').click();
  await page.locator('#settings-age-pills [data-age-idx="3"]').click();
  await page.locator('#btn-close-settings').click();
  await page.locator('#btn-start-sim').click();
  await page.locator('.anchor-dot[data-object="refrigerator"]').click();
  // Tapping an object on the viewfinder goes STRAIGHT into full-screen X-Ray Vision (no modal wall!)
  await expect(page.locator('#discovery-modal')).toBeHidden();
  await expect(page.locator('#ar-layer')).toBeVisible();
  await expect(page.locator('#xray-canvas')).toBeVisible();
  await expect(page.locator('#btn-xray-boost')).toBeVisible();
  await expect(page.locator('#btn-xray-fiche')).toBeVisible();
  await expect(page.locator('#inspector-sheet')).toBeHidden();

  // Open Fiche -> Lycée card with Variables clés, Wikipédia links, and ← Rayons X return
  await page.locator('#btn-xray-fiche').click();
  await expect(page.locator('#ar-layer')).toBeHidden();
  await expect(page.locator('#inspector-sheet')).toBeVisible();
  await expect(page.locator('#lesson-reader')).toHaveAttribute('data-stage', 'sharing');
  await expect(page.locator('#lesson-back')).toBeHidden();
  await expect(page.locator('.lesson-deepen')).toBeVisible();
  await page.locator('.lesson-deepen > summary').click();
  await expect(page.locator('.lesson-key-vars')).toBeVisible();
  await expect(page.locator('.lesson-key-var-item').first()).toBeVisible();
  await expect(page.locator('.lesson-key-vars-limit')).toBeVisible();
  const wikiLinks = page.locator('.lesson-deepen .deepen-wiki-link');
  await expect(wikiLinks.first()).toBeVisible();
  await expect(wikiLinks.first()).toHaveAttribute('href', /^https:\/\/fr\.wikipedia\.org\/wiki\//);
  await expect(wikiLinks.first()).toHaveAttribute('target', '_blank');

  // Toggle X-Ray back from Fiche: single [×] exit returns to Fiche (no redundant Fiche → button!)
  await page.locator('#btn-footer-ar').click();
  await expect(page.locator('#ar-layer')).toBeVisible();
  await expect(page.locator('#btn-xray-fiche')).toBeHidden();
  await expect(page.locator('#inspector-sheet')).toBeHidden();
  await page.locator('#btn-hide-ar').click();
  await expect(page.locator('#ar-layer')).toBeHidden();
  await expect(page.locator('#inspector-sheet')).toBeVisible();

  // Finishing offers the other 2 questions in the discovery modal!
  await page.locator('#lesson-next').click();
  await expect(page.locator('#discovery-modal')).toBeVisible();
  await expect(page.locator('#discovery-modal .discovery-option')).toHaveCount(2);
});

test('young autonomous kids (5–7 & 8–10) launch straight into full-screen X-Ray vision and navigate cleanly back & forth', async ({ page }) => {
  await page.goto('/');
  await page.locator('#btn-home-profile').click();
  await page.locator('.mode-choice[data-mode="kid"]').click();
  await page.locator('#settings-age-pills [data-age-idx="0"]').click();
  await page.locator('#btn-close-settings').click();
  await page.locator('#btn-start-sim').click();

  // Tapping multi-discovery refrigerator skips modal AND launches straight into Full-Screen X-Ray Vision!
  await page.locator('.anchor-dot[data-object="refrigerator"]').click();
  await expect(page.locator('#discovery-modal')).toBeHidden();
  await expect(page.locator('#ar-layer')).toBeVisible();
  await expect(page.locator('#xray-canvas')).toBeVisible();
  await expect(page.locator('#xray-boost-label')).toHaveText('Refroidir +');
  await expect(page.locator('#btn-xray-listen')).toBeVisible();
  await expect(page.locator('#btn-xray-fiche')).toBeVisible();
  await expect(page.locator('#inspector-sheet')).toBeHidden();

  // Interactive boost & peel slider work smoothly inside X-Ray
  await page.locator('#btn-xray-boost').click();
  await page.locator('#xray-peel-slider').fill('55');

  // Tapping Fiche opens the 3-beat interactive young kid story (Mystère -> Coulisses -> Teste !)
  await page.locator('#btn-xray-fiche').click();
  await expect(page.locator('#ar-layer')).toBeHidden();
  await expect(page.locator('#inspector-sheet')).toBeVisible();
  await expect(page.locator('#btn-sheet-back')).toBeVisible();
  await expect(page.locator('#sheet-back-label')).toHaveText('Rayons X');
  await expect(page.locator('#lesson-reader')).toHaveAttribute('data-young-kid', 'true');
  await expect(page.locator('#lesson-reader')).toHaveAttribute('data-kid-story', 'true');
  await expect(page.locator('#lesson-reader')).toHaveAttribute('data-kid-beat', '0');
  // Beat 1 (Mystère): shows mystery question directly (no redundant general title)
  await expect(page.locator('#lesson-heading')).toContainText('arrière du frigo');
  await expect(page.locator('.lesson-myth')).toHaveCount(0);
  await expect(page.locator('.lesson-invitation-card')).toHaveCount(0);

  // Beat 1 (Mystère): playful zero-failure prediction reveals warm reply and advances to Coulisses
  await expect(page.locator('.kid-guess-btn')).toHaveCount(2);
  await page.locator('.kid-guess-btn').first().click();
  await expect(page.locator('.kid-guess-reply')).toBeVisible();
  await page.locator('#lesson-next').click();

  // Beat 2 (Coulisses): general title shown, Rayons X CTA hidden inside Schéma animé, diagram above 3 beats
  await expect(page.locator('#lesson-reader')).toHaveAttribute('data-kid-beat', '1');
  await expect(page.locator('#lesson-heading')).toContainText('refroidit-il');
  await expect(page.locator('#btn-footer-ar')).toBeHidden();
  await expect(page.locator('.kid-hero-audio-btn')).toBeVisible();
  await expect(page.locator('.kid-beat-card')).toHaveCount(3);
  const positions = await page.evaluate(() => {
    const diag = document.getElementById('card-diagram-box')!.getBoundingClientRect().top;
    const text = document.querySelector('.lesson-script-card')!.getBoundingClientRect().top;
    return { diag, text };
  });
  expect(positions.diag).toBeLessThan(positions.text);

  // Beat 3 (Teste !): play prompt replaces general title above the interactive micro-toy
  await page.locator('#lesson-next').click();
  await expect(page.locator('#lesson-reader')).toHaveAttribute('data-kid-beat', '2');
  await expect(page.locator('#lesson-heading')).toContainText('Fais tourner la pompe');
  await expect(page.locator('#lesson-toy-card')).toBeVisible();
  await expect(page.locator('#lesson-next')).toHaveText('J’ai compris ✓');
  await expect(page.locator('#btn-next-secret')).toHaveCount(0);

  // Clicking "J’ai compris ✓" on multi-question object opens the modal to pick another question or Quitter!
  await page.locator('#lesson-next').click();
  await expect(page.locator('#discovery-modal')).toBeVisible();
  await expect(page.locator('#discovery-modal .discovery-option')).toHaveCount(2);
  await expect(page.locator('#btn-discovery-modal-quit')).toBeVisible();
  await page.locator('#discovery-modal .discovery-option').first().click();
  await expect(page.locator('#discovery-modal')).toBeHidden();
  await expect(page.locator('#lesson-heading')).not.toContainText('refroidit-il');

  // Close back to camera and verify Microwave, Pot of water, and Sky launch straight into bespoke 60 FPS X-Ray Vision
  await page.locator('#btn-close-sheet').click();
  await page.locator('.anchor-dot[data-object="microwave_oven"]').click();
  await expect(page.locator('#ar-layer')).toBeVisible();
  await expect(page.locator('#xray-boost-label')).toHaveText('Chauffer +');
  await expect(page.locator('#ar-focus-caption')).toBeVisible();
  // Closing direct X-Ray returns straight to the live demo viewfinder (no camera shutter in Demo; discreet scene switcher at bottom)
  await page.locator('#btn-hide-ar').click();
  await expect(page.locator('#ar-layer')).toBeHidden();
  await expect(page.locator('#inspector-sheet')).toBeHidden();
  await expect(page.locator('#bottom-dock')).toBeHidden();
  await expect(page.locator('#demo-scene-switcher')).toBeVisible();

  // New Hero X-Ray engines: Pot of water (convection + steam) & Sky (Rayleigh noon -> sunset)
  await page.locator('.anchor-dot[data-object="pot_of_water"]').click();
  await expect(page.locator('#ar-layer')).toBeVisible();
  await expect(page.locator('#btn-xray-boost')).toBeVisible();
  await expect(page.locator('#xray-boost-label')).toHaveText('Chauffer +');
  await page.locator('#btn-xray-boost').click();
  await page.locator('#btn-hide-ar').click();

  await page.locator('.anchor-dot[data-object="sky"]').click();
  await expect(page.locator('#ar-layer')).toBeVisible();
  await expect(page.locator('#btn-xray-boost')).toBeVisible();
  await expect(page.locator('#xray-boost-label')).toHaveText('Coucher +');
  await page.locator('#btn-xray-boost').click();
  await page.locator('#btn-hide-ar').click();

  // Demo scene must NOT unlock objects or trigger the unlock celebration toast
  await expect(page.locator('#unlock-toast')).toBeHidden();
  await expect(page.locator('#btn-dock-map')).toHaveCount(0);
  await page.locator('#btn-hud-home').click();
  await page.locator('#btn-home-atlas').click();
  await expect(page.locator('[data-atlas-object="refrigerator"]')).toHaveAttribute('data-unlocked', 'false');
  await expect(page.locator('[data-atlas-object="microwave_oven"]')).toHaveAttribute('data-unlocked', 'false');

  // Tapping "Essayer dans la cuisine démo" from Découvertes immediately selects the object in the demo scene!
  await page.locator('[data-atlas-object="refrigerator"]').click();
  await expect(page.locator('#btn-mission-demo')).toContainText('cuisine démo');
  await page.locator('#btn-mission-demo').click();
  await expect(page.locator('#ar-layer')).toBeVisible();
  await expect(page.locator('#xray-boost-label')).toHaveText('Refroidir +');
  await page.locator('#btn-hide-ar').click();

  // Switch live to the 2nd Demo Scene "Parc & Jardin" via the floating demo switcher
  await expect(page.locator('#demo-scene-switcher')).toBeVisible();
  await page.locator('[data-demo-scene="garden"]').click();
  await expect(page.locator('[data-demo-scene="garden"]')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.anchor-dot[data-object="kite"]')).toBeVisible();
  await expect(page.locator('.anchor-dot[data-object="party_balloon"]')).toBeVisible();
  await expect(page.locator('.anchor-dot[data-object="soap_bubble"]')).toBeVisible();
  await page.locator('.anchor-dot[data-object="kite"]').click();
  await expect(page.locator('#ar-layer')).toBeVisible();
  await expect(page.locator('#btn-xray-journal')).toBeHidden();
  await page.locator('#btn-hide-ar').click();

  // Return to Découvertes: Carnet de trouvailles stays empty after demo scenes (no clutter subtitle), and kite offers "Essayer dans le parc démo"
  await page.locator('#btn-hud-home').click();
  await page.locator('#btn-home-atlas').click();
  await page.locator('#btn-map-journal').click();
  await expect(page.locator('#btn-map-journal')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#map-sheet-subtitle')).toBeHidden();
  await expect(page.locator('.journal-empty')).toBeVisible();
  await expect(page.locator('#map-journal-count')).toBeHidden();
  await page.locator('#btn-map-atlas').click();
  await expect(page.locator('#map-sheet-subtitle')).toBeVisible();
  await expect(page.locator('#atlas-carousel')).toBeVisible();

  await page.locator('#btn-atlas-next').click();
  await page.locator('#btn-atlas-next').click();
  await page.locator('[data-atlas-object="kite"]').click();
  await expect(page.locator('#btn-mission-demo')).toContainText('parc démo');
  await page.locator('#btn-mission-demo').click();
  await expect(page.locator('#ar-layer')).toBeVisible();
  await page.locator('#btn-hide-ar').click();
  await page.locator('#btn-hud-home').click();
  await page.locator('#btn-home-atlas').click();

  // Solo kid mode NEVER shows Duo-only "Atelier à deux" even on verified activity experiences
  await page.locator('#map-search-input').fill('paille');
  await page.locator('[data-experience="glass_of_water__bent_straw"]').click();
  await expect(page.locator('#inspector-sheet')).toBeVisible();
  await page.locator('[data-kid-beat="2"]').click();
  await expect(page.locator('#lesson-toy-card')).toBeVisible();
  await expect(page.locator('#lesson-next')).toHaveText('J’ai compris ✓');
});

test('photo mode is fully removed and failed illustration retains explanation with visible recovery', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#photo-input')).toHaveCount(0);
  await expect(page.locator('#captured-photo')).toHaveCount(0);
  await page.locator('#btn-start-sim').click();
  await expect(page.locator('#sim-canvas')).toBeVisible();
  await expect(page.locator('#launch-card')).toBeHidden();

  await page.locator('#btn-hud-home').click();
  await page.locator('#btn-home-atlas').click();
  await page.locator('#map-search-input').fill('frigo');
  await page.locator('[data-experience="refrigerator__warm_rear_panel"]').click();
  await page.evaluate(() => { (document.querySelector('#card-svg-img') as HTMLImageElement).src = './missing-scene.svg'; });
  await expect(page.locator('#diagram-error')).toBeVisible();
  await expect(page.locator('.lesson-lead')).toBeVisible();
});

test('production offline preparation includes untouched lessons and local scan assets', async ({ page, context }) => {
  test.setTimeout(120000);
  const diagnostics: string[] = [];
  page.on('pageerror', e => diagnostics.push(e.message));
  page.on('console', e => { if (e.type() === 'error') diagnostics.push(e.text()); });
  await page.goto('/');
  await page.locator('#btn-home-offline-trigger').click();
  await expect(page.locator('#offline-status')).toContainText('prêts hors ligne', { timeout: 100000 });
  await context.setOffline(true);
  await page.reload();
  await page.locator('#btn-home-atlas').click();
  await expect(page.locator('[data-atlas-object]')).toHaveCount(40).catch(async error => {
    await test.info().attach('offline-diagnostics', { body: JSON.stringify(diagnostics, null, 2), contentType: 'application/json' });
    throw error;
  });
  const resources = await page.evaluate(async () => Promise.all([
    './models/zoum_yolo26n_v3_384_fp16.onnx', './models/mobileclip_s0_vision_fp16.onnx', './edge-bundle/stage1_embeddings.bin', './ort/ort.wasm.min.mjs', './overlays/scenes/microwave.svg', './audio/manifest.json'
  ].map(async path => ({ path, ok: (await fetch(path)).ok }))));
  expect(resources.every(r => r.ok)).toBe(true);
});

test('tap recognition executes the staged ONNX runtime rather than merely loading its files', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/');
  await page.locator('#btn-start-sim').click();
  await expect(page.locator('#sim-canvas')).toBeVisible();
  // Tap directly on an open area of the live simulated canvas to execute on-device MobileCLIP-S0 ONNX inference
  await page.locator('#viewfinder').click({ position: { x: 260, y: 520 } });
  await expect(page.locator('#status-text')).toContainText('Scan tactile', { timeout: 100000 });
  await expect(page.locator('#status-text')).not.toContainText('Erreur');
  await expect(page.locator('#tap-scan-ring')).toBeHidden();
});

test('all 48 experiences render without repeated panels or KaTeX errors', async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await page.locator('#btn-home-profile').click();
  await page.locator('#settings-age-pills [data-age-idx="3"]').click();
  await page.locator('#btn-close-settings').click();
  await page.locator('#btn-home-atlas').click();
  const objIds = await page.locator('[data-atlas-object]').evaluateAll(els => els.map(el => (el as HTMLElement).dataset.atlasObject!));
  expect(objIds).toHaveLength(40);
  let visited = 0;
  let practicalCount = 0;

  const verifyOpenFiche = async () => {
    visited += 1;
    await expect(page.locator('#lesson-reader')).toHaveAttribute('data-stage', 'adult');
    await expect(page.locator('.lesson-detail')).not.toBeEmpty();
    await expect(page.locator('.lesson-math .katex-pending')).toHaveCount(0);
    await expect(page.locator('.lesson-math .katex-error')).toHaveCount(0);
    if (!await page.locator('#card-pins-layer button').count()) {
      await expect(page.locator('#card-caption-bar')).toBeHidden();
      await expect(page.locator('#card-caption-text')).toBeEmpty();
    } else {
      await expect(page.locator('#card-caption-bar')).toBeVisible();
    }
    await page.locator('#lesson-next').click();
    await expect(page.locator('.lesson-lead')).not.toBeEmpty();
    await expect(page.locator('.lesson-invitation-card')).toHaveCount(0);
    const script = await page.locator('.lesson-lead').innerText();
    expect(script.split(/\s+/).length).toBeLessThanOrEqual(32);
    const nextText = await page.locator('#lesson-next').innerText();
    if (nextText.includes('Atelier à deux')) {
      practicalCount += 1;
      await page.locator('#lesson-next').click();
      await expect(page.locator('.lesson-role')).toContainText('Atelier à deux');
      await expect(page.locator('.lesson-precaution')).not.toBeEmpty();
      await expect(page.locator('.lesson-steps li').first()).not.toBeEmpty();
    }
    await page.locator('#lesson-next').click();
    if (await page.locator('#discovery-modal').isVisible()) {
      await page.locator('#btn-discovery-modal-quit').click();
    }
    await expect(page.locator('#map-sheet')).toBeVisible();
  };

  for (const objId of objIds) {
    await page.locator(`[data-atlas-object="${objId}"]`).click();
    if (await page.locator('#atlas-mission-modal').isVisible()) {
      await page.locator('#btn-mission-peek').click();
    }
    if (await page.locator('#discovery-modal').isVisible()) {
      const optCount = await page.locator('#discovery-modal .discovery-option').count();
      for (let i = 0; i < optCount; i++) {
        if (i > 0) {
          await page.locator(`[data-atlas-object="${objId}"]`).click();
          await expect(page.locator('#discovery-modal')).toBeVisible();
        }
        await page.locator('#discovery-modal .discovery-option').nth(i).click();
        await verifyOpenFiche();
      }
    } else {
      await verifyOpenFiche();
    }
  }
  expect(visited).toBe(48);
  expect(practicalCount).toBe(6);
  await expect(page.locator('#map-sheet-subtitle')).toContainText('40 / 40 débloqués');
  expect(errors).toEqual([]);
});

test('rainbow observation and its full-circle extension are available on a narrow screen at 200% zoom', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/');
  await page.locator('#btn-home-atlas').click();
  await page.locator('#map-search-input').fill('arc-en-ciel');
  await page.locator('[data-experience="sky__rainbow_after_rain"]').click();
  await page.locator('#lesson-next').click();
  await page.keyboard.press('Tab');
  expect(await page.locator('#inspector-sheet').evaluate(el => el.contains(document.activeElement))).toBe(true);
  await page.locator('#lesson-next').click();
  await expect(page.locator('.lesson-steps li').nth(0)).toContainText('dos');
  await expect(page.locator('.lesson-steps li').nth(1)).toContainText('devant');
  await page.getByText('Et si l’arc était un cercle\u00A0?', { exact: false }).click();
  await expect(page.getByText('Depuis le sol, une partie est généralement masquée.', { exact: false })).toBeVisible();
  // Reflow at 200% text size: controls wrap, content stays inside the viewport.
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  expect(await page.locator('#inspector-sheet').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await expect(page.locator('#lesson-next')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#inspector-sheet')).toBeHidden();
  await expect(page.locator('#map-sheet')).toBeVisible();
});

test('live camera attaches and plays the MediaStream both from Home and via the source switcher', async ({ page }) => {
  await page.addInitScript(() => {
    const makeStream = () => {
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = 240;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#294f9f';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.fillStyle = '#f0be49';
      ctx.fillRect(40, 40, 120, 120);
      return c.captureStream(15);
    };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => makeStream(),
      },
    });
  });

  await page.goto('/');
  await page.locator('#btn-start-camera').click();
  await expect(page.locator('#launch-card')).toBeHidden();
  await expect(page.locator('#camera-video')).toBeVisible();
  await expect(page.locator('#bottom-dock')).toBeVisible();
  // Pure camera bottom dock: only centered scan button (no Photo CTA, no Découvertes pill)
  await expect(page.locator('#btn-dock-photo')).toHaveCount(0);
  await expect(page.locator('#btn-dock-map')).toHaveCount(0);
  await expect(page.locator('#btn-inspect-reticle')).toBeVisible();

  const videoState = await page.locator('#camera-video').evaluate((video: HTMLVideoElement) => {
    const stream = video.srcObject as MediaStream | null;
    const track = stream?.getVideoTracks()[0];
    const vRect = video.getBoundingClientRect();
    const fRect = document.getElementById('viewfinder')!.getBoundingClientRect();
    return {
      hasStream: Boolean(stream),
      trackState: track?.readyState ?? null,
      paused: video.paused,
      width: video.videoWidth,
      height: video.videoHeight,
      coversWidth: vRect.width >= fRect.width - 1,
      coversHeight: vRect.height >= fRect.height - 1,
    };
  });
  expect(videoState.hasStream).toBe(true);
  expect(videoState.trackState).toBe('live');
  expect(videoState.paused).toBe(false);
  expect(videoState.width).toBeGreaterThan(0);
  expect(videoState.height).toBeGreaterThan(0);
  expect(videoState.coversWidth).toBe(true);
  expect(videoState.coversHeight).toBe(true);

  // Even without WebGL, pure-WASM CPU live detection initializes and runs continuously (zero "Err :" crashes)
  await expect(page.locator('#status-text')).toContainText(/IA /, { timeout: 60000 });
  await expect(page.locator('#status-text')).not.toContainText('Err');

  // Switch to Sim (bottom camera shutter hidden, discreet scene switcher at bottom) and back to Camera
  await page.locator('#btn-source-switcher').click();
  await page.locator('[data-source-action="sim-kitchen"]').click();
  await expect(page.locator('#sim-canvas')).toBeVisible();
  await expect(page.locator('#camera-video')).toBeHidden();
  await expect(page.locator('#bottom-dock')).toBeHidden();
  await expect(page.locator('#demo-scene-switcher')).toBeVisible();

  // Tapping directly on the blue ".anchor-dot-tag" label pill must open that exact object into X-Ray
  // (never falling through pointer-events:none to MobileCLIP Tap-Anywhere!)
  const fridgeTag = page.locator('.anchor-dot[data-object="refrigerator"] .anchor-dot-tag');
  await expect(fridgeTag).toBeVisible();
  await fridgeTag.click();
  await expect(page.locator('#ar-layer')).toBeVisible();
  await expect(page.locator('#xray-object-label')).toHaveText('Réfrigérateur');
  await expect(page.locator('#stage2-sheet')).toBeHidden();
  await page.locator('#btn-hide-ar').click();
  await expect(page.locator('#ar-layer')).toBeHidden();

  await page.locator('#btn-source-switcher').click();
  await page.locator('[data-source-action="camera"]').click();
  await expect(page.locator('#camera-video')).toBeVisible();
  await expect(page.locator('#bottom-dock')).toBeVisible();
  await expect(page.locator('#demo-scene-switcher')).toBeHidden();
  const resumed = await page.locator('#camera-video').evaluate((v: HTMLVideoElement) => Boolean(v.srcObject) && !v.paused);
  expect(resumed).toBe(true);
});
