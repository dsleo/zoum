export type ExplanationTier =
  | "age_5_7"
  | "age_8_10"
  | "age_11_13"
  | "high_school"
  | "undergrad";

export interface AgeProfile {
  tier: ExplanationTier;
  tierIndex: number;
  label: string;
  shortLabel: string;
  maxAge: number;
  tagline: string;
}

export const AGE_PROFILES: ReadonlyArray<AgeProfile> = [
  {
    tier: "age_5_7",
    tierIndex: 0,
    label: "5–7 ans",
    shortLabel: "5–7",
    maxAge: 7,
    tagline: "Bases du quotidien (chaleur, air, pailles, aimants, lumière)"
  },
  {
    tier: "age_8_10",
    tierIndex: 1,
    label: "8–10 ans",
    shortLabel: "8–10",
    maxAge: 10,
    tagline: "Des causes expliquées avec des mots simples"
  },
  {
    tier: "age_11_13",
    tierIndex: 2,
    label: "11–13 ans",
    shortLabel: "11–13",
    maxAge: 13,
    tagline: "Des modèles et des liens entre les phénomènes"
  },
  {
    tier: "high_school",
    tierIndex: 3,
    label: "Lycée",
    shortLabel: "Lycée",
    maxAge: 18,
    tagline: "Lois quantitatives & équations pour tous les mécanismes"
  },
  {
    tier: "undergrad",
    tierIndex: 4,
    label: "Université",
    shortLabel: "Fac",
    maxAge: 99,
    tagline: "Modèles formels, cycles thermodynamiques & équations de champ"
  }
];

export const TIER_LIST = AGE_PROFILES.map((p) => ({
  key: p.tier,
  label: p.label,
  shortLabel: p.shortLabel
}));

export type SafetyLevel = "none" | "caution" | "hazard";
export type AuditStatus = "draft" | "ai_draft" | "reviewed" | "deprecated";

export interface SafetyInfo {
  level: SafetyLevel;
  rules: string[];
}

export interface Observable {
  object: string;
  state: string;
  visual_cue: string;
}

export interface SourceReference {
  title: string;
  author?: string | null;
  locator?: string | null;
  url?: string | null;
}

export interface AuditInfo {
  status: AuditStatus;
  created_by: string;
  created_at: string;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  sources: SourceReference[];
  notes?: string | null;
}

export interface ARCallout {
  id: string;
  position: [number, number];
  labels: Partial<Record<ExplanationTier, string>>;
}

export interface AROverlay {
  primitive: "thermal_flow" | "ray_path" | "cutaway_schematic" | "wave_or_field";
  anchor: "box_2d" | "world_2_5d";
  asset: string;
  animation?: string | null;
  callouts: ARCallout[];
}

export interface SocraticCard {
  kind: "question" | "fact";
  hook: string;
  answer: string;
  curiosity: string;
}

export interface MechanismNode {
  id: string;
  title: string;
  wikidata_id?: string | null;
  physh_id?: string | null;
  domain: string;
  min_age: number;
  prerequisites: string[];
  safety: SafetyInfo;
  common_myths: string[];
  explanations: Partial<Record<ExplanationTier, string | null>>;
  observables: Observable[];
  ar_overlay?: AROverlay | null;
  card?: SocraticCard;
  audit: AuditInfo;
}

export interface GraphArtifact {
  meta: {
    schema_version: string;
    built_at: string;
    content_sha256: string;
    node_count: number;
    observable_count: number;
  };
  nodes: MechanismNode[];
}

export interface ObservableIndexEntry {
  object: string;
  state: string;
  visual_cue: string;
  mechanism_id: string;
  status: AuditStatus;
}

export interface Stage1ObjectEntry {
  continuous_detection?: boolean;
  tap_to_scan?: boolean;
  requires_confirmation?: boolean;
  detection_name?: string;
  recognition_review?: string;
  object: string;
  display_name: string;
  synonyms: string[];
  detector_aliases: string[];
  min_age: number;
  state_count: number;
  requires_stage2: boolean;
  direct_mechanism_id: string | null;
}

export interface Stage2StateCandidate {
  state: string;
  visual_cue: string;
  clip_prompt: string;
  mechanism_id: string;
  mechanism_title: string;
  min_age: number;
  status: AuditStatus;
}

export interface Stage1Manifest {
  schema_version: string;
  objects: Stage1ObjectEntry[];
}

export interface Stage2Manifest {
  schema_version: string;
  multi_state_objects: Record<string, Stage2StateCandidate[]>;
}

/** Normalized bounding box in [0..1] viewport/frame coordinates. */
export interface NormalizedBox {
  x: number; // left
  y: number; // top
  w: number; // width
  h: number; // height
}

export interface ClassCandidate {
  ontologyObject: string;
  displayName: string;
  score: number;
}

export interface RawDetection {
  rawLabel: string;
  ontologyObject: string;
  displayName: string;
  score: number;
  box: NormalizedBox;
  /** Optional top-k competing ontology class scores emitted for this same spatial box. */
  classCandidates?: ClassCandidate[];
}

export interface TrackedObject {
  trackId: number;
  ontologyObject: string;
  displayName: string;
  score: number;
  box: NormalizedBox;
  centerX: number;
  centerY: number;
  hits: number;
  missed: number;
  confirmed: boolean;
  /** Top smoothed competing candidates on this physical object (used for tiebreak / modal). */
  candidates?: ClassCandidate[];
  /** True when the tracker is hesitating between 2+ close classes and needs verification/choice. */
  uncertain?: boolean;
  /** True once 1-shot MobileCLIP verification has already been attempted on this track. */
  clipVerified?: boolean;
}

export interface ScoredStage2Candidate {
  candidate: Stage2StateCandidate;
  score: number;
}

export type Stage2Decision =
  | { kind: "resolved"; chosen: Stage2StateCandidate; score: number; ranked: ScoredStage2Candidate[] }
  | { kind: "disambiguate"; ranked: ScoredStage2Candidate[] }
  | { kind: "abstain"; reason: string };

export interface FrenchMechanismOverlay {
  title: string;
  card?: SocraticCard;
  safety_rules: string[];
  common_myths: string[];
  explanations: Partial<Record<ExplanationTier, string>>;
  observables: Record<string, string>;
  callouts?: Record<string, Partial<Record<ExplanationTier, string>>>;
}

export interface FrenchBundle {
  object_aliases?: Record<string, string[]>;
  schema_version: string;
  locale: string;
  domains: Record<string, string>;
  objects: Record<string, string>;
  states: Record<string, string>;
  mechanisms: Record<string, FrenchMechanismOverlay>;
}
