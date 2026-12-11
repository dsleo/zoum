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
