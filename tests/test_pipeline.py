"""Unit tests for the Everyday World Mechanism Graph validation and build pipeline."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

import yaml

from tools.build import build_repository
from tools.validate import REPO_ROOT, validate_repository


def _write_yaml(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(yaml.safe_dump(data, sort_keys=False), encoding="utf-8")


def _make_minimal_repo(tmp_path: Path) -> Path:
    """Create a minimal valid repository in tmp_path for isolated negative/positive tests."""
    _write_yaml(
        tmp_path / "vocabulary" / "domains.yaml",
        {
            "domains": [
                {
                    "id": "heat_and_matter",
                    "title": "Heat & Matter",
                    "description": "Thermal energy and matter.",
                }
            ]
        },
    )
    _write_yaml(
        tmp_path / "vocabulary" / "objects.yaml",
        {
            "objects": [
                {
                    "id": "refrigerator",
                    "display_name": "Refrigerator",
                    "synonyms": ["fridge"],
                },
                {
                    "id": "metal_spoon",
                    "display_name": "Metal Spoon",
                    "synonyms": ["spoon"],
                },
            ]
        },
    )
    return tmp_path


def _node_dict(
    node_id: str,
    *,
    min_age: int = 8,
    prerequisites: list[str] | None = None,
    safety_level: str = "none",
    safety_rules: list[str] | None = None,
    status: str = "ai_draft",
    reviewed_by: str | None = None,
    reviewed_at: str | None = None,
    sources: list[dict] | None = None,
    obj: str = "refrigerator",
    state: str = "warm_rear_panel",
) -> dict:
    return {
        "id": node_id,
        "title": f"Mechanism {node_id}",
        "wikidata_id": "Q1756206",
        "physh_id": None,
        "domain": "heat_and_matter",
        "min_age": min_age,
        "prerequisites": prerequisites or [],
        "safety": {
            "level": safety_level,
            "rules": safety_rules if safety_rules is not None else [],
        },
        "common_myths": ["A sample myth."],
        "explanations": {
            "age_5_7": "Simple explanation.",
            "age_8_10": "Intermediate explanation.",
            "age_11_13": "Middle school explanation.",
            "high_school": "High school explanation.",
            "undergrad": "Undergrad explanation.",
        },
        "observables": [
            {
                "object": obj,
                "state": state,
                "visual_cue": "A visible cue.",
            }
        ],
        "audit": {
            "status": status,
            "created_by": "test:suite",
            "created_at": "2026-12-07",
            "reviewed_by": reviewed_by,
            "reviewed_at": reviewed_at,
            "sources": sources if sources is not None else [],
            "notes": None,
        },
    }


def test_seeded_repository_passes_validation_cleanly() -> None:
    report = validate_repository(REPO_ROOT)
    assert report.ok, [e.format() for e in report.errors]
    assert report.warnings == [], [w.format() for w in report.warnings]
    assert len(report.nodes) >= 16

    unique_observables = {
        (obs.object, obs.state)
        for node in report.nodes.values()
        for obs in node.observables
    }
    assert len(unique_observables) >= 25
    assert max(report.depths.values()) <= 3


def test_cycle_detection_fails_validation(tmp_path: Path) -> None:
    repo = _make_minimal_repo(tmp_path)
    _write_yaml(
        repo / "mechanisms" / "node_a.yaml",
        _node_dict("node_a", prerequisites=["node_b"]),
    )
    _write_yaml(
        repo / "mechanisms" / "node_b.yaml",
        _node_dict("node_b", prerequisites=["node_a"]),
    )
    report = validate_repository(repo)
    assert not report.ok
    assert any(err.code == "DAG_CYCLE" for err in report.errors)


def test_missing_prerequisite_fails_validation(tmp_path: Path) -> None:
    repo = _make_minimal_repo(tmp_path)
    _write_yaml(
        repo / "mechanisms" / "node_a.yaml",
        _node_dict("node_a", prerequisites=["nonexistent_prereq"]),
    )
    report = validate_repository(repo)
    assert not report.ok
    assert any(err.code == "MISSING_PREREQ" for err in report.errors)


def test_caution_and_hazard_without_safety_rules_fail_validation(tmp_path: Path) -> None:
    for level in ("caution", "hazard"):
        case_dir = tmp_path / level
        repo = _make_minimal_repo(case_dir)
        _write_yaml(
            repo / "mechanisms" / "hot_node.yaml",
            _node_dict("hot_node", safety_level=level, safety_rules=[]),
        )
        report = validate_repository(repo)
        assert not report.ok
        assert any(
            err.code in ("SCHEMA_INVALID", "SAFETY_RULES_REQUIRED")
            for err in report.errors
        )


def test_reviewed_node_without_reviewer_or_sources_fails_validation(tmp_path: Path) -> None:
    # Missing reviewed_by
    repo_a = _make_minimal_repo(tmp_path / "missing_reviewer")
    _write_yaml(
        repo_a / "mechanisms" / "node_a.yaml",
        _node_dict(
            "node_a",
            status="reviewed",
            reviewed_by=None,
            reviewed_at="2026-12-07",
            sources=[{"title": "How Things Work", "author": "Bloomfield"}],
        ),
    )
    report_a = validate_repository(repo_a)
    assert not report_a.ok
    assert any("reviewed_by" in err.message for err in report_a.errors)

    # Missing sources
    repo_b = _make_minimal_repo(tmp_path / "missing_sources")
    _write_yaml(
        repo_b / "mechanisms" / "node_b.yaml",
        _node_dict(
            "node_b",
            status="reviewed",
            reviewed_by="human:alice",
            reviewed_at="2026-12-07",
            sources=[],
        ),
    )
    report_b = validate_repository(repo_b)
    assert not report_b.ok
    assert any("sources" in err.message for err in report_b.errors)


def test_reviewed_node_depending_on_ai_draft_prereq_fails_validation(
    tmp_path: Path,
) -> None:
    repo = _make_minimal_repo(tmp_path)
    _write_yaml(
        repo / "mechanisms" / "draft_prereq.yaml",
        _node_dict("draft_prereq", status="ai_draft"),
    )
    _write_yaml(
        repo / "mechanisms" / "reviewed_child.yaml",
        _node_dict(
            "reviewed_child",
            prerequisites=["draft_prereq"],
            status="reviewed",
            reviewed_by="human:reviewer",
            reviewed_at="2026-12-07",
            sources=[{"title": "How Things Work", "author": "Bloomfield"}],
        ),
    )
    report = validate_repository(repo)
    assert not report.ok
    assert any(err.code == "CANON_UNVETTED_PREREQ" for err in report.errors)


def test_filename_parity_and_vocabulary_errors(tmp_path: Path) -> None:
    repo = _make_minimal_repo(tmp_path)
    bad_node = _node_dict("actual_id", obj="unknown_gadget")
    bad_node["domain"] = "unknown_domain"
    _write_yaml(repo / "mechanisms" / "wrong_filename.yaml", bad_node)

    report = validate_repository(repo)
    assert not report.ok
    codes = {err.code for err in report.errors}
    assert "FILENAME_PARITY" in codes
    assert "UNKNOWN_DOMAIN" in codes
    assert "UNKNOWN_OBJECT" in codes


def test_warnings_for_age_monotonicity_depth_and_missing_tiers(tmp_path: Path) -> None:
    repo = _make_minimal_repo(tmp_path)
    # Chain of depth 4 (n0 -> n1 -> n2 -> n3 -> n4) plus inverted age on n1
    _write_yaml(repo / "mechanisms" / "n0.yaml", _node_dict("n0", min_age=12))
    n1 = _node_dict("n1", min_age=8, prerequisites=["n0"])
    n1["explanations"]["undergrad"] = None
    _write_yaml(repo / "mechanisms" / "n1.yaml", n1)
    _write_yaml(repo / "mechanisms" / "n2.yaml", _node_dict("n2", min_age=10, prerequisites=["n1"]))
    _write_yaml(repo / "mechanisms" / "n3.yaml", _node_dict("n3", min_age=11, prerequisites=["n2"]))
    _write_yaml(repo / "mechanisms" / "n4.yaml", _node_dict("n4", min_age=12, prerequisites=["n3"]))

    report = validate_repository(repo)
    assert report.ok
    warn_codes = {w.code for w in report.warnings}
    assert "AGE_MONOTONICITY" in warn_codes
    assert "MISSING_TIERS" in warn_codes
    assert "DAG_DEPTH" in warn_codes


def test_deterministic_content_sha256_and_canon_filtering(tmp_path: Path) -> None:
    # Copy seeded repo to tmp_path so we don't mutate real files while testing
    repo = tmp_path / "repo_copy"
    for folder in ("vocabulary", "mechanisms", "overlays"):
        shutil.copytree(REPO_ROOT / folder, repo / folder)

    report_1, outputs_1 = build_repository(
        repo, built_at="2026-12-07T10:00:00Z", quiet=True
    )
    assert report_1.ok
    all_1 = json.loads(outputs_1["all"].read_text(encoding="utf-8"))
    canon_1 = json.loads(outputs_1["canon"].read_text(encoding="utf-8"))

    # All seed nodes are ai_draft, so canon.json starts with 0 nodes
    assert canon_1["meta"]["node_count"] == 0
    assert all_1["meta"]["node_count"] == len(report_1.nodes)

    # Rebuild at a different timestamp -> content_sha256 must remain identical
    report_2, outputs_2 = build_repository(
        repo, built_at="2026-12-07T15:45:00Z", quiet=True
    )
    assert report_2.ok
    all_2 = json.loads(outputs_2["all"].read_text(encoding="utf-8"))
    canon_2 = json.loads(outputs_2["canon"].read_text(encoding="utf-8"))

    assert all_1["meta"]["built_at"] != all_2["meta"]["built_at"]
    assert all_1["meta"]["content_sha256"] == all_2["meta"]["content_sha256"]
    assert canon_1["meta"]["content_sha256"] == canon_2["meta"]["content_sha256"]


def test_french_locale_has_complete_coverage(tmp_path: Path) -> None:
    repo = tmp_path / "repo_i18n"
    for folder in ("vocabulary", "mechanisms", "overlays", "i18n"):
        shutil.copytree(REPO_ROOT / folder, repo / folder)

    report, outputs = build_repository(repo, built_at="2026-12-07T10:00:00Z", quiet=True)
    assert report.ok, [e.format() for e in report.errors]
    assert "fr" in outputs
    fr_data = json.loads(outputs["fr"].read_text(encoding="utf-8"))
    assert fr_data["locale"] == "fr"
    assert len(fr_data["mechanisms"]) == len(report.nodes)
    assert len(fr_data["objects"]) == len(report.objects)
    assert len(fr_data["domains"]) == len(report.domains)

