"""Deterministic compiler and CLI audit/coverage reporter for the Mechanism Graph."""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import yaml


REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from tools.experiences import compile_experiences
from tools.models import ALL_TIERS, SCHEMA_VERSION, MechanismNode, export_json_schema
from tools.ar_illustrations import generate_object_ar_illustrations
from tools.validate import (
    ValidationIssue,
    ValidationReport,
    print_validation_report,
    validate_repository,
)


def compute_content_sha256(nodes_payload: list[dict]) -> str:
    """Compute a deterministic SHA-256 digest of the sorted nodes payload."""
    canonical_bytes = json.dumps(
        nodes_payload,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    ).encode("utf-8")
    return hashlib.sha256(canonical_bytes).hexdigest()


def _serialize_nodes(nodes: list[MechanismNode]) -> list[dict]:
    sorted_nodes = sorted(nodes, key=lambda n: n.id)
    return [n.model_dump(mode="json") for n in sorted_nodes]


def _build_graph_artifact(nodes: list[MechanismNode], built_at: str) -> dict:
    serialized = _serialize_nodes(nodes)
    observable_count = sum(len(node["observables"]) for node in serialized)
    return {
        "meta": {
            "schema_version": SCHEMA_VERSION,
            "built_at": built_at,
            "content_sha256": compute_content_sha256(serialized),
            "node_count": len(serialized),
            "observable_count": observable_count,
        },
        "nodes": serialized,
    }


def _build_observable_index(nodes: list[MechanismNode]) -> list[dict]:
    entries: list[dict] = []
    for node in sorted(nodes, key=lambda n: n.id):
        if node.audit.status == "deprecated":
            continue
        for obs in node.observables:
            entries.append(
                {
                    "object": obs.object,
                    "state": obs.state,
                    "visual_cue": obs.visual_cue,
                    "mechanism_id": node.id,
                    "status": node.audit.status,
                }
            )
    entries.sort(key=lambda e: (e["object"], e["state"], e["mechanism_id"]))
    return entries


# Tight, precision-oriented mapping from COCO detector labels to canonical ontology objects.
COCO_DETECTOR_ALIASES: dict[str, list[str]] = {
    "refrigerator": ["refrigerator"],
    "microwave_oven": ["microwave"],
    "glass_of_water": ["cup", "wine glass"],
    "plastic_bottle": ["bottle"],
    "metal_spoon": ["spoon"],
    "pot_of_water": ["bowl", "pot"],
    "cast_iron_pan": ["frying pan", "skillet"],
    "induction_cooktop": ["oven"],
    "tea_kettle": ["kettle"],
    "toaster": ["toaster"],
    "hair_dryer": ["hair drier"],
    "tv_screen": ["tv"],
    "laptop_screen": ["laptop"],
    "sink": ["sink"],
    "kite": ["kite"],
    "airplane": ["airplane"],
}


def _build_edge_stage_manifests(
    nodes: list[MechanismNode], objects_vocab: dict[str, dict]
) -> tuple[dict, dict]:
    """Compile Stage 1 (unique objects) and Stage 2 (multi-state objects) manifests."""
    by_object: dict[str, list[dict]] = defaultdict(list)
    for node in sorted(nodes, key=lambda n: n.id):
        if node.audit.status == "deprecated":
            continue
        for obs in node.observables:
            display_name = objects_vocab.get(obs.object, {}).get(
                "display_name", obs.object.replace("_", " ")
            )
            by_object[obs.object].append(
                {
                    "state": obs.state,
                    "visual_cue": obs.visual_cue,
                    "clip_prompt": f"a photo of {display_name.lower()}: {obs.visual_cue.lower()}",
                    "mechanism_id": node.id,
                    "mechanism_title": node.title,
                    "min_age": node.min_age,
                    "status": node.audit.status,
                }
            )

    stage1_items: list[dict] = []
    stage2_items: dict[str, list[dict]] = {}

    for obj_id in sorted(by_object):
        states = sorted(
            by_object[obj_id], key=lambda s: (s["state"], s["mechanism_id"])
        )
        vocab_entry = objects_vocab.get(obj_id, {})
        stage1_items.append(
            {
                "object": obj_id,
                "display_name": vocab_entry.get("display_name", obj_id),
                "synonyms": vocab_entry.get("synonyms", []),
                "detector_aliases": COCO_DETECTOR_ALIASES.get(obj_id, []),
                "min_age": min(s["min_age"] for s in states),
                "state_count": len(states),
                "requires_stage2": len(states) > 1,
                "direct_mechanism_id": states[0]["mechanism_id"]
                if len(states) == 1
                else None,
            }
        )
        if len(states) > 1:
            stage2_items[obj_id] = states

    stage1 = {"schema_version": SCHEMA_VERSION, "objects": stage1_items}
    stage2 = {"schema_version": SCHEMA_VERSION, "multi_state_objects": stage2_items}
    return stage1, stage2


def _write_json(path: Path, payload: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )


def _load_and_validate_locale(
    locale_path: Path,
    report: ValidationReport,
    active_nodes: list[MechanismNode],
) -> dict | None:
    """Load an i18n YAML overlay (e.g. i18n/fr.yaml) and verify 100% coverage."""
    if not locale_path.exists():
        return None

    raw = yaml.safe_load(locale_path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        report.errors.append(
            ValidationIssue("error", "I18N_INVALID", str(locale_path), "Locale file must be a YAML mapping.")
        )
        return None

    domains_map = raw.get("domains") or {}
    objects_map = raw.get("objects") or {}
    states_map = raw.get("states") or {}
    mechs_map = raw.get("mechanisms") or {}

    for domain_id in sorted(report.domains):
        if not domains_map.get(domain_id):
            report.errors.append(
                ValidationIssue("error", "I18N_MISSING", str(locale_path), f"Missing domain translation: {domain_id}")
            )

    for obj_id in sorted(report.objects):
        if not objects_map.get(obj_id):
            report.errors.append(
                ValidationIssue("error", "I18N_MISSING", str(locale_path), f"Missing object translation: {obj_id}")
            )

    for node in sorted(active_nodes, key=lambda n: n.id):
        m = mechs_map.get(node.id)
        if not isinstance(m, dict):
            report.errors.append(
                ValidationIssue("error", "I18N_MISSING", str(locale_path), f"Missing mechanism translation: {node.id}")
            )
            continue

        if not m.get("title"):
            report.errors.append(
                ValidationIssue("error", "I18N_MISSING", str(locale_path), f"Missing title for {node.id}")
            )

        card = m.get("card")
        if not isinstance(card, dict) or card.get("kind") not in ("question", "fact") or not card.get("hook") or not card.get("answer") or not card.get("curiosity"):
            report.errors.append(
                ValidationIssue(
                    "error",
                    "I18N_MISSING",
                    str(locale_path),
                    f"{node.id}: missing or incomplete Socratic card (kind/hook/answer/curiosity)",
                )
            )

        fr_rules = m.get("safety_rules") if isinstance(m.get("safety_rules"), list) else []
        if len(fr_rules) != len(node.safety.rules):
            report.errors.append(
                ValidationIssue(
                    "error",
                    "I18N_MISMATCH",
                    str(locale_path),
                    f"{node.id}: safety_rules count mismatch ({len(fr_rules)} vs {len(node.safety.rules)})",
                )
            )

        fr_myths = m.get("common_myths") if isinstance(m.get("common_myths"), list) else []
        if len(fr_myths) != len(node.common_myths):
            report.errors.append(
                ValidationIssue(
                    "error",
                    "I18N_MISMATCH",
                    str(locale_path),
                    f"{node.id}: common_myths count mismatch ({len(fr_myths)} vs {len(node.common_myths)})",
                )
            )

        fr_exps = m.get("explanations") or {}
        for tier in ALL_TIERS:
            if getattr(node.explanations, tier) is not None and not fr_exps.get(tier):
                report.errors.append(
                    ValidationIssue("error", "I18N_MISSING", str(locale_path), f"{node.id}: missing explanation tier {tier}")
                )

        fr_obs = m.get("observables") or {}
        for obs in node.observables:
            if not states_map.get(obs.state):
                report.errors.append(
                    ValidationIssue("error", "I18N_MISSING", str(locale_path), f"Missing state translation: {obs.state}")
                )
            key = f"{obs.object}::{obs.state}"
            if not fr_obs.get(key):
                report.errors.append(
                    ValidationIssue("error", "I18N_MISSING", str(locale_path), f"{node.id}: missing observable cue {key}")
                )

        if node.ar_overlay is not None:
            fr_callouts = m.get("callouts") or {}
            for callout in node.ar_overlay.callouts:
                c_labels = fr_callouts.get(callout.id)
                if not isinstance(c_labels, dict):
                    report.errors.append(
                        ValidationIssue("error", "I18N_MISSING", str(locale_path), f"{node.id}: missing callout {callout.id}")
                    )
                    continue
                for tier in callout.labels:
                    if not c_labels.get(tier):
                        report.errors.append(
                            ValidationIssue(
                                "error",
                                "I18N_MISSING",
                                str(locale_path),
                                f"{node.id}: missing callout {callout.id}.{tier}",
                            )
                        )

    return {
        "schema_version": SCHEMA_VERSION,
        "locale": "fr",
        "object_aliases": raw.get("object_aliases", {}),
        "domains": domains_map,
        "objects": objects_map,
        "states": states_map,
        "mechanisms": mechs_map,
    }


def print_audit_coverage_report(report: ValidationReport, observable_index: list[dict]) -> None:
    nodes = [report.nodes[nid] for nid in sorted(report.nodes)]
    print("\n=== Everyday World Mechanism Graph — Audit & Coverage Report ===")

    # 1. Breakdown by domain and audit.status
    by_domain: dict[str, Counter[str]] = defaultdict(Counter)
    status_totals: Counter[str] = Counter()
    for node in nodes:
        by_domain[node.domain][node.audit.status] += 1
        status_totals[node.audit.status] += 1

    print("\n1. Nodes by Domain & Audit Status:")
    print(f"   {'Domain':<28} {'total':>5} {'reviewed':>8} {'ai_draft':>8} {'draft':>6} {'depr':>5}")
    print("   " + "-" * 64)
    for domain_id in sorted(by_domain):
        counts = by_domain[domain_id]
        total = sum(counts.values())
        print(
            f"   {domain_id:<28} {total:>5} {counts['reviewed']:>8} "
            f"{counts['ai_draft']:>8} {counts['draft']:>6} {counts['deprecated']:>5}"
        )
    print("   " + "-" * 64)
    print(
        f"   {'TOTAL':<28} {len(nodes):>5} {status_totals['reviewed']:>8} "
        f"{status_totals['ai_draft']:>8} {status_totals['draft']:>6} {status_totals['deprecated']:>5}"
    )

    # 2. Explanation tier coverage matrix
    print("\n2. Explanation Tier Coverage Matrix:")
    header = f"   {'Mechanism ID':<28} {'Status':<10} {'5-7':^5} {'8-10':^5} {'11-13':^5} {'HS':^5} {'UG':^5} {'AR':^4}"
    print(header)
    print("   " + "-" * (len(header) - 3))
    for node in nodes:
        marks = [
            "Y" if getattr(node.explanations, tier) is not None else "."
            for tier in ALL_TIERS
        ]
        ar_mark = "Y" if node.ar_overlay is not None else "."
        print(
            f"   {node.id:<28} {node.audit.status:<10} "
            f"{marks[0]:^5} {marks[1]:^5} {marks[2]:^5} {marks[3]:^5} {marks[4]:^5} {ar_mark:^4}"
        )

    # 3. DAG depth & unique observable triggers
    max_depth = max(report.depths.values()) if report.depths else 0
    unique_triggers = {(entry["object"], entry["state"]) for entry in observable_index}
    unique_objects = {entry["object"] for entry in observable_index}
    print("\n3. Graph Summary:")
    print(f"   DAG max prerequisite depth : {max_depth}")
    print(f"   Unique (object, state)     : {len(unique_triggers)}")
    print(f"   Unique everyday objects    : {len(unique_objects)}")


def build_repository(
    root: Path = REPO_ROOT,
    *,
    built_at: str | None = None,
    quiet: bool = False,
) -> tuple[ValidationReport, dict[str, Path]]:
    """Validate and compile all schema and dist artifacts."""
    report = validate_repository(root)
    if not quiet:
        print_validation_report(report)
    if not report.ok:
        return report, {}

    timestamp = built_at or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    schema_path = root / "schema" / "mechanism.schema.json"
    export_json_schema(schema_path)

    all_active_nodes = [
        node
        for node in report.nodes.values()
        if node.audit.status != "deprecated"
    ]
    canon_nodes = [
        node
        for node in report.nodes.values()
        if node.audit.status == "reviewed"
    ]

    dist_dir = root / "dist"
    canon_path = dist_dir / "canon.json"
    all_path = dist_dir / "all.json"
    observable_index_path = dist_dir / "observable_index.json"
    stage1_path = dist_dir / "stage1_objects.json"
    stage2_path = dist_dir / "stage2_states.json"

    canon_artifact = _build_graph_artifact(canon_nodes, timestamp)
    all_artifact = _build_graph_artifact(all_active_nodes, timestamp)
    observable_index = _build_observable_index(all_active_nodes)
    stage1_manifest, stage2_manifest = _build_edge_stage_manifests(
        all_active_nodes, report.objects
    )

    experience_payload = compile_experiences(root, all_active_nodes)
    lesson_ages = {}
    for item in experience_payload["experiences"]:
        lesson_ages[item["object"]] = min(lesson_ages.get(item["object"], 99), item["min_age"])
    for item in stage1_manifest["objects"]:
        item["min_age"] = lesson_ages.get(item["object"], item["min_age"])
        item["continuous_detection"] = item["object"] not in {"cast_iron_pan", "tea_kettle", "sky"} and bool(item["detector_aliases"])
        item["tap_to_scan"] = True
        item["recognition_review"] = "unvalidated"
        item["requires_confirmation"] = item["object"] in {"induction_cooktop", "pot_of_water", "glass_of_water", "plastic_bottle", "metal_spoon", "tv_screen", "laptop_screen"}
        item["detection_name"] = {"induction_cooktop": "Four ou plaque", "pot_of_water": "Récipient", "glass_of_water": "Verre ou tasse", "plastic_bottle": "Bouteille", "metal_spoon": "Cuillère", "tv_screen": "Écran", "laptop_screen": "Ordinateur"}.get(item["object"], item["display_name"])

    capture_path = root / 'vocabulary/capture.yaml'
    if capture_path.exists():
        registry = yaml.safe_load(capture_path.read_text())['objects']
        if set(registry) != {item['object'] for item in stage1_manifest['objects']}:
            raise ValueError('Capture registry must cover the active object catalog exactly')
        for item in stage1_manifest['objects']:
            capture = registry[item['object']]
            if capture['recognition_review'] == 'validated' and not (capture.get('validation_devices') and capture.get('validation_dataset')):
                raise ValueError('Capture approval requires device and evaluation dataset evidence')
            item.update(capture)

    experiences_path = dist_dir / "experiences.fr.json"
    _write_json(experiences_path, experience_payload)
    _write_json(canon_path, canon_artifact)
    _write_json(all_path, all_artifact)
    _write_json(observable_index_path, observable_index)
    _write_json(stage1_path, stage1_manifest)
    _write_json(stage2_path, stage2_manifest)

    fr_path: Path | None = None
    fr_yaml = root / "i18n" / "fr.yaml"
    fr_payload = _load_and_validate_locale(fr_yaml, report, all_active_nodes)
    if not report.ok:
        if not quiet:
            print_validation_report(report)
        return report, {}
    if fr_payload is not None:
        fr_path = dist_dir / "fr.json"
        _write_json(fr_path, fr_payload)

    # Sync immutable Edge Bundle into mobile app public assets if mobile/ exists
    mobile_bundle_dir = root / "mobile" / "public" / "edge-bundle"
    if (root / "mobile").exists():
        mobile_bundle_dir.mkdir(parents=True, exist_ok=True)
        bundle_files = [
            canon_path,
            all_path,
            observable_index_path,
            stage1_path,
            stage2_path,
            experiences_path,
        ]
        if fr_path is not None:
            bundle_files.append(fr_path)
        for src in bundle_files:
            shutil.copy2(src, mobile_bundle_dir / src.name)
        overlays_src = root / "overlays"
        overlays_dst = root / "mobile" / "public" / "overlays"
        if overlays_src.exists():
            if overlays_dst.exists():
                shutil.rmtree(overlays_dst)
            shutil.copytree(overlays_src, overlays_dst)
            generated_count = generate_object_ar_illustrations(
                all_active_nodes, overlays_dst / "generated"
            )
            if not quiet:
                print(
                    f"   mobile/public/overlays/generated ({generated_count} object-state illustrations)"
                )

    if not quiet:
        print_audit_coverage_report(report, observable_index)
        print("\nCompiled artifacts:")
        print(f"   {schema_path.relative_to(root)}")
        print(
            f"   {canon_path.relative_to(root)} "
            f"(nodes={canon_artifact['meta']['node_count']}, sha256={canon_artifact['meta']['content_sha256'][:12]}...)"
        )
        print(
            f"   {all_path.relative_to(root)} "
            f"(nodes={all_artifact['meta']['node_count']}, sha256={all_artifact['meta']['content_sha256'][:12]}...)"
        )
        print(
            f"   {observable_index_path.relative_to(root)} (entries={len(observable_index)})"
        )
        print(
            f"   {stage1_path.relative_to(root)} (objects={len(stage1_manifest['objects'])})"
        )
        print(
            f"   {stage2_path.relative_to(root)} (multi-state objects={len(stage2_manifest['multi_state_objects'])})"
        )
        if fr_path is not None:
            print(
                f"   {fr_path.relative_to(root)} (locale=fr, mechanisms={len(fr_payload['mechanisms'])}, objects={len(fr_payload['objects'])})"
            )

    outputs = {
        "schema": schema_path,
        "canon": canon_path,
        "all": all_path,
        "observable_index": observable_index_path,
        "stage1_objects": stage1_path,
        "stage2_states": stage2_path,
        "experiences": experiences_path,
    }
    if fr_path is not None:
        outputs["fr"] = fr_path
    return report, outputs


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Validate and compile the Everyday World Mechanism Graph."
    )
    parser.add_argument(
        "--root",
        type=Path,
        default=REPO_ROOT,
        help="Repository root directory (defaults to current repo).",
    )
    args = parser.parse_args(argv)
    report, _ = build_repository(args.root)
    return 0 if report.ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
