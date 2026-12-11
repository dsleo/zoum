import type { Experience } from './experiences.ts';
import type { ExplanationTier, MechanismNode } from './types.ts';
import 'katex/dist/katex.min.css';

const TIERS: [ExplanationTier, string][] = [['age_5_7', '5–7 ans'], ['age_8_10', '8–10 ans'], ['age_11_13', '11–13 ans'], ['high_school', 'Lycée'], ['undergrad', 'Fac']];
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const frPunct = (s: string) => s.replace(/ ([?!:;»])/g, '\u00A0$1').replace(/(«) /g, '$1\u00A0');
const escFr = (s: string) => esc(frPunct(s));
type Stage = 'adult' | 'sharing' | 'practical';

const SAFETY_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;
const MYTH_ICON = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><circle cx="12" cy="16.5" r=".5" fill="currentColor"/></svg>`;
const INVITE_ICON = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>`;

/** A short adult brief, age-specific words to share, then an optional real-world activity.
 * The diagram is a persistent node: moving it preserves pin listeners and AR state. */
export class LessonReader {
  stage: Stage = 'adult';
  private experience?: Experience;
  private node?: MechanismNode;
  private tier = 0;
  private mode: 'duo' | 'kid' = 'duo';
  private scrollPositions: Partial<Record<Stage, number>> = {};
  constructor(private root: HTMLElement, private diagram: HTMLElement, private footer: HTMLElement,
    private hooks: {
      tier: (index: number) => void;
      close: () => void;
      stop: () => void;
      jump: (id: string) => void;
      object: (id: string) => void;
      format: (copy: string) => string;
      label: (id: string) => string;
      mode: 'duo' | 'kid';
      related: (node: MechanismNode) => Array<{ id: string; title: string }>;
    }) { this.mode = hooks.mode; }

  open(experience: Experience, node: MechanismNode, tier: number): void {
    this.experience = experience; this.node = node; this.tier = tier;
    this.stage = this.mode === 'duo' ? 'adult' : 'sharing'; this.scrollPositions = {}; this.render();
  }
  setMode(mode: 'duo' | 'kid'): void { this.mode = mode; }
  updateTier(tier: number): void {
    this.tier = tier;
    if (!this.experience) return;
    const top = this.root.parentElement!.scrollTop;
    this.render();
    this.root.parentElement!.scrollTop = top;
  }
  get spokenText(): string {
    const e = this.experience; if (!e) return '';
    if (this.stage === 'adult') return `${e.flow.key_idea} ${e.flow.adult_detail}`;
    if (this.stage === 'sharing') { const c = e.flow.sharing[TIERS[this.tier][0]]; return `${c.script} ${c.invitation}`; }
    const a = e.flow.follow_up;
    return a ? `${a.conditions} ${a.safety} ${a.steps.join(' ')} ${a.notice}` : '';
  }
  private go(stage: Stage): void {
    this.hooks.stop();
    const scroll = this.root.parentElement!;
    this.scrollPositions[this.stage] = scroll.scrollTop;
    this.stage = stage; this.render();
    scroll.scrollTop = this.scrollPositions[stage] ?? 0;
    this.root.querySelector<HTMLElement>('#lesson-heading')?.focus({ preventScroll: true });
  }
  private progressPips(currentStep: number, totalSteps: number): string {
    const dots = Array.from({ length: totalSteps }, (_, i) =>
      `<span class="stage-pip${i + 1 === currentStep ? ' is-current' : i + 1 < currentStep ? ' is-done' : ''}"></span>`
    ).join('');
    return `<span class="stage-progress" aria-label="Étape ${currentStep} sur ${totalSteps}">${dots}<span class="stage-progress-text">${currentStep}/${totalSteps}</span></span>`;
  }
  private references(): string {
    const e = this.experience!;
    const n = this.node!;
    const related = this.hooks.related(n);
    const examples = [...new Set(n.observables.filter(o => o.object !== this.experience!.object).map(o => o.object))];
    const myth = n.common_myths[0];
    const deepen = this.tier >= 3 ? e.tiers[TIERS[this.tier][0]].explanation : '';

    const conceptPills = related.map(({ id, title }) =>
      `<button type="button" class="lesson-pill is-concept" data-jump="${esc(id)}"><span>${escFr(title)}</span><span class="pill-arrow" aria-hidden="true">→</span></button>`
    ).join('');
    const objectPills = examples.map(object =>
      `<button type="button" class="lesson-pill is-object" data-object="${esc(object)}">${escFr(this.hooks.label(object))}</button>`
    ).join('');

    return `<div class="lesson-extras">
      ${myth ? `<section class="lesson-myth" aria-label="Idée reçue">
        <div class="lesson-card-eyebrow is-myth">${MYTH_ICON}<span>Idée reçue</span></div>
        <p>${this.hooks.format(frPunct(myth))}</p>
      </section>` : ''}
      ${deepen ? `<details class="lesson-deepen"><summary>Approfondir (${esc(TIERS[this.tier][1])})</summary><div class="lesson-math">${this.hooks.format(frPunct(deepen))}</div></details>` : ''}
      ${conceptPills ? `<div class="lesson-related-group"><h3 class="lesson-related-heading">Notions liées</h3><div class="lesson-related">${conceptPills}</div></div>` : ''}
      ${objectPills ? `<div class="lesson-related-group"><h3 class="lesson-related-heading">Même principe ailleurs</h3><div class="lesson-related">${objectPills}</div></div>` : ''}
    </div>`;
  }
  private render(): void {
    const e = this.experience!, flow = e.flow, child = flow.sharing[TIERS[this.tier][0]], a = flow.follow_up;
    // Detach before replacing the stage, keeping all diagram/pin controls alive.
    this.diagram.remove();
    const duo = this.mode === 'duo';
    const totalSteps = (duo ? 2 : 1) + (a ? 1 : 0);
    const currentStep = this.stage === 'adult' ? 1 : this.stage === 'sharing' ? (duo ? 2 : 1) : (duo ? 3 : 2);
    const pips = totalSteps > 1 ? this.progressPips(currentStep, totalSteps) : '';

    let body = '';
    if (this.stage === 'adult') {
      body = `<div class="lesson-stage-head">
          <p class="lesson-role"><span class="step-number">1</span> Pour vous</p>
          ${pips}
        </div>
        <h2 id="lesson-heading" tabindex="-1">${escFr(e.title)}</h2>
        <div class="lesson-key-card">
          <span class="lesson-card-eyebrow is-key">L’idée clé</span>
          <p class="lesson-lead">${escFr(flow.key_idea)}</p>
        </div>
        <div id="lesson-visual"></div>
        <p class="lesson-detail">${escFr(flow.adult_detail)}</p>
        ${this.references()}`;
    } else if (this.stage === 'sharing') {
      const stageLabel = this.mode === 'kid' ? 'À toi de jouer' : this.tier < 3 ? 'Avec l’enfant' : 'Explorer ensemble';
      const heading = this.mode === 'kid' ? escFr(e.title) : this.tier < 3 ? 'À raconter avec vos mots' : 'Une idée à discuter';
      body = `<div class="lesson-stage-head">
          <p class="lesson-role"><span class="step-number">${currentStep}</span> ${stageLabel}</p>
          ${pips}
        </div>
        <h2 id="lesson-heading" tabindex="-1">${heading}</h2>
        <div class="lesson-script-card">
          ${duo ? '<span class="lesson-card-eyebrow is-script">À dire</span>' : ''}
          <p class="lesson-lead">${escFr(child.script)}</p>
        </div>
        <div class="lesson-invitation-card">
          <span class="lesson-card-eyebrow is-invite">${INVITE_ICON}<span>${duo ? 'À observer ensemble' : 'À toi d’observer'}</span></span>
          <p class="lesson-invitation">${escFr(child.invitation)}</p>
        </div>
        <div id="lesson-visual"></div>
        ${duo
          ? `<details class="lesson-support"><summary>Si l’enfant propose une autre idée</summary><p>${escFr(child.support)}</p></details>`
          : `<details class="lesson-answer"><summary>Voir une explication</summary><p>${escFr(child.support)}</p></details>`}
        ${flow.extension && !a ? `<details class="lesson-extension"><summary>${escFr(flow.extension.question)}</summary><p>${escFr(flow.extension.explanation)}</p></details>` : ''}`;
    } else if (a) {
      const kindLabel = { observation: 'Observer', experiment: 'Essayer', model: 'Construire un modèle' }[a.kind];
      body = `<div class="lesson-stage-head">
          <p class="lesson-role"><span class="step-number">${currentStep}</span> ${kindLabel} · ${esc(a.duration)}</p>
          ${pips}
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
    this.root.innerHTML = body;
    const visual = this.root.querySelector('#lesson-visual');
    if (visual) visual.append(this.diagram);

    const hideBack = this.stage === 'adult' || (!duo && this.stage === 'sharing');
    const nextLabel = this.stage === 'adult'
      ? (this.tier < 3 ? 'Avec l’enfant →' : 'Explorer ensemble →')
      : this.stage === 'sharing' && a
        ? `${a.kind === 'observation' ? 'Observer dans le réel' : a.kind === 'model' ? 'Construire le modèle' : 'Faire l’expérience'} →`
        : 'Terminer la découverte';

    this.footer.innerHTML = `
      <button type="button" class="lesson-back" id="lesson-back" ${hideBack ? 'hidden' : ''}>← ${this.stage === 'sharing' ? 'Pour vous' : 'Explication'}</button>
      <button type="button" class="lesson-next" id="lesson-next">${nextLabel}</button>
      ${this.stage === 'sharing' && a ? '<button type="button" class="lesson-skip" id="lesson-finish" aria-label="Terminer ici">Finir</button>' : ''}`;

    this.footer.querySelector('#lesson-next')!.addEventListener('click', () =>
      this.stage === 'adult' ? this.go('sharing') : this.stage === 'sharing' && a ? this.go('practical') : this.hooks.close()
    );
    this.footer.querySelector('#lesson-back')!.addEventListener('click', () =>
      this.go(this.stage === 'practical' ? 'sharing' : 'adult')
    );
    this.footer.querySelector('#lesson-finish')?.addEventListener('click', this.hooks.close);
    this.root.querySelectorAll<HTMLButtonElement>('[data-jump]').forEach(b => b.onclick = () => this.hooks.jump(b.dataset.jump!));
    this.root.querySelectorAll<HTMLButtonElement>('[data-object]').forEach(b => b.onclick = () => this.hooks.object(b.dataset.object!));
  }
}
