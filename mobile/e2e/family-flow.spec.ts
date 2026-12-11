import { test, expect } from '@playwright/test';

test('adult brief leads to age-specific sharing and an optional practical model', async ({ page }) => {
  await page.goto('/');
  await page.locator('#launch-age-pills [data-age-idx="0"]').click();
  await page.locator('#btn-start-sim').click();
  await page.locator('#btn-open-map').click();
  await expect(page.locator('[data-experience]')).toHaveCount(45);
  await page.locator('#map-search-input').fill('frigo');
  await expect(page.locator('[data-experience]')).toHaveCount(3);
  await page.locator('[data-experience="refrigerator__warm_rear_panel"]').click();
  await expect(page.locator('#lesson-reader')).toHaveAttribute('data-stage', 'adult');
  await expect(page.locator('.lesson-lead')).toContainText('frigo');
  await expect(page.locator('#lesson-next')).toHaveText('Avec l’enfant →');
  await page.locator('.lesson-reference > summary').click();
  await page.locator('#adult-depth').selectOption('undergrad');
  await expect(page.locator('#adult-depth-copy')).toContainText('Carnot');
  await page.locator('#lesson-next').click();
  await expect(page.locator('#lesson-heading')).toBeFocused();
  await expect(page.locator('#lesson-reader')).toHaveAttribute('data-stage', 'sharing');
  await page.locator('#sharing-tier').focus();
  await page.locator('#sharing-tier').selectOption('1');
  await expect(page.locator('#sharing-tier')).toBeFocused();
  await expect(page.locator('#btn-hud-age')).toHaveText('8–10');
  await expect(page.locator('.lesson-lead')).toContainText('fluide');
  await page.locator('#lesson-back').click();
  await page.locator('.lesson-reference > summary').click();
  await expect(page.locator('#adult-depth')).toHaveValue('undergrad');
  await page.locator('#lesson-next').click();
  await expect(page.locator('#sharing-tier')).toHaveValue('1');
  await page.locator('#lesson-next').click();
  await expect(page.locator('#lesson-reader')).toHaveAttribute('data-stage', 'practical');
  await expect(page.locator('.lesson-steps li')).toHaveCount(3);
  await expect(page.locator('.lesson-precaution')).toContainText('réfrigérateur');
  await page.locator('#lesson-next').click();
  await expect(page.locator('#inspector-sheet')).toBeHidden();
  await page.locator('#btn-open-map').click();
  await page.locator('#map-search-input').fill('micro ondes');
  await page.locator('[data-experience="microwave_oven__heating_food_while_plate_stays_cool"]').click();
  await expect(page.locator('.lesson-lead')).toContainText('récipient peut aussi devenir chaud');
  await expect(page.locator('#card-svg-img')).toHaveAttribute('src', './overlays/scenes/microwave.svg');
  await expect(page.locator('#card-svg-img')).toBeVisible();
});

test('age changes refresh open content, reviewed corpus does not retain draft cards, and Escape closes search', async ({ page }) => {
  await page.goto('/');
  await page.locator('#btn-start-sim').click();
  await page.locator('#btn-open-map').click();
  await page.locator('#map-search-input').fill('micro-ondes');
  await page.locator('[data-experience="microwave_oven__heating_food_while_plate_stays_cool"]').click();
  await page.locator('#btn-hud-age').click();
  await page.locator('#hud-age-pills [data-age-idx="0"]').click();
  await expect(page.locator('#inspector-sheet')).toBeHidden();
  await page.locator('#btn-open-map').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#map-sheet')).toBeHidden();
  await page.locator('#btn-hud-age').click();
  await page.locator('#btn-toggle-corpus').click();
  await page.locator('#btn-close-age-popover').click();
  await page.locator('#btn-open-map').click();
  await expect(page.locator('[data-experience]')).toHaveCount(0);
});

test('corrupt photo has visible recovery and a failed illustration retains the explanation', async ({ page }) => {
  await page.goto('/');
  await page.locator('#photo-input').setInputFiles({ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not an image') });
  await expect(page.locator('#abstention-detail')).toContainText('photo');
  await page.locator('#btn-start-sim').click();
  await page.locator('#btn-open-map').click();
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
  await page.locator('#btn-prepare-offline').click();
  await expect(page.locator('#offline-status')).toContainText('prêts hors ligne', { timeout: 100000 });
  await context.setOffline(true);
  await page.reload();
  await page.locator('#btn-start-sim').click();
  await page.locator('#btn-open-map').click();
  await expect(page.locator('[data-experience]')).toHaveCount(45).catch(async error => {
    await test.info().attach('offline-diagnostics', { body: JSON.stringify(diagnostics, null, 2), contentType: 'application/json' });
    throw error;
  });
  const resources = await page.evaluate(async () => Promise.all([
    './models/mobileclip_s0_vision_fp16.onnx', './edge-bundle/stage1_embeddings.bin', './ort/ort.wasm.min.mjs', './overlays/scenes/microwave.svg'
  ].map(async path => ({ path, ok: (await fetch(path)).ok }))));
  expect(resources.every(r => r.ok)).toBe(true);
});

test('tap recognition executes the staged ONNX runtime rather than merely loading its files', async ({ page }) => {
  test.setTimeout(120000);
  await page.goto('/');
  // Plain SVG fixture is decoded locally and supplies a real crop to both inference engines.
  await page.locator('#photo-input').setInputFiles({ name: 'blank.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="390" height="844"><rect width="390" height="844" fill="#ddd"/></svg>') });
  await expect(page.locator('#captured-photo')).toBeVisible();
  await page.locator('#btn-inspect-reticle').click();
  await expect(page.locator('#status-text')).toContainText('Scan tactile', { timeout: 100000 });
  await expect(page.locator('#status-text')).not.toContainText('Erreur');
  await expect(page.locator('#tap-scan-ring')).toBeHidden();
});


test('all 45 experiences render all five tiers without repeated panels or a forced activity', async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await page.locator('#btn-start-sim').click();
  await page.locator('#btn-open-map').click();
  const ids = await page.locator('[data-experience]').evaluateAll(els => els.map(el => (el as HTMLElement).dataset.experience!));
  expect(ids).toHaveLength(45);
  for (const id of ids) {
    await page.locator(`[data-experience="${id}"]`).click();
    await expect(page.locator('#lesson-reader')).toHaveAttribute('data-stage', 'adult');
    await expect(page.locator('.lesson-detail')).not.toBeEmpty();
    if (!await page.locator('#card-pins-layer button').count()) {
      await expect(page.locator('#card-caption-bar')).toBeHidden();
      await expect(page.locator('#card-caption-text')).toBeEmpty();
    }
    await expect(page.locator('#phenomenon-context, #spark-kind-pill, #card-answer-box, #adult-guide')).toHaveCount(0);
    await page.locator('#lesson-next').click();
    for (let tier = 0; tier < 5; tier++) {
      await page.locator('#sharing-tier').selectOption(String(tier));
      await expect(page.locator('.lesson-lead')).not.toBeEmpty();
      await expect(page.locator('.lesson-invitation')).not.toBeEmpty();
      const script = await page.locator('.lesson-lead').innerText();
      expect(script.split(/\s+/).length).toBeLessThanOrEqual(32);
      expect(await page.locator('.lesson-invitation').innerText()).not.toBe(script);
    }
    if (await page.locator('#lesson-finish').count()) {
      await page.locator('#lesson-next').click();
      await expect(page.locator('.lesson-precaution')).not.toBeEmpty();
      await expect(page.locator('.lesson-steps li').first()).not.toBeEmpty();
    }
    await page.locator('#lesson-next').click();
    await page.locator('#btn-open-map').click();
  }
  expect(errors).toEqual([]);
});

test('rainbow observation and its full-circle extension are available on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/');
  await page.locator('#btn-start-sim').click();
  await page.locator('#btn-open-map').click();
  await page.locator('#map-search-input').fill('arc-en-ciel');
  await page.locator('[data-experience="sky__rainbow_after_rain"]').click();
  await page.locator('#lesson-next').click();
  await page.locator('#sharing-tier').focus();
  await page.keyboard.press('Tab');
  expect(await page.locator('#inspector-sheet').evaluate(el => el.contains(document.activeElement))).toBe(true);
  await page.locator('#lesson-next').click();
  await expect(page.locator('.lesson-steps li').nth(0)).toContainText('dos');
  await expect(page.locator('.lesson-steps li').nth(1)).toContainText('devant');
  await page.getByText('Et si l’arc était un cercle ?', { exact: true }).click();
  await expect(page.getByText('Depuis le sol, une partie est généralement masquée.', { exact: false })).toBeVisible();
  // Reflow at 200% text size: controls wrap, content stays inside the viewport.
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
  expect(await page.locator('#inspector-sheet').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await expect(page.locator('#lesson-next')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#inspector-sheet')).toBeHidden();
});
