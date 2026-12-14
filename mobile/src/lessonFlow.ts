import { wikipediaLinksForMechanism } from './deepenLinks.ts';
import { isYoungAutonomousKid, type Experience } from './experiences.ts';
import { interactiveToyForExperience } from './interactiveToys.ts';
import type { ExplanationTier, MechanismNode } from './types.ts';
import { ensureKatexLoaded, escapeHtml, formatFrenchPunctuation, isKatexLoaded } from './vision/pipeline.ts';

const TIERS: [ExplanationTier, string][] = [
  ['age_5_7', '5–7 ans'],
  ['age_8_10', '8–10 ans'],
  ['age_11_13', '11–13 ans'],
  ['high_school', 'Lycée'],
  ['undergrad', 'Fac']
];

const esc = escapeHtml;
export const frPunct = formatFrenchPunctuation;
const escFr = (s: string) => esc(frPunct(s));
export type LessonStage = 'adult' | 'sharing' | 'practical';

const SAFETY_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;
const MYTH_ICON = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><circle cx="12" cy="16.5" r=".5" fill="currentColor"/></svg>`;

function listenBtn(sectionId: string, ariaLabel: string): string {
  return `<button type="button" class="section-audio-btn" data-speak-section="${esc(sectionId)}" aria-label="${esc(ariaLabel)}" aria-pressed="false" title="${esc(ariaLabel)}">
    <svg class="icon-speak" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>
    <svg class="icon-stop" viewBox="0 0 24 24" width="14" height="14" fill="currentColor" hidden aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
  </button>`;
}

/** A calm, focused 3-stage lesson reader: adult brief → shared words & invitation → optional hands-on activity.
 * The diagram is parked in `storage` when not displayed in the active stage so DOM listeners stay intact. */
export class LessonReader {
  stage: LessonStage = 'adult';
  private experience?: Experience;
  private node?: MechanismNode;
  private tier = 0;
  private mode: 'duo' | 'kid' = 'duo';
  private siblingCount = 1;
  private scrollPositions: Partial<Record<LessonStage, number>> = {};
  private toyValues = new Map<string, number>();
  private toyRafId: number | null = null;
  private renderToken = 0;

  constructor(
    private root: HTMLElement,
    private diagram: HTMLElement,
    private storage: HTMLElement,
    private footer: HTMLElement,
    private hooks: {
      close: () => void;
      stop: () => void;
      speak: (sectionId: string, text: string | string[], button: HTMLButtonElement) => void;
      openPicker: () => void;
      nextSibling: () => void;
      format: (copy: string) => string;
      label: (id: string) => string;
      mode: 'duo' | 'kid';
      onStageChange?: (stage: LessonStage) => void;
    }
  ) {
    this.mode = hooks.mode;
  }

  open(experience: Experience, node: MechanismNode, tier: number, siblingCount = 1): void {
    this.experience = experience;
    this.node = node;
    this.tier = tier;
    this.siblingCount = siblingCount;
    this.stage = this.mode === 'duo' ? 'adult' : 'sharing';
    this.scrollPositions = {};
    this.render();
  }

  setMode(mode: 'duo' | 'kid'): void {
    this.mode = mode;
    if (!this.experience) return;
    if (mode === 'kid' && (this.stage === 'adult' || this.stage === 'practical')) {
      this.stage = 'sharing';
    }
    this.render();
  }

  updateTier(tier: number): void {
    this.tier = tier;
    if (!this.experience) return;
    const top = this.root.parentElement!.scrollTop;
    this.render();
    this.root.parentElement!.scrollTop = top;
  }

  private textForSection(sectionId: string): string | string[] {
    const e = this.experience;
    if (!e) return '';
    if (sectionId === 'key_idea') return e.flow.key_idea;
    if (sectionId === 'adult_detail') return e.flow.adult_detail;
    if (sectionId === 'kid_full') {
      const c = e.flow.sharing[TIERS[this.tier][0]];
      return [e.title, c.script];
    }
    if (sectionId === 'script') {
      const c = e.flow.sharing[TIERS[this.tier][0]];
      return c.script;
    }
    if (sectionId === 'practical') {
      const a = e.flow.follow_up;
      return a ? `${a.title}. ${a.conditions} ${a.safety} ${a.steps.join(' ')}` : '';
    }
    return '';
  }

  private go(stage: LessonStage): void {
    this.hooks.stop();
    const scroll = this.root.parentElement!;
    this.scrollPositions[this.stage] = scroll.scrollTop;
    this.stage = stage;
    this.render();
    scroll.scrollTop = this.scrollPositions[stage] ?? 0;
    this.root.querySelector<HTMLElement>('#lesson-heading')?.focus({ preventScroll: true });
  }

  private extras(): string {
    const e = this.experience!;
    const n = this.node!;
    const myth = n.common_myths[0];
    const deepen = this.tier >= 3 ? e.tiers[TIERS[this.tier][0]].explanation : '';
    const wikiLinks = deepen ? wikipediaLinksForMechanism(e.mechanism_id) : [];
    if (!myth && !deepen) return '';

    const wikiMarkup = wikiLinks.length
      ? `<nav class="lesson-deepen-links" aria-label="Articles Wikipédia associés">
          <span class="lesson-deepen-links-label">Pour aller plus loin sur Wikipédia</span>
          <div class="lesson-deepen-pills">
            ${wikiLinks
              .map(
                (link) =>
                  `<a class="deepen-wiki-link" href="${esc(link.url)}" target="_blank" rel="noopener noreferrer"><span>${esc(link.label)}</span><span aria-hidden="true">↗</span></a>`
              )
              .join('')}
          </div>
        </nav>`
      : '';

    return `<div class="lesson-extras">
      ${myth ? `<section class="lesson-myth" aria-label="Idée reçue">
        <div class="lesson-card-eyebrow is-myth">${MYTH_ICON}<span>Idée reçue</span></div>
        <p>${this.hooks.format(myth)}</p>
      </section>` : ''}
      ${deepen ? `<details class="lesson-deepen"><summary>Approfondir (${esc(TIERS[this.tier][1])})</summary><div class="lesson-math">${this.hooks.format(deepen)}</div>${wikiMarkup}</details>` : ''}
    </div>`;
  }

  private otherQuestionsFooter(): string {
    if (this.siblingCount <= 1 || !this.experience) return '';
    if (isYoungAutonomousKid(this.mode, this.tier)) {
      return `<div class="lesson-other-questions">
        <button type="button" class="btn-other-questions is-kid-next" id="btn-next-secret">
          <span>Voir une autre question</span>
          <span aria-hidden="true">→</span>
        </button>
      </div>`;
    }
    return `<div class="lesson-other-questions">
      <button type="button" class="btn-other-questions" id="btn-other-questions">
        <span>Voir d’autres questions</span>
        <span aria-hidden="true">→</span>
      </button>
    </div>`;
  }

  private toyMarkup(): string {
    if (!this.experience) return '';
    const toy = interactiveToyForExperience(this.experience.id);
    if (!toy) return '';
    const young = this.tier <= 1;
    const savedVal = this.toyValues.get(toy.id);
    const initVal = savedVal !== undefined ? savedVal : toy.initialValue;
    const valueText = (toy as { formatValueText?: (v: number) => string }).formatValueText?.(initVal) ?? `${initVal} %`;
    return `<section class="lesson-toy-card" id="lesson-toy-card" data-toy-id="${esc(toy.id)}" aria-label="${esc(toy.label)}">
      <div class="lesson-card-top">
        <span class="lesson-card-eyebrow is-toy">${esc(toy.eyebrow)}</span>
      </div>
      <div class="lesson-toy-stage" id="lesson-toy-stage">${toy.renderSvg(initVal)}</div>
      <label class="lesson-toy-control" for="lesson-toy-slider">
        <span class="lesson-toy-label">${esc(toy.label)}</span>
        <input type="range" id="lesson-toy-slider" class="lesson-toy-slider" min="0" max="100" value="${initVal}" aria-label="${esc(toy.label)}" aria-valuetext="${esc(valueText)}" />
        <span class="lesson-toy-scale"><span>${esc(toy.minLabel)}</span><span>${esc(toy.maxLabel)}</span></span>
      </label>
      <p class="lesson-toy-caption" id="lesson-toy-caption" aria-live="polite">${escFr(toy.describeValue(initVal, young))}</p>
    </section>`;
  }

  private render(): void {
    const e = this.experience!;
    const flow = e.flow;
    const child = flow.sharing[TIERS[this.tier][0]];
    const duo = this.mode === 'duo';
    // Hands-on "Atelier à deux" activities are strictly Duo-only (never shown in solo kid mode).
    const a = duo ? flow.follow_up : null;
    // Park diagram in storage before replacing innerHTML so it never becomes detached from document.
    this.storage.append(this.diagram);

    const youngKid = isYoungAutonomousKid(this.mode, this.tier);
    const totalDuoSteps = a ? 3 : 2;
    let body = '';

    if (this.stage === 'adult') {
      body = `
        <p class="lesson-role">Étape 1 sur ${totalDuoSteps} · Pour vous</p>
        <h2 id="lesson-heading" tabindex="-1">${escFr(e.title)}</h2>

        <section class="lesson-key-card">
          <div class="lesson-card-top">
            <span class="lesson-card-eyebrow is-key">L’idée clé</span>
            ${listenBtn('key_idea', 'Écouter l’idée clé')}
          </div>
          <p class="lesson-lead">${escFr(flow.key_idea)}</p>
        </section>

        <div id="lesson-visual"></div>
        ${this.toyMarkup()}

        <section class="lesson-detail-block">
          <div class="lesson-card-top">
            <span class="lesson-card-eyebrow is-detail">En détail</span>
            ${listenBtn('adult_detail', 'Écouter l’explication détaillée')}
          </div>
          <p class="lesson-detail">${escFr(flow.adult_detail)}</p>
        </section>

        ${this.extras()}
        ${this.otherQuestionsFooter()}`;
    } else if (this.stage === 'sharing' && youngKid) {
      body = `
        <h2 id="lesson-heading" class="kid-heading" tabindex="-1">${escFr(e.title)}</h2>

        <div id="lesson-visual"></div>

        <button type="button" class="kid-hero-audio-btn" data-speak-section="kid_full" aria-label="Écouter l’explication" aria-pressed="false">
          <svg class="icon-speak" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>
          <svg class="icon-stop" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" hidden aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
          <span class="kid-audio-label">Écouter</span>
        </button>

        <section class="lesson-script-card">
          <div class="lesson-card-top">
            <span class="lesson-card-eyebrow is-script">À comprendre</span>
          </div>
          <p class="lesson-lead">${escFr(child.script)}</p>
        </section>

        ${this.toyMarkup()}

        ${flow.extension ? `<details class="lesson-extension"><summary>${escFr(flow.extension.question)}</summary><p>${escFr(flow.extension.explanation)}</p></details>` : ''}
        ${this.otherQuestionsFooter()}`;
    } else if (this.stage === 'sharing') {
      const stageLabel = this.mode === 'kid'
        ? 'À toi de jouer'
        : `Étape 2 sur ${totalDuoSteps} · ${this.tier < 3 ? 'Avec l’enfant' : 'Explorer ensemble'}`;
      const heading = this.mode === 'kid' ? escFr(e.title) : this.tier < 3 ? 'À raconter avec vos mots' : 'Une idée à discuter';
      body = `
        <p class="lesson-role">${stageLabel}</p>
        <h2 id="lesson-heading" tabindex="-1">${heading}</h2>

        <section class="lesson-script-card">
          <div class="lesson-card-top">
            <span class="lesson-card-eyebrow is-script">${duo ? 'À dire' : 'À comprendre'}</span>
            ${listenBtn('script', 'Écouter le texte à partager')}
          </div>
          <p class="lesson-lead">${escFr(child.script)}</p>
        </section>

        <div id="lesson-visual"></div>
        ${this.toyMarkup()}

        ${flow.extension && !a ? `<details class="lesson-extension"><summary>${escFr(flow.extension.question)}</summary><p>${escFr(flow.extension.explanation)}</p></details>` : ''}
        ${!duo ? this.extras() : ''}
        ${!duo ? this.otherQuestionsFooter() : ''}`;
    } else if (a) {
      body = `
        <div class="lesson-card-top lesson-practical-head">
          <p class="lesson-role">Étape 3 sur 3 · Atelier à deux · ${esc(a.duration)}</p>
          ${listenBtn('practical', 'Écouter les étapes de l’activité')}
        </div>
        <h2 id="lesson-heading" tabindex="-1">${escFr(a.title)}</h2>
        <p class="lesson-conditions">${escFr(a.conditions)}</p>

        <div class="lesson-precaution" role="note">
          <span class="lesson-card-eyebrow is-safety">${SAFETY_ICON}<span>Précaution</span></span>
          <p>${escFr(a.safety)}</p>
        </div>

        ${a.materials.length ? `<section class="lesson-materials"><h3>À préparer</h3><ul class="lesson-material-chips">${a.materials.map(s => `<li>${escFr(s)}</li>`).join('')}</ul></section>` : ''}

        <ol class="lesson-steps">${a.steps.map(s => `<li><span>${escFr(s)}</span></li>`).join('')}</ol>

        <section class="lesson-notice-card">
          <h3>Ce que l’on peut remarquer</h3>
          <p>${escFr(a.notice)}</p>
          <p class="lesson-interpretation">${escFr(a.interpretation)} <span class="lesson-muted">${escFr(a.limits)}</span></p>
        </section>

        ${flow.extension ? `<details class="lesson-extension"><summary>${escFr(flow.extension.question)}</summary><p>${escFr(flow.extension.explanation)}</p></details>` : ''}`;
    }

    this.renderToken += 1;
    const token = this.renderToken;
    if (this.toyRafId !== null) {
      cancelAnimationFrame(this.toyRafId);
      this.toyRafId = null;
    }

    this.root.dataset.stage = this.stage;
    this.root.dataset.youngKid = String(youngKid);
    this.root.innerHTML = body;
    const visual = this.root.querySelector('#lesson-visual');
    if (visual) visual.append(this.diagram);

    // Lazily load KaTeX + stylesheet only when equations are rendered (Lycée / Fac)
    if (!isKatexLoaded() && this.root.querySelector('.katex-pending')) {
      const deepenRaw = this.tier >= 3 ? e.tiers[TIERS[this.tier][0]].explanation : '';
      const mythRaw = this.node?.common_myths[0] ?? '';
      void ensureKatexLoaded().then((loaded) => {
        if (!loaded || token !== this.renderToken) return;
        const mathEl = this.root.querySelector<HTMLElement>('.lesson-math');
        if (mathEl && deepenRaw) mathEl.innerHTML = this.hooks.format(deepenRaw);
        const mythEl = this.root.querySelector<HTMLElement>('.lesson-myth p');
        if (mythEl && mythRaw) mythEl.innerHTML = this.hooks.format(mythRaw);
      });
    }

    const toy = interactiveToyForExperience(e.id);
    const toySlider = this.root.querySelector<HTMLInputElement>('#lesson-toy-slider');
    const toyStage = this.root.querySelector<HTMLElement>('#lesson-toy-stage');
    const toyCaption = this.root.querySelector<HTMLElement>('#lesson-toy-caption');
    if (toy && toySlider && toyStage && toyCaption) {
      const young = this.tier <= 1;
      let pendingVal: number | null = null;
      const flushToy = () => {
        this.toyRafId = null;
        if (pendingVal === null) return;
        const val = pendingVal;
        pendingVal = null;
        toyStage.innerHTML = toy.renderSvg(val);
        toyCaption.textContent = frPunct(toy.describeValue(val, young));
      };
      toySlider.addEventListener('input', () => {
        const val = Number(toySlider.value);
        this.toyValues.set(toy.id, val);
        const valueText = (toy as { formatValueText?: (v: number) => string }).formatValueText?.(val) ?? `${val} %`;
        toySlider.setAttribute('aria-valuetext', valueText);
        pendingVal = val;
        if (this.toyRafId === null) {
          this.toyRafId = requestAnimationFrame(flushToy);
        }
      });
    }

    const hideBack = this.stage === 'adult' || (!duo && this.stage === 'sharing');
    const backLabel = this.stage === 'sharing'
      ? 'Pour vous'
      : this.tier < 3 ? 'Avec l’enfant' : 'Explorer';
    const isFinal = this.stage === 'practical' || (this.stage === 'sharing' && !a);
    const nextLabel = this.stage === 'adult'
      ? (this.tier < 3 ? 'Avec l’enfant →' : 'Explorer ensemble →')
      : this.stage === 'sharing' && a
        ? 'À vous de jouer →'
        : youngKid ? 'J’ai compris ✓' : 'Fermer';

    this.footer.innerHTML = `
      <button type="button" class="lesson-back" id="lesson-back" ${hideBack ? 'hidden' : ''}>← ${backLabel}</button>
      <button type="button" class="lesson-next${isFinal ? ' is-finish' : ''}" id="lesson-next">${nextLabel}</button>`;

    this.footer.querySelector('#lesson-next')!.addEventListener('click', () =>
      this.stage === 'adult' ? this.go('sharing') : this.stage === 'sharing' && a ? this.go('practical') : this.hooks.close()
    );
    this.footer.querySelector('#lesson-back')!.addEventListener('click', () =>
      this.go(this.stage === 'practical' ? 'sharing' : 'adult')
    );

    this.root.querySelectorAll<HTMLButtonElement>('[data-speak-section]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.speakSection ?? '';
        const text = this.textForSection(id);
        const hasContent = Array.isArray(text) ? text.some((s) => s.trim().length > 0) : text.trim().length > 0;
        if (hasContent) this.hooks.speak(id, text, btn);
      });
    });

    this.root.querySelector<HTMLButtonElement>('#btn-other-questions')?.addEventListener('click', () => {
      this.hooks.openPicker();
    });

    this.root.querySelector<HTMLButtonElement>('#btn-next-secret')?.addEventListener('click', () => {
      this.hooks.nextSibling();
    });

    this.hooks.onStageChange?.(this.stage);
  }
}
