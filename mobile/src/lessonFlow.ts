import { wikipediaLinksForMechanism } from './deepenLinks.ts';
import { isYoungAutonomousKid, type Experience } from './experiences.ts';
import { interactiveToyForExperience } from './interactiveToys.ts';
import { keyVariablesForMechanism } from './keyVariables.ts';
import { kidBeatText, kidStoryForExperience, type KidStory } from './kidStories.ts';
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

function hasNotableSafetyHazard(safety: string): boolean {
  return /soleil|aimant|ingestion|chaud|électrique|vapeur|brûl|coupan|verre|laser|aérosol|charnière|démonte|produits ménagers|perce|plomberie/i.test(
    safety
  );
}

function listenBtn(sectionId: string, ariaLabel: string): string {
  return `<button type="button" class="section-audio-btn" data-speak-section="${esc(sectionId)}" aria-label="${esc(ariaLabel)}" aria-pressed="false" title="${esc(ariaLabel)}">
    <svg class="icon-speak" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>
    <svg class="icon-stop" viewBox="0 0 24 24" width="14" height="14" fill="currentColor" hidden aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
  </button>`;
}

function storyChoiceIcon(name: string): string {
  const icons: Record<string, string> = {
    snow: `<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9"/>`,
    flame: `<path d="M12 3c2.5 3.2 5 5.6 5 9.2a5 5 0 0 1-10 0c0-2.1 1-4.1 2.2-5.6.3 1.3 1.1 2.1 2 2.4-.5-2.2-.2-4.3.8-6Z"/>`,
    wind: `<path d="M3 9h11a2.5 2.5 0 1 0-2.5-2.5M3 13h15a2.5 2.5 0 1 1-2.5 2.5M3 17h8"/>`,
    waves: `<path d="M2 8c2-2 4-2 6 0s4 2 6 0 4-2 6 0M2 13c2-2 4-2 6 0s4 2 6 0 4-2 6 0M2 18c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>`,
    layers: `<path d="M12 4 3 9l9 5 9-5-9-5ZM3 14l9 5 9-5"/>`,
    loop: `<path d="M17 4l3 3-3 3"/><path d="M4 11V9a2 2 0 0 1 2-2h14"/><path d="M7 20l-3-3 3-3"/><path d="M20 13v2a2 2 0 0 1-2 2H4"/>`,
    straw: `<path d="M7 21 13 6l5-2"/><path d="M5 13h12"/>`,
    spark: `<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3Z"/>`,
    magnet: `<path d="M6 5v7a6 6 0 0 0 12 0V5h-3.5v7a2.5 2.5 0 0 1-5 0V5H6Z"/><line x1="6" y1="8.5" x2="9.5" y2="8.5"/><line x1="14.5" y1="8.5" x2="18" y2="8.5"/>`,
    balloon: `<ellipse cx="12" cy="10" rx="6.5" ry="7.5"/><path d="M12 17.5v3.5"/>`,
    sun: `<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M2 12h2.5M19.5 12H22M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>`
  };
  const body = icons[name] ?? icons.spark;
  return `<svg class="kid-choice-svg" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/** A calm, focused 3-stage lesson reader: adult brief → shared words & invitation → optional hands-on activity.
 * The diagram is parked in `storage` when not displayed in the active stage so DOM listeners stay intact. */
export class LessonReader {
  stage: LessonStage = 'adult';
  private experience?: Experience;
  private node?: MechanismNode;
  private tier = 0;
  private mode: 'duo' | 'kid' = 'duo';
  private scrollPositions: Partial<Record<LessonStage, number>> = {};
  private toyValues = new Map<string, number>();
  private toyRafId: number | null = null;
  private renderToken = 0;
  private kidBeat: 0 | 1 | 2 = 0;
  private chosenGuessId: string | null = null;
  private activeSpeakingBeat: number | null = null;

  constructor(
    private root: HTMLElement,
    private diagram: HTMLElement,
    private storage: HTMLElement,
    private footer: HTMLElement,
    private hooks: {
      close: () => void;
      finish: () => void;
      stop: () => void;
      speak: (
        sectionId: string,
        text: string | string[],
        button: HTMLButtonElement,
        options?: { onSegmentStart?: (index: number) => void; onEnd?: () => void }
      ) => void;
      focusCallout?: (calloutId: string) => void;
      format: (copy: string) => string;
      label: (id: string) => string;
      mode: 'duo' | 'kid';
      onStageChange?: (stage: LessonStage) => void;
    }
  ) {
    this.mode = hooks.mode;
  }

  open(experience: Experience, node: MechanismNode, tier: number, _siblingCount = 1): void {
    this.experience = experience;
    this.node = node;
    this.tier = tier;
    this.stage = this.mode === 'duo' ? 'adult' : 'sharing';
    this.kidBeat = 0;
    this.chosenGuessId = null;
    this.activeSpeakingBeat = null;
    this.scrollPositions = {};
    this.render();
  }

  public clearSpeakingBeat(): void {
    if (this.activeSpeakingBeat === null) return;
    this.activeSpeakingBeat = null;
    this.root.querySelectorAll<HTMLElement>('.kid-beat-card.is-speaking-beat').forEach((card) => {
      card.classList.remove('is-speaking-beat');
    });
  }

  private setSpeakingBeat(index: number | null, story?: KidStory | null): void {
    this.activeSpeakingBeat = index;
    this.root.querySelectorAll<HTMLElement>('.kid-beat-card').forEach((card) => {
      const idx = Number(card.dataset.beatIndex);
      card.classList.toggle('is-speaking-beat', index !== null && idx === index);
    });
    if (index !== null && story) {
      const calloutId = story.beats[index]?.calloutId;
      if (calloutId) this.hooks.focusCallout?.(calloutId);
    }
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
    const story = kidStoryForExperience(e.id);
    if (story) {
      if (sectionId === 'kid_mystery') return story.mysteryQuestion;
      if (sectionId === 'kid_story_all') {
        return story.beats.map((b) => kidBeatText(b, this.tier));
      }
      if (sectionId.startsWith('kid_beat_')) {
        const idx = Number(sectionId.replace('kid_beat_', ''));
        const beat = story.beats[idx];
        return beat ? kidBeatText(beat, this.tier) : '';
      }
      if (sectionId.startsWith('kid_choice_')) {
        const cid = sectionId.replace('kid_choice_', '');
        const choice = story.choices.find((c) => c.id === cid);
        return choice?.reply ?? '';
      }
    }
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

  private goKidBeat(nextBeat: 0 | 1 | 2): void {
    this.hooks.stop();
    this.activeSpeakingBeat = null;
    this.kidBeat = nextBeat;
    this.render();
    this.root.parentElement!.scrollTop = 0;
    this.root.querySelector<HTMLElement>('#lesson-heading')?.focus({ preventScroll: true });
  }

  private renderKidStory(e: Experience, story: KidStory): string {
    const tabs: Array<{ idx: 0 | 1 | 2; num: string; label: string }> = [
      { idx: 0, num: '1', label: 'Mystère' },
      { idx: 1, num: '2', label: 'Coulisses' },
      { idx: 2, num: '3', label: 'Teste !' }
    ];
    const stepper = `<nav class="kid-story-stepper" role="tablist" aria-label="Étapes de l’histoire">
      ${tabs
        .map(
          (t) => `<button type="button" role="tab" class="kid-step-pill${this.kidBeat === t.idx ? ' is-active' : ''}" data-kid-beat="${t.idx}" aria-selected="${this.kidBeat === t.idx ? 'true' : 'false'}">
            <span class="kid-step-num" aria-hidden="true">${t.num}</span>
            <span>${esc(t.label)}</span>
          </button>`
        )
        .join('')}
    </nav>`;

    if (this.kidBeat === 0) {
      const chosen = story.choices.find((c) => c.id === this.chosenGuessId) ?? null;
      return `
        ${stepper}
        <section class="kid-mystery-card" aria-label="Le mystère à deviner">
          <div class="lesson-card-top">
            <span class="lesson-card-eyebrow is-key">Devine avant de regarder</span>
            ${listenBtn('kid_mystery', 'Écouter la question mystère')}
          </div>
          <h2 id="lesson-heading" class="kid-mystery-question" tabindex="-1">${escFr(story.mysteryQuestion)}</h2>

          <div class="kid-guess-grid" role="group" aria-label="Choisis ton hypothèse">
            ${story.choices
              .map((c) => {
                const isSelected = this.chosenGuessId === c.id;
                return `<button type="button" class="kid-guess-btn${isSelected ? ' is-chosen' : ''}" data-guess-choice="${esc(c.id)}" aria-pressed="${isSelected ? 'true' : 'false'}">
                  <span class="kid-guess-icon">${storyChoiceIcon(c.icon)}</span>
                  <span class="kid-guess-label">${escFr(c.label)}</span>
                </button>`;
              })
              .join('')}
          </div>

          ${
            chosen
              ? `<div class="kid-guess-reply" role="status" aria-live="polite">
                  <div class="kid-guess-reply-row">
                    <p>${escFr(chosen.reply)}</p>
                    ${listenBtn(`kid_choice_${chosen.id}`, 'Réécouter la réponse')}
                  </div>
                </div>`
              : `<p class="kid-guess-hint">Aucune mauvaise réponse — choisis ton idée ou passe directement aux coulisses !</p>`
          }
        </section>`;
    }

    if (this.kidBeat === 1) {
      return `
        ${stepper}
        <h2 id="lesson-heading" class="kid-heading" tabindex="-1">${escFr(e.title)}</h2>

        <div id="lesson-visual"></div>

        <button type="button" class="kid-hero-audio-btn" data-speak-section="kid_story_all" aria-label="Écouter l’histoire en 3 étapes" aria-pressed="false">
          <svg class="icon-speak" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>
          <svg class="icon-stop" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" hidden aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
          <span class="kid-audio-label">Écouter l’histoire</span>
        </button>

        <section class="lesson-script-card kid-beats-panel" aria-label="L’histoire en 3 temps">
          <div class="kid-beats-list">
            ${story.beats
              .map((beat, idx) => {
                const isSpeaking = this.activeSpeakingBeat === idx;
                return `<button type="button" class="kid-beat-card${isSpeaking ? ' is-speaking-beat' : ''}" data-beat-index="${idx}" data-speak-section="kid_beat_${idx}" aria-label="Étape ${beat.step} : ${esc(beat.title)}" aria-pressed="false">
                  <span class="kid-beat-badge" aria-hidden="true">${beat.step}</span>
                  <span class="kid-beat-copy">
                    <strong>${escFr(beat.title)}</strong>
                    <span>${escFr(kidBeatText(beat, this.tier))}</span>
                  </span>
                </button>`;
              })
              .join('')}
          </div>
        </section>`;
    }

    return `
      ${stepper}
      <h2 id="lesson-heading" class="kid-heading" tabindex="-1">${escFr(story.playPrompt)}</h2>
      ${this.toyMarkup()}
      ${e.flow.extension ? `<details class="lesson-extension"><summary>${escFr(e.flow.extension.question)}</summary><p>${escFr(e.flow.extension.explanation)}</p></details>` : ''}`;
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

  private renderDuoStepper(hasPractical: boolean): string {
    const shareLabel = hasPractical ? 'Partager' : this.tier < 3 ? 'Avec l’enfant' : 'Ensemble';
    const steps: Array<{ stage: LessonStage; num: string; label: string }> = [
      { stage: 'adult', num: '1', label: 'Brief' },
      { stage: 'sharing', num: '2', label: shareLabel }
    ];
    if (hasPractical) {
      steps.push({ stage: 'practical', num: '3', label: 'Atelier' });
    }
    return `<nav class="duo-stage-stepper${hasPractical ? ' is-three' : ' is-two'}" role="tablist" aria-label="Étapes de la fiche Duo">
      ${steps
        .map(
          (s) => `<button type="button" role="tab" class="kid-step-pill${this.stage === s.stage ? ' is-active' : ''}" data-duo-stage="${s.stage}" aria-selected="${this.stage === s.stage ? 'true' : 'false'}">
            <span class="kid-step-num" aria-hidden="true">${s.num}</span>
            <span>${esc(s.label)}</span>
          </button>`
        )
        .join('')}
    </nav>`;
  }

  private renderDuoMysteryCard(story: KidStory): string {
    const chosen = story.choices.find((c) => c.id === this.chosenGuessId) ?? null;
    return `<section class="kid-mystery-card is-duo-mystery" aria-label="Question mystère à poser à l’enfant">
      <div class="lesson-card-top">
        <span class="lesson-card-eyebrow is-key">Devinez ensemble</span>
        ${listenBtn('kid_mystery', 'Écouter la question mystère')}
      </div>
      <p class="kid-mystery-question is-duo-q">${escFr(story.mysteryQuestion)}</p>
      <div class="kid-guess-grid" role="group" aria-label="Choisis l’hypothèse de l’enfant">
        ${story.choices
          .map((c) => {
            const isSelected = this.chosenGuessId === c.id;
            return `<button type="button" class="kid-guess-btn${isSelected ? ' is-chosen' : ''}" data-guess-choice="${esc(c.id)}" aria-pressed="${isSelected ? 'true' : 'false'}">
              <span class="kid-guess-icon">${storyChoiceIcon(c.icon)}</span>
              <span class="kid-guess-label">${escFr(c.label)}</span>
            </button>`;
          })
          .join('')}
      </div>
      ${
        chosen
          ? `<div class="kid-guess-reply" role="status" aria-live="polite">
              <div class="kid-guess-reply-row">
                <p>${escFr(chosen.reply)}</p>
                ${listenBtn(`kid_choice_${chosen.id}`, 'Réécouter la réponse')}
              </div>
            </div>`
          : ''
      }
    </section>`;
  }

  private extras(): string {
    const e = this.experience!;
    const n = this.node!;
    const myth = e.myth ?? n.common_myths[0];
    const deepen = this.tier >= 3 ? e.tiers[TIERS[this.tier][0]].explanation : '';
    const wikiLinks = deepen ? wikipediaLinksForMechanism(e.mechanism_id) : [];
    const keyVars = deepen ? keyVariablesForMechanism(e.mechanism_id) : null;
    if (!myth && !deepen) return '';

    const keyVarsMarkup = keyVars
      ? `<section class="lesson-key-vars" aria-label="Variables clés">
          <div class="lesson-key-vars-title">Variables clés</div>
          <ul class="lesson-key-vars-list">
            ${keyVars.variables
              .map(
                (v) => `<li class="lesson-key-var-item">
                  <span class="key-var-symbol">${esc(v.symbol)}</span>
                  <div class="key-var-copy">
                    <strong>${escFr(v.label)}</strong>
                    <span>${escFr(v.effect)}</span>
                  </div>
                </li>`
              )
              .join('')}
          </ul>
          <p class="lesson-key-vars-limit"><strong>Limite du modèle :</strong> ${escFr(keyVars.limit)}</p>
        </section>`
      : '';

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
      ${deepen ? `<details class="lesson-deepen"><summary>Approfondir (${esc(TIERS[this.tier][1])})</summary>${keyVarsMarkup}<div class="lesson-math">${this.hooks.format(deepen)}</div>${wikiMarkup}</details>` : ''}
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
    const story = kidStoryForExperience(e.id);
    const kidStory = youngKid && this.stage === 'sharing' ? story : null;
    const duoMysteryStory = duo && this.stage === 'sharing' && this.tier <= 1 ? story : null;
    const hasToy = interactiveToyForExperience(e.id) !== null;
    const showSafetyBrief = duo && hasNotableSafetyHazard(e.safety);
    let body = '';

    if (this.stage === 'adult') {
      body = `
        ${this.renderDuoStepper(Boolean(a))}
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

        ${
          showSafetyBrief
            ? `<div class="lesson-precaution is-compact" role="note">
                <span class="lesson-card-eyebrow is-safety">${SAFETY_ICON}<span>Précaution</span></span>
                <p>${escFr(e.safety)}</p>
              </div>`
            : ''
        }`;
    } else if (kidStory) {
      body = this.renderKidStory(e, kidStory);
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

        ${flow.extension ? `<details class="lesson-extension"><summary>${escFr(flow.extension.question)}</summary><p>${escFr(flow.extension.explanation)}</p></details>` : ''}`;
    } else if (this.stage === 'sharing') {
      const heading = this.mode === 'kid' ? escFr(e.title) : this.tier < 3 ? 'À raconter avec tes mots' : 'Une idée à discuter';
      // In Duo mode, Stage 1 already showed the animated diagram: show the interactive micro-toy exclusively on Stage 2
      // when available (no duplicate visual!), or fall back to the diagram when the object has no micro-toy.
      const stage2Visual = duo && hasToy ? this.toyMarkup() : `<div id="lesson-visual"></div>${!duo ? this.toyMarkup() : ''}`;
      body = `
        ${duo ? this.renderDuoStepper(Boolean(a)) : '<p class="lesson-role">À toi de jouer</p>'}
        <h2 id="lesson-heading" tabindex="-1">${heading}</h2>

        ${duoMysteryStory ? this.renderDuoMysteryCard(duoMysteryStory) : ''}

        <section class="lesson-script-card">
          <div class="lesson-card-top">
            <span class="lesson-card-eyebrow is-script">${duo ? 'À dire' : 'À comprendre'}</span>
            ${listenBtn('script', 'Écouter le texte à partager')}
          </div>
          <p class="lesson-lead">${escFr(child.script)}</p>
        </section>

        ${stage2Visual}

        ${flow.extension && !a ? `<details class="lesson-extension"><summary>${escFr(flow.extension.question)}</summary><p>${escFr(flow.extension.explanation)}</p></details>` : ''}
        ${!duo ? this.extras() : ''}`;
    } else if (a) {
      body = `
        ${this.renderDuoStepper(true)}
        <div class="lesson-card-top lesson-practical-head">
          <p class="lesson-role">Atelier à deux · ${esc(a.duration)}</p>
          ${listenBtn('practical', 'Écouter les étapes de l’activité')}
        </div>
        <h2 id="lesson-heading" tabindex="-1">${escFr(a.title)}</h2>
        <p class="lesson-conditions">${escFr(a.conditions)}</p>

        ${a.materials.length ? `<section class="lesson-materials is-compact"><h3>À préparer</h3><ul class="lesson-material-chips is-compact">${a.materials.map(s => `<li>${escFr(s)}</li>`).join('')}</ul></section>` : ''}

        <div class="lesson-precaution is-compact" role="note">
          <span class="lesson-card-eyebrow is-safety">${SAFETY_ICON}<span>Précaution</span></span>
          <p>${escFr(a.safety)}</p>
        </div>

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
    this.root.dataset.kidStory = String(Boolean(kidStory));
    this.root.dataset.kidBeat = kidStory ? String(this.kidBeat) : '';
    this.root.innerHTML = body;
    const visual = this.root.querySelector('#lesson-visual');
    if (visual) visual.append(this.diagram);

    // Lazily load KaTeX + stylesheet only when equations are rendered (Lycée / Fac)
    if (!isKatexLoaded() && this.root.querySelector('.katex-pending')) {
      const deepenRaw = this.tier >= 3 ? e.tiers[TIERS[this.tier][0]].explanation : '';
      const mythRaw = e.myth ?? this.node?.common_myths[0] ?? '';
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

    const hideBack = kidStory
      ? this.kidBeat === 0
      : this.stage === 'adult' || (!duo && this.stage === 'sharing');
    const backLabel = kidStory
      ? (this.kidBeat === 2 ? 'Coulisses' : 'Mystère')
      : this.stage === 'sharing'
        ? 'Brief'
        : this.tier < 3 ? 'Avec l’enfant' : 'Ensemble';
    const isFinal = kidStory
      ? this.kidBeat === 2
      : this.stage === 'practical' || (this.stage === 'sharing' && !a);
    const nextLabel = kidStory
      ? (this.kidBeat === 0 ? 'Voir les coulisses →' : this.kidBeat === 1 ? 'Teste toi-même →' : 'J’ai compris ✓')
      : this.stage === 'adult'
        ? (this.tier < 3 ? 'Avec l’enfant →' : 'Explorer ensemble →')
        : this.stage === 'sharing' && a
          ? 'Atelier à deux →'
          : youngKid ? 'J’ai compris ✓' : 'Terminer ✓';

    this.footer.innerHTML = `
      <button type="button" class="lesson-back" id="lesson-back" ${hideBack ? 'hidden' : ''}>← ${backLabel}</button>
      <button type="button" class="lesson-next${isFinal ? ' is-finish' : ''}" id="lesson-next">${nextLabel}</button>`;

    this.footer.querySelector('#lesson-next')!.addEventListener('click', () => {
      if (kidStory) {
        if (this.kidBeat === 0) this.goKidBeat(1);
        else if (this.kidBeat === 1) this.goKidBeat(2);
        else this.hooks.finish();
        return;
      }
      if (this.stage === 'adult') this.go('sharing');
      else if (this.stage === 'sharing' && a) this.go('practical');
      else this.hooks.finish();
    });
    this.footer.querySelector('#lesson-back')!.addEventListener('click', () => {
      if (kidStory) {
        if (this.kidBeat === 2) this.goKidBeat(1);
        else if (this.kidBeat === 1) this.goKidBeat(0);
        return;
      }
      this.go(this.stage === 'practical' ? 'sharing' : 'adult');
    });

    if (duo) {
      this.root.querySelectorAll<HTMLButtonElement>('[data-duo-stage]').forEach((tab) => {
        tab.addEventListener('click', () => {
          const next = tab.dataset.duoStage as LessonStage | undefined;
          if (next && next !== this.stage) this.go(next);
        });
      });
    }

    const activeGuessStory = kidStory ?? duoMysteryStory;
    if (kidStory) {
      this.root.querySelectorAll<HTMLButtonElement>('[data-kid-beat]').forEach((tab) => {
        tab.addEventListener('click', () => {
          const next = Number(tab.dataset.kidBeat) as 0 | 1 | 2;
          if (next === 0 || next === 1 || next === 2) this.goKidBeat(next);
        });
      });
    }

    if (activeGuessStory) {
      this.root.querySelectorAll<HTMLButtonElement>('[data-guess-choice]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const cid = btn.dataset.guessChoice ?? '';
          if (!cid) return;
          this.chosenGuessId = cid;
          const choice = activeGuessStory.choices.find((c) => c.id === cid);
          this.render();
          if (choice) {
            const replyBtn = this.root.querySelector<HTMLButtonElement>(`[data-speak-section="kid_choice_${cid}"]`);
            if (replyBtn) {
              this.hooks.speak(`kid_choice_${cid}`, choice.reply, replyBtn);
            }
          }
        });
      });
    }

    this.root.querySelectorAll<HTMLButtonElement>('[data-speak-section]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.speakSection ?? '';
        const text = this.textForSection(id);
        const hasContent = Array.isArray(text) ? text.some((s) => s.trim().length > 0) : text.trim().length > 0;
        if (!hasContent) return;
        if (id === 'kid_story_all' && kidStory) {
          this.hooks.speak(id, text, btn, {
            onSegmentStart: (segIdx) => this.setSpeakingBeat(segIdx, kidStory),
            onEnd: () => this.clearSpeakingBeat()
          });
          return;
        }
        if (id.startsWith('kid_beat_') && kidStory) {
          const beatIdx = Number(id.replace('kid_beat_', ''));
          this.hooks.speak(id, text, btn, {
            onSegmentStart: () => this.setSpeakingBeat(beatIdx, kidStory),
            onEnd: () => this.clearSpeakingBeat()
          });
          return;
        }
        this.hooks.speak(id, text, btn);
      });
    });

    this.hooks.onStageChange?.(this.stage);
  }
}
