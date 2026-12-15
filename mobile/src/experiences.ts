import type { ARCallout, AuditStatus, ExplanationTier, MechanismNode, SourceReference } from './types.ts';

export interface FollowUp {
  kind: 'observation' | 'experiment' | 'model';
  title: string; duration: string; conditions: string; materials: string[];
  steps: string[]; notice: string; interpretation: string; limits: string;
  safety: string; sources: string[]; status: AuditStatus;
}
export interface LessonFlow {
  key_idea: string; adult_detail: string;
  sharing: Record<ExplanationTier, { script: string; invitation: string; support: string }>;
  follow_up: FollowUp | null;
  extension: { question: string; explanation: string } | null;
}

export interface Experience {
  id: string;
  object: string;
  state: string;
  mechanism_id: string;
  title: string;
  min_age: number;
  tiers: Record<ExplanationTier, { explanation: string }>;
  flow: LessonFlow;
  myth?: string | null;
  safety: string;
  review: { status: AuditStatus; reviewed_by: string | null; reviewed_at: string | null; content_sha256: string | null };
  content_sha256: string;
  claims: Record<string, string>;
  sources: SourceReference[];
  visual: { asset: string; status: AuditStatus; callouts: ARCallout[] };
}

export function isExperienceEligible(experience: Experience, node: MechanismNode | undefined, maxAge: number, reviewedOnly: boolean): boolean {
  return !!node && node.id === experience.mechanism_id && experience.min_age <= maxAge &&
    node.audit.status !== 'deprecated' && (!reviewedOnly || (
      node.audit.status === 'reviewed' && experience.review.status === 'reviewed' &&
      experience.visual.status === 'reviewed' && !!experience.review.reviewed_by &&
      (!experience.flow.follow_up || experience.flow.follow_up.status === 'reviewed') &&
      !!experience.review.reviewed_at && experience.review.content_sha256 === experience.content_sha256
    ));
}

export function normalizeSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').replace(/[-_’']/g, ' ').replace(/\s+/g, ' ').trim();
}

export const PRIMARY_STATE_BY_OBJECT: Record<string, string> = {
  refrigerator: 'warm_rear_panel',
  microwave_oven: 'heating_food_while_plate_stays_cool',
  sky: 'blue_sky',
  glass_of_water: 'bent_straw',
  pot_of_water: 'rolling_boil',
  plastic_bottle: 'capped_resists_crushing'
};

/** Place the strongest, most iconic phenomenon for an object first. */
export function orderObjectCandidates<T extends { state: string }>(objectId: string, candidates: T[]): T[] {
  const primary = PRIMARY_STATE_BY_OBJECT[objectId];
  if (!primary) return [...candidates];
  return [...candidates].sort((a, b) => (a.state === primary ? -1 : b.state === primary ? 1 : 0));
}

/** Adults (Duo) and high school / university learners pick from the phenomenon modal first;
 * autonomous younger kids (5–7, 8–10, 11–13) open the strongest phenomenon right away. */
export function shouldShowDiscoveryModalFirst(mode: 'duo' | 'kid', ageProfileIndex: number): boolean {
  return mode === 'duo' || ageProfileIndex >= 3;
}

/** Early readers (5–7 and 8–10) exploring autonomously get a visual-first, audio-first layout. */
export function isYoungAutonomousKid(mode: 'duo' | 'kid', tierIndex: number): boolean {
  return mode === 'kid' && tierIndex <= 1;
}

export function searchExperiences(experiences: Experience[], query: string, names: Record<string, string>, aliases: Map<string, string[]>, nodes: Map<string, MechanismNode>): Experience[] {
  const q = normalizeSearch(query);
  return experiences.filter(e => !q || normalizeSearch([
    names[e.object], e.object, e.title, e.state, nodes.get(e.mechanism_id)?.title,
    ...(aliases.get(e.object) ?? [])
  ].join(' ')).includes(q)).sort((a, b) => {
    const priority = (e: Experience) => e.object === 'microwave_oven' && e.mechanism_id === 'dielectric_heating' || e.object === 'refrigerator' && e.mechanism_id === 'vapor_compression_cycle' ? -1 : 0;
    return priority(a) - priority(b) || (names[a.object] ?? a.object).localeCompare(names[b.object] ?? b.object, 'fr');
  });
}
