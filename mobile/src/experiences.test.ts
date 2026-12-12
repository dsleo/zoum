import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  isExperienceEligible,
  isYoungAutonomousKid,
  orderObjectCandidates,
  PRIMARY_STATE_BY_OBJECT,
  searchExperiences,
  shouldShowDiscoveryModalFirst,
  type Experience
} from './experiences.ts';
import type { MechanismNode } from './types.ts';
const root = new URL('../public/edge-bundle/', import.meta.url);
const lessons: Experience[] = JSON.parse(readFileSync(new URL('experiences.fr.json', root), 'utf8')).experiences;
const nodes = new Map<string, MechanismNode>(JSON.parse(readFileSync(new URL('all.json', root), 'utf8')).nodes.map((n: MechanismNode) => [n.id, n]));

describe('object experiences and admission', () => {
  it('covers the whole object/state catalog at every age with object-specific fridge copy', () => {
    expect(lessons).toHaveLength([...nodes.values()].reduce((n, node) => n + node.observables.length, 0));
    const fridge = lessons.find(e => e.id === 'refrigerator__warm_rear_panel')!;
    expect(fridge.flow.sharing.age_5_7.script).toContain('frigo');
    expect(fridge.flow.sharing.age_5_7.script).not.toContain('radiateur');
    expect(isExperienceEligible(fridge, nodes.get(fridge.mechanism_id), 7, false)).toBe(true);
  });
  it('rejects stale approvals and draft visuals in reviewed mode', () => {
    const e = structuredClone(lessons[0]); const node = structuredClone(nodes.get(e.mechanism_id)!);
    node.audit.status = 'reviewed'; e.review = { status: 'reviewed', reviewed_by: 'Reviewer', reviewed_at: '2026-12-09', content_sha256: 'old' }; e.visual.status = 'reviewed';
    expect(isExperienceEligible(e, node, 7, true)).toBe(false);
    e.review.content_sha256 = e.content_sha256;
    expect(isExperienceEligible(e, node, 7, true)).toBe(true);
    e.visual.status = 'ai_draft';
    expect(isExperienceEligible(e, node, 7, true)).toBe(false);
  });
  it('finds aliases without accents while retaining the exact object experience', () => {
    const result = searchExperiences(lessons, 'frigo', { refrigerator: 'Réfrigérateur' }, new Map([['refrigerator', ['frigo']]]), nodes);
    expect(result).toHaveLength(3);
    expect(result.every(e => e.object === 'refrigerator')).toBe(true);
    expect(result[0].mechanism_id).toBe('vapor_compression_cycle');
    expect(searchExperiences(lessons, 'refrigerateur', { refrigerator: 'Réfrigérateur' }, new Map(), nodes)).toHaveLength(3);
  });
  it('orders strongest phenomenon first for every multi-discovery object', () => {
    for (const [obj, primaryState] of Object.entries(PRIMARY_STATE_BY_OBJECT)) {
      const candidates = lessons.filter(e => e.object === obj);
      expect(candidates.length).toBeGreaterThan(1);
      const ordered = orderObjectCandidates(obj, candidates);
      expect(ordered[0].state).toBe(primaryState);
    }
  });
  it('opens strongest phenomenon directly for autonomous kids and keeps selection modal for adults and high school+', () => {
    // Duo (adult-led) always keeps the selection modal
    expect(shouldShowDiscoveryModalFirst('duo', 0)).toBe(true);
    expect(shouldShowDiscoveryModalFirst('duo', 1)).toBe(true);
    expect(shouldShowDiscoveryModalFirst('duo', 2)).toBe(true);
    expect(shouldShowDiscoveryModalFirst('duo', 3)).toBe(true);
    expect(shouldShowDiscoveryModalFirst('duo', 4)).toBe(true);
    // Kid mode: skip modal for 5–7, 8–10, 11–13; keep modal for Lycée (3) & Fac (4)
    expect(shouldShowDiscoveryModalFirst('kid', 0)).toBe(false);
    expect(shouldShowDiscoveryModalFirst('kid', 1)).toBe(false);
    expect(shouldShowDiscoveryModalFirst('kid', 2)).toBe(false);
    expect(shouldShowDiscoveryModalFirst('kid', 3)).toBe(true);
    expect(shouldShowDiscoveryModalFirst('kid', 4)).toBe(true);
    // Visual/audio-first autonomous kid mode applies to 5–7 and 8–10 in Kid mode
    expect(isYoungAutonomousKid('kid', 0)).toBe(true);
    expect(isYoungAutonomousKid('kid', 1)).toBe(true);
    expect(isYoungAutonomousKid('kid', 2)).toBe(false);
    expect(isYoungAutonomousKid('duo', 0)).toBe(false);
  });
});
