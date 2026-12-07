export type ExplanationTier =
  | "age_5_7"
  | "age_8_10"
  | "age_11_13"
  | "high_school"
  | "undergrad";

export const TIER_LIST: ReadonlyArray<{ key: ExplanationTier; label: string; shortLabel: string }> = [
  { key: "age_5_7", label: "Ages 5–7", shortLabel: "5–7" },
  { key: "age_8_10", label: "Ages 8–10", shortLabel: "8–10" },
  { key: "age_11_13", label: "Ages 11–13", shortLabel: "11–13" },
  { key: "high_school", label: "High School", shortLabel: "HS" },
  { key: "undergrad", label: "Undergrad", shortLabel: "UG" }
];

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
  object: string;
  display_name: string;
  synonyms: string[];
  detector_aliases: string[];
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

export interface RawDetection {
  rawLabel: string;
  ontologyObject: string;
  displayName: string;
  score: number;
  box: NormalizedBox;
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
}

export interface ScoredStage2Candidate {
  candidate: Stage2StateCandidate;
  score: number;
}

export type Stage2Decision =
  | { kind: "resolved"; chosen: Stage2StateCandidate; score: number; ranked: ScoredStage2Candidate[] }
  | { kind: "disambiguate"; ranked: ScoredStage2Candidate[] }
  | { kind: "abstain"; reason: string };
