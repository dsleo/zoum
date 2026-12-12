import { isYoungAutonomousKid, type Experience } from './experiences.ts';
import type { ExplanationTier, MechanismNode } from './types.ts';
import { escapeHtml, formatFrenchPunctuation } from './vision/pipeline.ts';
import 'katex/dist/katex.min.css';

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
const INVITE_ICON = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>`;

function listenBtn(sectionId: string, ariaLabel: string): string {
  return `<button type="button" class="section-audio-btn" data-speak-section="${esc(sectionId)}" aria-label="${esc(ariaLabel)}" title="${esc(ariaLabel)}">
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

  constructor(
    private root: HTMLElement,
    private diagram: HTMLElement,
    private storage: HTMLElement,
    private footer: HTMLElement,
    private hooks: {
      close: () => void;
      stop: () => void;
      speak: (sectionId: string, text: string, button: HTMLButtonElement) => void;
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
    if (mode === 'kid' && this.stage === 'adult') {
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

  private textForSection(sectionId: string): string {
    const e = this.experience;
    if (!e) return '';
    if (sectionId === 'key_idea') return e.flow.key_idea;
    if (sectionId === 'adult_detail') return e.flow.adult_detail;
    if (sectionId === 'kid_full') {
      const c = e.flow.sharing[TIERS[this.tier][0]];
      return `${e.title} ${c.script} ${c.invitation}`;
    }
    if (sectionId === 'script') {
      const c = e.flow.sharing[TIERS[this.tier][0]];
      return this.mode === 'kid' && this.tier <= 1 ? c.script : `${c.script} ${c.invitation}`;
    }
    if (sectionId === 'invitation') {
      const c = e.flow.sharing[TIERS[this.tier][0]];
      return c.invitation;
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
    if (!myth && !deepen) return '';

    return `<div class="lesson-extras">
      ${myth ? `<section class="lesson-myth" aria-label="Idée reçue">
        <div class="lesson-card-eyebrow is-myth">${MYTH_ICON}<span>Idée reçue</span></div>
        <p>${this.hooks.format(myth)}</p>
      </section>` : ''}
      ${deepen ? `<details class="lesson-deepen"><summary>Approfondir (${esc(TIERS[this.tier][1])})</summary><div class="lesson-math">${this.hooks.format(deepen)}</div></details>` : ''}
    </div>`;
  }

  private otherQuestionsFooter(): string {
    if (this.siblingCount <= 1 || !this.experience) return '';
    const others = this.siblingCount - 1;
    const objName = this.hooks.label(this.experience.object);
    if (isYoungAutonomousKid(this.mode, this.tier)) {
      return `<div class="lesson-other-questions">
        <button type="button" class="btn-other-questions is-kid-next" id="btn-next-secret">
          <span>Découvrir un autre secret sur ${esc(objName)}</span>
          <span aria-hidden="true">→</span>
        </button>
      </div>`;
    }
    return `<div class="lesson-other-questions">
      <button type="button" class="btn-other-questions" id="btn-other-questions">
        <span>Autres questions sur ${esc(objName)} (${others})</span>
        <span aria-hidden="true">→</span>
      </button>
    </div>`;
  }

  private render(): void {
    const e = this.experience!;
    const flow = e.flow;
    const child = flow.sharing[TIERS[this.tier][0]];
    const a = flow.follow_up;
    // Park diagram in storage before replacing innerHTML so it never becomes detached from document.
    this.storage.append(this.diagram);

    const duo = this.mode === 'duo';
    const youngKid = isYoungAutonomousKid(this.mode, this.tier);
    let body = '';

    if (this.stage === 'adult') {
      body = `
        <p class="lesson-role">Pour vous</p>
        <h2 id="lesson-heading" tabindex="-1">${escFr(e.title)}</h2>

        <section class="lesson-key-card">
          <div class="lesson-card-top">
            <span class="lesson-card-eyebrow is-key">L’idée clé</span>
            ${listenBtn('key_idea', 'Écouter l’idée clé')}
          </div>
          <p class="lesson-lead">${escFr(flow.key_idea)}</p>
        </section>

        <div id="lesson-visual"></div>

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

        <button type="button" class="kid-hero-audio-btn" data-speak-section="kid_full" aria-label="Écouter l’explication">
          <svg class="icon-speak" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>
          <svg class="icon-stop" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" hidden aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
          <span class="kid-audio-label">Écouter</span>
        </button>

        <section class="lesson-script-card">
          <div class="lesson-card-top">
            <span class="lesson-card-eyebrow is-script">À comprendre</span>
            ${listenBtn('script', 'Écouter l’explication')}
          </div>
          <p class="lesson-lead">${escFr(child.script)}</p>
        </section>

        <section class="lesson-invitation-card">
          <div class="lesson-card-top">
            <span class="lesson-card-eyebrow is-invite">${INVITE_ICON}<span>À toi d’observer</span></span>
            ${listenBtn('invitation', 'Écouter le défi d’observation')}
          </div>
          <p class="lesson-invitation">${escFr(child.invitation)}</p>
        </section>

        ${flow.extension && !a ? `<details class="lesson-extension"><summary>${escFr(flow.extension.question)}</summary><p>${escFr(flow.extension.explanation)}</p></details>` : ''}
        ${this.otherQuestionsFooter()}`;
    } else if (this.stage === 'sharing') {
      const stageLabel = this.mode === 'kid' ? 'À toi de jouer' : this.tier < 3 ? 'Avec l’enfant' : 'Explorer ensemble';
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

        <section class="lesson-invitation-card">
          <span class="lesson-card-eyebrow is-invite">${INVITE_ICON}<span>${duo ? 'À observer ensemble' : 'À toi d’observer'}</span></span>
          <p class="lesson-invitation">${escFr(child.invitation)}</p>
        </section>

        <div id="lesson-visual"></div>

        ${flow.extension && !a ? `<details class="lesson-extension"><summary>${escFr(flow.extension.question)}</summary><p>${escFr(flow.extension.explanation)}</p></details>` : ''}
        ${!duo ? this.extras() : ''}
        ${!duo ? this.otherQuestionsFooter() : ''}`;
    } else if (a) {
      const kindLabel = { observation: 'Observer', experiment: 'Essayer', model: 'Construire un modèle' }[a.kind];
      body = `
        <div class="lesson-card-top lesson-practical-head">
          <p class="lesson-role">${kindLabel} · ${esc(a.duration)}</p>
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

    this.root.dataset.stage = this.stage;
    this.root.dataset.youngKid = String(youngKid);
    this.root.innerHTML = body;
    const visual = this.root.querySelector('#lesson-visual');
    if (visual) visual.append(this.diagram);

    const hideBack = this.stage === 'adult' || (!duo && this.stage === 'sharing');
    const backLabel = this.stage === 'sharing'
      ? 'Pour vous'
      : duo
        ? (this.tier < 3 ? 'Avec l’enfant' : 'Explorer')
        : 'À toi de jouer';
    const nextLabel = this.stage === 'adult'
      ? (this.tier < 3 ? 'Avec l’enfant →' : 'Explorer ensemble →')
      : this.stage === 'sharing' && a
        ? `${a.kind === 'observation' ? 'Observer dans le réel' : a.kind === 'model' ? 'Construire le modèle' : 'Faire l’expérience'} →`
        : 'Terminer la découverte';

    this.footer.innerHTML = `
      <button type="button" class="lesson-back" id="lesson-back" ${hideBack ? 'hidden' : ''}>← ${backLabel}</button>
      <button type="button" class="lesson-next" id="lesson-next">${nextLabel}</button>
      ${this.stage === 'sharing' && a ? '<button type="button" class="lesson-skip" id="lesson-finish">Terminer</button>' : ''}`;

    this.footer.querySelector('#lesson-next')!.addEventListener('click', () =>
      this.stage === 'adult' ? this.go('sharing') : this.stage === 'sharing' && a ? this.go('practical') : this.hooks.close()
    );
    this.footer.querySelector('#lesson-back')!.addEventListener('click', () =>
      this.go(this.stage === 'practical' ? 'sharing' : 'adult')
    );
    this.footer.querySelector('#lesson-finish')?.addEventListener('click', this.hooks.close);

    this.root.querySelectorAll<HTMLButtonElement>('[data-speak-section]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.speakSection ?? '';
        const text = this.textForSection(id);
        if (text) this.hooks.speak(id, text, btn);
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
