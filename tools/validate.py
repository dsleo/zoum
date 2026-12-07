"""Schema, DAG, vocabulary, safety, pedagogical, and audit validator."""

from __future__ import annotations

import argparse
import sys
from dataclasses import dataclass, field
from graphlib import CycleError, TopologicalSorter
from pathlib import Path

import yaml
from pydantic import ValidationError

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from tools.models import (
    DomainsVocabulary,
    MechanismNode,
    ObjectsVocabulary,
)

MAX_RECOMMENDED_DAG_DEPTH = 3


@dataclass
class ValidationIssue:
    severity: str  # "ERROR" | "WARN"
    code: str
    node_id: str | None
    message: str

    def format(self) -> str:
        target = f"[{self.node_id}] " if self.node_id else ""
        return f"{self.severity} ({self.code}): {target}{self.message}"


@dataclass
class ValidationReport:
    errors: list[ValidationIssue] = field(default_factory=list)
    warnings: list[ValidationIssue] = field(default_factory=list)
    nodes: dict[str, MechanismNode] = field(default_factory=dict)
    depths: dict[str, int] = field(default_factory=dict)
    domains: dict[str, dict] = field(default_factory=dict)
    objects: dict[str, dict] = field(default_factory=dict)

    @property
    def ok(self) -> bool:
        return len(self.errors) == 0

    def add_error(self, code: str, message: str, node_id: str | None = None) -> None:
        self.errors.append(ValidationIssue("ERROR", code, node_id, message))

    def add_warning(self, code: str, message: str, node_id: str | None = None) -> None:
        self.warnings.append(ValidationIssue("WARN", code, node_id, message))


def _load_yaml_file(path: Path) -> object:
    with path.open("r", encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def _compute_dag_depths(nodes: dict[str, MechanismNode]) -> dict[str, int]:
    """Compute longest prerequisite chain depth per node (root node has depth 0)."""
    memo: dict[str, int] = {}

    def depth_of(node_id: str) -> int:
        if node_id in memo:
            return memo[node_id]
        prereqs = nodes[node_id].prerequisites
        if not prereqs:
            memo[node_id] = 0
        else:
            memo[node_id] = 1 + max(depth_of(p) for p in prereqs if p in nodes)
        return memo[node_id]

    for nid in nodes:
        depth_of(nid)
    return memo


def validate_repository(root: Path = REPO_ROOT) -> ValidationReport:
    """Validate controlled vocabularies, all mechanisms/*.yaml files, DAG, and audit rules."""
    report = ValidationReport()

    vocab_dir = root / "vocabulary"
    domains_path = vocab_dir / "domains.yaml"
    objects_path = vocab_dir / "objects.yaml"
    mechanisms_dir = root / "mechanisms"

    # 1. Load controlled vocabularies
    valid_domains: set[str] = set()
    if not domains_path.exists():
        report.add_error("VOCAB_MISSING", f"Missing {domains_path}")
    else:
        try:
            raw_domains = _load_yaml_file(domains_path)
            vocab = DomainsVocabulary.model_validate(raw_domains)
            for entry in vocab.domains:
                if entry.id in valid_domains:
                    report.add_error(
                        "VOCAB_DUPLICATE", f"Duplicate domain ID '{entry.id}'"
                    )
                valid_domains.add(entry.id)
                report.domains[entry.id] = entry.model_dump(mode="json")
        except (yaml.YAMLError, ValidationError) as exc:
            report.add_error("VOCAB_INVALID", f"Invalid domains.yaml: {exc}")

    valid_objects: set[str] = set()
    if not objects_path.exists():
        report.add_error("VOCAB_MISSING", f"Missing {objects_path}")
    else:
        try:
            raw_objects = _load_yaml_file(objects_path)
            vocab = ObjectsVocabulary.model_validate(raw_objects)
            for entry in vocab.objects:
                if entry.id in valid_objects:
                    report.add_error(
                        "VOCAB_DUPLICATE", f"Duplicate object ID '{entry.id}'"
                    )
                valid_objects.add(entry.id)
                report.objects[entry.id] = entry.model_dump(mode="json")
        except (yaml.YAMLError, ValidationError) as exc:
            report.add_error("VOCAB_INVALID", f"Invalid objects.yaml: {exc}")

    # 2. Load & validate individual mechanism nodes
    if not mechanisms_dir.exists():
        report.add_error("MECHANISMS_MISSING", f"Missing directory {mechanisms_dir}")
        return report

    yaml_files = sorted(mechanisms_dir.glob("*.yaml"))
    if not yaml_files:
        report.add_error("MECHANISMS_EMPTY", f"No mechanism YAML files found in {mechanisms_dir}")
        return report

    for path in yaml_files:
        try:
            raw = _load_yaml_file(path)
        except yaml.YAMLError as exc:
            report.add_error("YAML_PARSE", f"{path.name}: {exc}", node_id=path.stem)
            continue

        if not isinstance(raw, dict):
            report.add_error(
                "SCHEMA_INVALID",
                f"{path.name}: top-level YAML document must be a mapping",
                node_id=path.stem,
            )
            continue

        try:
            node = MechanismNode.model_validate(raw)
        except ValidationError as exc:
            for err in exc.errors():
                loc = ".".join(str(part) for part in err["loc"])
                report.add_error(
                    "SCHEMA_INVALID",
                    f"{path.name} ({loc}): {err['msg']}",
                    node_id=path.stem,
                )
            continue

        if node.id != path.stem:
            report.add_error(
                "FILENAME_PARITY",
                f"node.id '{node.id}' does not match filename stem '{path.stem}'",
                node_id=node.id,
            )

        if node.id in report.nodes:
            report.add_error(
                "DUPLICATE_ID",
                f"Duplicate mechanism ID '{node.id}'",
                node_id=node.id,
            )
            continue

        report.nodes[node.id] = node

        # Vocabulary Integrity
        if valid_domains and node.domain not in valid_domains:
            report.add_error(
                "UNKNOWN_DOMAIN",
                f"domain '{node.domain}' is not defined in vocabulary/domains.yaml",
                node_id=node.id,
            )

        for obs in node.observables:
            if valid_objects and obs.object not in valid_objects:
                report.add_error(
                    "UNKNOWN_OBJECT",
                    f"observable object '{obs.object}' is not defined in vocabulary/objects.yaml",
                    node_id=node.id,
                )

        # Safety Integrity (explicit double-check beyond Pydantic)
        if node.safety.level in ("caution", "hazard") and not node.safety.rules:
            report.add_error(
                "SAFETY_RULES_REQUIRED",
                f"safety.level='{node.safety.level}' requires non-empty safety.rules",
                node_id=node.id,
            )

        # Warning: Missing Explanation Tiers
        missing_tiers = node.explanations.missing_tiers()
        if missing_tiers:
            report.add_warning(
                "MISSING_TIERS",
                f"Missing explanation tiers: {', '.join(missing_tiers)}",
                node_id=node.id,
            )

        # Warning: Missing AR overlay asset file on disk
        if node.ar_overlay is not None:
            asset_path = root / node.ar_overlay.asset
            if not asset_path.exists():
                report.add_warning(
                    "MISSING_AR_ASSET",
                    f"Declared ar_overlay.asset '{node.ar_overlay.asset}' does not exist",
                    node_id=node.id,
                )

    # 3. Cross-node DAG Integrity, Audit Integrity, and Pedagogical Warnings
    dag_graph: dict[str, set[str]] = {}
    has_missing_prereq = False

    for node_id, node in sorted(report.nodes.items()):
        dag_graph[node_id] = set()
        for prereq_id in node.prerequisites:
            if prereq_id == node_id:
                report.add_error(
                    "DAG_CYCLE",
                    f"Node '{node_id}' lists itself as a prerequisite",
                    node_id=node_id,
                )
                dag_graph[node_id].add(prereq_id)
                continue

            if prereq_id not in report.nodes:
                has_missing_prereq = True
                report.add_error(
                    "MISSING_PREREQ",
                    f"Prerequisite '{prereq_id}' does not exist in mechanisms/",
                    node_id=node_id,
                )
                continue

            dag_graph[node_id].add(prereq_id)
            prereq_node = report.nodes[prereq_id]

            # Audit Integrity: reviewed node cannot depend on unvetted prerequisite
            if node.audit.status == "reviewed" and prereq_node.audit.status != "reviewed":
                report.add_error(
                    "CANON_UNVETTED_PREREQ",
                    f"Reviewed node '{node_id}' depends on '{prereq_id}' with status '{prereq_node.audit.status}'",
                    node_id=node_id,
                )

            # Warning: Age Monotonicity
            if prereq_node.min_age > node.min_age:
                report.add_warning(
                    "AGE_MONOTONICITY",
                    f"Prerequisite '{prereq_id}' has min_age={prereq_node.min_age} > node min_age={node.min_age}",
                    node_id=node_id,
                )

    # Cycle detection via graphlib.TopologicalSorter
    sorter = TopologicalSorter(dag_graph)
    has_cycle = False
    try:
        sorter.prepare()
    except CycleError as exc:
        has_cycle = True
        cycle_path = " -> ".join(exc.args[1]) if len(exc.args) > 1 else str(exc)
        report.add_error("DAG_CYCLE", f"Prerequisite cycle detected: {cycle_path}")

    # Depth calculation & warning if DAG is acyclic
    if not has_cycle and not has_missing_prereq:
        report.depths = _compute_dag_depths(report.nodes)
        for node_id, depth in sorted(report.depths.items()):
            if depth > MAX_RECOMMENDED_DAG_DEPTH:
                report.add_warning(
                    "DAG_DEPTH",
                    f"Prerequisite chain depth is {depth} (recommended max: {MAX_RECOMMENDED_DAG_DEPTH})",
                    node_id=node_id,
                )

    return report


def print_validation_report(report: ValidationReport) -> None:
    for warn in report.warnings:
        print(warn.format())
    for err in report.errors:
        print(err.format(), file=sys.stderr)
    status = "PASS" if report.ok else "FAIL"
    print(
        f"Validation {status}: {len(report.nodes)} nodes checked, "
        f"{len(report.errors)} errors, {len(report.warnings)} warnings."
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Validate the Everyday World Mechanism Graph repository."
    )
    parser.add_argument(
        "--root",
        type=Path,
        default=REPO_ROOT,
        help="Repository root directory (defaults to current repo).",
    )
    args = parser.parse_args(argv)
    report = validate_repository(args.root)
    print_validation_report(report)
    return 0 if report.ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
