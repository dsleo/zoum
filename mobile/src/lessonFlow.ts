import type { Experience } from './experiences.ts';
import type { ExplanationTier, MechanismNode } from './types.ts';
import 'katex/dist/katex.min.css';

const TIERS: [ExplanationTier, string][] = [['age_5_7', '5–7 ans'], ['age_8_10', '8–10 ans'], ['age_11_13', '11–13 ans'], ['high_school', 'Lycée'], ['undergrad', 'Fac']];
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]!));
const frPunct = (s: string) => s.replace(/ ([?!:;»])/g, '\u00A0$1').replace(/(«) /g, '$1\u00A0');
const escFr = (s: string) => esc(frPunct(s));
type Stage = 'adult' | 'sharing' | 'practical';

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
    private hooks: { tier: (index: number) => void; close: () => void; stop: () => void; jump: (id: string) => void; object: (id: string) => void; format: (copy: string) => string; label: (id: string) => string; mode: 'duo' | 'kid'; related: (node: MechanismNode) => Array<{ id: string; title: string }> }) { this.mode = hooks.mode; }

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
  private references(): string {
    const e = this.experience!;
    const n = this.node!;
    const related = this.hooks.related(n);
    const examples = [...new Set(n.observables.filter(o => o.object !== this.experience!.object).map(o => o.object))];
    const myth = n.common_myths[0];
    const deepen = this.tier >= 3 ? e.tiers[TIERS[this.tier][0]].explanation : '';
    const pills = [...related.map(({id,title}) => `<button type="button" class="lesson-pill" data-jump="${esc(id)}">${esc(title)}</button>`), ...examples.map(object => `<button type="button" class="lesson-pill" data-object="${esc(object)}">${esc(this.hooks.label(object))}</button>`)].join('');
    return `<div class="lesson-extras">
      ${myth ? `<section class="lesson-myth"><h3>Idée reçue</h3><p>${this.hooks.format(myth)}</p></section>` : ''}
      ${deepen ? `<details><summary>Approfondir</summary><div class="lesson-math">${this.hooks.format(frPunct(deepen))}</div></details>` : ''}
      ${pills ? `<div class="lesson-related">${pills}</div>` : ''}
    </div>`;
  }
  private render(): void {
    const e = this.experience!, flow = e.flow, child = flow.sharing[TIERS[this.tier][0]], a = flow.follow_up;
    // Detach before replacing the stage, keeping all diagram/pin controls alive.
    this.diagram.remove();
    const duo = this.mode === 'duo';
    let body = '';
    if (this.stage === 'adult') body = `<p class="lesson-role"><span class="step-number">1</span> Pour vous</p><h2 id="lesson-heading" tabindex="-1">${escFr(e.title)}</h2>
      <p class="lesson-lead">${escFr(flow.key_idea)}</p><p class="lesson-detail">${escFr(flow.adult_detail)}</p>${this.references()}<div id="lesson-visual"></div>`;
    else if (this.stage === 'sharing') body = `<div class="lesson-stage-head"><p class="lesson-role"><span class="step-number">${duo ? 2 : 1}</span>${this.mode === 'kid' ? 'À toi de jouer' : this.tier < 3 ? 'Avec l’enfant' : 'Explorer ensemble'}</p>
      </div>
      <h2 id="lesson-heading" tabindex="-1">${this.tier < 3 ? 'À raconter avec vos mots' : 'Une idée à discuter'}</h2>
      <p class="lesson-lead">${escFr(child.script)}</p>
      <p class="lesson-invitation">${escFr(child.invitation)}</p><div id="lesson-visual"></div>
      ${duo ? `<details class="lesson-myth"><summary>Si l’enfant propose une autre idée</summary><p>${escFr(child.support)}</p></details>` : `<details class="lesson-answer"><summary>Voir une explication</summary><p>${escFr(child.support)}</p></details>`}
      ${flow.extension && !a ? `<details><summary>${escFr(flow.extension.question)}</summary><p>${escFr(flow.extension.explanation)}</p></details>` : ''}`;
    else if (a) body = `<p class="lesson-role"><span class="step-number">${duo ? 3 : 2}</span> ${{observation:'Observer',experiment:'Essayer',model:'Construire un modèle'}[a.kind]} · ${esc(a.duration)}</p>
      <h2 id="lesson-heading" tabindex="-1">${escFr(a.title)}</h2><p>${escFr(a.conditions)}</p>
      <p class="lesson-precaution" role="note">${escFr(a.safety)}</p>
      ${a.materials.length ? `<h3>À préparer</h3><ul>${a.materials.map(s => `<li>${escFr(s)}</li>`).join('')}</ul>` : ''}
      <ol class="lesson-steps">${a.steps.map(s => `<li>${escFr(s)}</li>`).join('')}</ol>
      <h3>Ce que l’on peut remarquer</h3><p>${escFr(a.notice)}</p>
      <p class="lesson-interpretation">${escFr(a.interpretation)} <span class="lesson-muted">${escFr(a.limits)}</span></p>
      ${flow.extension ? `<details><summary>${escFr(flow.extension.question)}</summary><p>${escFr(flow.extension.explanation)}</p></details>` : ''}
      `;
    this.root.dataset.stage = this.stage;
    this.root.innerHTML = body;
    const topicPicker = document.getElementById('card-switcher');
    if (topicPicker && !topicPicker.hidden) this.root.append(topicPicker);
    const visual = this.root.querySelector('#lesson-visual');
    if (visual) visual.append(this.diagram);
    const hideBack = this.stage === 'adult' || (!duo && this.stage === 'sharing');
    this.footer.innerHTML = `<button type="button" class="lesson-back" id="lesson-back" ${hideBack ? 'hidden' : ''}>← ${this.stage === 'sharing' ? 'Pour vous' : 'Explication'}</button>
      <button type="button" class="lesson-next" id="lesson-next">${this.stage === 'adult' ? 'Avec l’enfant →' : this.stage === 'sharing' && a ? `${a.kind === 'observation' ? 'Observer dans le réel' : a.kind === 'model' ? 'Construire le modèle' : 'Faire l’expérience'} →` : 'Terminer la découverte'}</button>
      ${this.stage === 'sharing' && a ? '<button type="button" class="lesson-skip" id="lesson-finish">Terminer ici</button>' : ''}`;
    this.footer.querySelector('#lesson-next')!.addEventListener('click', () => this.stage === 'adult' ? this.go('sharing') : this.stage === 'sharing' && a ? this.go('practical') : this.hooks.close());
    this.footer.querySelector('#lesson-back')!.addEventListener('click', () => this.go(this.stage === 'practical' ? 'sharing' : 'adult'));
    this.footer.querySelector('#lesson-finish')?.addEventListener('click', this.hooks.close);
    this.root.querySelectorAll<HTMLButtonElement>('[data-jump]').forEach(b => b.onclick = () => this.hooks.jump(b.dataset.jump!));
    this.root.querySelectorAll<HTMLButtonElement>('[data-object]').forEach(b => b.onclick = () => {
      this.hooks.object(b.dataset.object!);
    });
  }
}
