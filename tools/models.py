"""Pydantic v2 data models and JSON Schema exporter for the Mechanism Graph."""

from __future__ import annotations

import json
import re
from datetime import date
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

SNAKE_CASE_PATTERN = r"^[a-z][a-z0-9_]*$"
SNAKE_CASE_RE = re.compile(SNAKE_CASE_PATTERN)
WIKIDATA_PATTERN = r"^Q\d+$"

SCHEMA_VERSION = "1.0.0"

SafetyLevel = Literal["none", "caution", "hazard"]
AuditStatus = Literal["draft", "ai_draft", "reviewed", "deprecated"]
ExplanationTier = Literal["age_5_7", "age_8_10", "age_11_13", "high_school", "undergrad"]
ARPrimitive = Literal["thermal_flow", "ray_path", "cutaway_schematic", "wave_or_field"]
ARAnchor = Literal["box_2d", "world_2_5d"]

ALL_TIERS: tuple[ExplanationTier, ...] = (
    "age_5_7",
    "age_8_10",
    "age_11_13",
    "high_school",
    "undergrad",
)


class DomainEntry(BaseModel):
    """Controlled domain vocabulary entry."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=SNAKE_CASE_PATTERN)
    title: str = Field(min_length=1)
    description: str = Field(min_length=1)


class DomainsVocabulary(BaseModel):
    """Root schema for vocabulary/domains.yaml."""

    model_config = ConfigDict(extra="forbid")

    domains: list[DomainEntry] = Field(min_length=1)


class ObjectEntry(BaseModel):
    """Controlled everyday object vocabulary entry."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=SNAKE_CASE_PATTERN)
    display_name: str = Field(min_length=1)
    synonyms: list[str] = Field(default_factory=list)


class ObjectsVocabulary(BaseModel):
    """Root schema for vocabulary/objects.yaml."""

    model_config = ConfigDict(extra="forbid")

    objects: list[ObjectEntry] = Field(min_length=1)


class SafetyInfo(BaseModel):
    """First-class safety gate surfaced before explanations."""

    model_config = ConfigDict(extra="forbid")

    level: SafetyLevel
    rules: list[str] = Field(default_factory=list)

    @field_validator("rules")
    @classmethod
    def _clean_rules(cls, rules: list[str]) -> list[str]:
        cleaned = [r.strip() for r in rules if r and r.strip()]
        if len(cleaned) != len(rules):
            raise ValueError("safety.rules must not contain empty strings")
        return cleaned

    @model_validator(mode="after")
    def _require_rules_for_elevated_safety(self) -> SafetyInfo:
        if self.level in ("caution", "hazard") and not self.rules:
            raise ValueError(
                f"safety.rules must be non-empty when safety.level is '{self.level}'"
            )
        return self


class Explanations(BaseModel):
    """Five-tier depth projection attached to a single mechanism node."""

    model_config = ConfigDict(extra="forbid")

    age_5_7: str | None = None
    age_8_10: str | None = None
    age_11_13: str | None = None
    high_school: str | None = None
    undergrad: str | None = None

    @field_validator("age_5_7", "age_8_10", "age_11_13", "high_school", "undergrad")
    @classmethod
    def _non_blank_if_set(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            raise ValueError("explanation tier text cannot be empty or whitespace")
        return stripped

    @model_validator(mode="after")
    def _require_at_least_one_tier(self) -> Explanations:
        if not self.populated_tiers():
            raise ValueError("explanations must include at least one populated tier")
        return self

    def populated_tiers(self) -> list[ExplanationTier]:
        return [tier for tier in ALL_TIERS if getattr(self, tier) is not None]

    def missing_tiers(self) -> list[ExplanationTier]:
        return [tier for tier in ALL_TIERS if getattr(self, tier) is None]


class Observable(BaseModel):
    """An (object, observable_state) trigger that maps to a mechanism."""

    model_config = ConfigDict(extra="forbid")

    object: str = Field(pattern=SNAKE_CASE_PATTERN)
    state: str = Field(pattern=SNAKE_CASE_PATTERN)
    visual_cue: str = Field(min_length=1)

    @field_validator("visual_cue")
    @classmethod
    def _strip_cue(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("observable.visual_cue cannot be blank")
        return stripped


class SourceReference(BaseModel):
    """Verifiable textbook, paper, or curriculum source citation."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=1)
    author: str | None = None
    locator: str | None = None
    url: str | None = None


class AuditInfo(BaseModel):
    """Provenance, review status, and verifiable citations for a node."""

    model_config = ConfigDict(extra="forbid")

    status: AuditStatus
    created_by: str = Field(min_length=1)
    created_at: date
    reviewed_by: str | None = None
    reviewed_at: date | None = None
    sources: list[SourceReference] = Field(default_factory=list)
    notes: str | None = None

    @model_validator(mode="after")
    def _validate_reviewed_fields(self) -> AuditInfo:
        if self.status == "reviewed":
            if not self.reviewed_by or not self.reviewed_by.strip():
                raise ValueError(
                    "audit.reviewed_by is required when audit.status == 'reviewed'"
                )
            if self.reviewed_at is None:
                raise ValueError(
                    "audit.reviewed_at is required when audit.status == 'reviewed'"
                )
            if not self.sources:
                raise ValueError(
                    "audit.sources must have at least one source when audit.status == 'reviewed'"
                )
        return self


class ARCallout(BaseModel):
    """Interactive callout pin attached to a mechanism's AR schematic overlay."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=SNAKE_CASE_PATTERN)
    position: tuple[float, float] = Field(
        description="Normalized [x, y] coordinates in [0.0, 1.0] on the overlay schematic."
    )
    labels: dict[ExplanationTier, str] = Field(min_length=1)

    @field_validator("position")
    @classmethod
    def _validate_normalized_position(
        cls, pos: tuple[float, float]
    ) -> tuple[float, float]:
        x, y = pos
        if not (0.0 <= x <= 1.0 and 0.0 <= y <= 1.0):
            raise ValueError("ar_overlay callout position values must be within [0.0, 1.0]")
        return pos

    @field_validator("labels")
    @classmethod
    def _validate_label_strings(
        cls, labels: dict[ExplanationTier, str]
    ) -> dict[ExplanationTier, str]:
        cleaned: dict[ExplanationTier, str] = {}
        for tier, text in labels.items():
            stripped = text.strip()
            if not stripped:
                raise ValueError(f"callout label for '{tier}' cannot be empty")
            cleaned[tier] = stripped
        return cleaned


class AROverlay(BaseModel):
    """Declarative mechanism-level AR primitive metadata."""

    model_config = ConfigDict(extra="forbid")

    primitive: ARPrimitive
    anchor: ARAnchor
    asset: str = Field(min_length=1)
    animation: str | None = None
    callouts: list[ARCallout] = Field(default_factory=list)


class MechanismNode(BaseModel):
    """Canonical schema for mechanisms/<id>.yaml."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=SNAKE_CASE_PATTERN)
    title: str = Field(min_length=1)
    wikidata_id: str | None = Field(default=None, pattern=WIKIDATA_PATTERN)
    physh_id: str | None = None
    domain: str = Field(pattern=SNAKE_CASE_PATTERN)
    min_age: int = Field(ge=4, le=18)
    prerequisites: list[str] = Field(default_factory=list)
    safety: SafetyInfo
    common_myths: list[str] = Field(default_factory=list)
    explanations: Explanations
    observables: list[Observable] = Field(min_length=1)
    ar_overlay: AROverlay | None = None
    audit: AuditInfo

    @field_validator("prerequisites")
    @classmethod
    def _validate_prereq_ids(cls, prereqs: list[str]) -> list[str]:
        seen: set[str] = set()
        for item in prereqs:
            if not SNAKE_CASE_RE.match(item):
                raise ValueError(f"prerequisite '{item}' must be snake_case")
            if item in seen:
                raise ValueError(f"duplicate prerequisite '{item}'")
            seen.add(item)
        return prereqs


def export_json_schema(output_path: Path) -> dict:
    """Export MechanismNode JSON Schema deterministically to output_path."""
    schema = MechanismNode.model_json_schema()
    schema["$schema"] = "https://json-schema.org/draft/2020-12/schema"
    schema["title"] = "MechanismNode"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(
        json.dumps(schema, indent=2, sort_keys=True, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    return schema
