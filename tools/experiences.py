"""Compile localized object lessons independently from reusable mechanism knowledge."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, model_validator
from tools.models import ALL_TIERS, ARCallout, AuditStatus, ExplanationTier


class StrictModel(BaseModel):
    model_config = ConfigDict(extra='forbid')


class LessonTier(StrictModel):
    explanation: str = Field(min_length=1)


class ExperienceReview(StrictModel):
    status: AuditStatus
    reviewed_by: str | None = None
    reviewed_at: str | None = None
    content_sha256: str | None = None


class ExperienceVisual(StrictModel):
    asset: str
    status: AuditStatus
    asset_sha256: str | None = None
    callouts: list[ARCallout] = Field(default_factory=list)


class SharingMaterial(StrictModel):
    script: str = Field(min_length=1, max_length=420)
    invitation: str = Field(min_length=1, max_length=250)
    support: str = Field(min_length=1, max_length=350)


class FollowUp(StrictModel):
    kind: Literal['observation', 'experiment', 'model']
    title: str = Field(min_length=1, max_length=100)
    duration: str
    conditions: str = Field(min_length=1)
    materials: list[str] = Field(default_factory=list, max_length=5)
    steps: list[str] = Field(min_length=2, max_length=4)
    notice: str = Field(min_length=1, max_length=420)
    interpretation: str = Field(min_length=1, max_length=500)
    limits: str = Field(min_length=1, max_length=420)
    safety: str = Field(min_length=1, max_length=420)
    sources: list[str] = Field(min_length=1)
    status: AuditStatus

    @model_validator(mode='after')
    def usable_activity(self) -> 'FollowUp':
        if self.kind != 'observation' and not self.materials:
            raise ValueError('Experiments and models need a materials list')
        if any(not url.startswith(('https://', 'http://')) for url in self.sources):
            raise ValueError('Follow-ups need public source URLs')
        if any(not step.strip() or len(step.split()) > 45 for step in self.steps):
            raise ValueError('Activity steps must be nonempty and concise')
        return self


class Extension(StrictModel):
    question: str = Field(min_length=1, max_length=120)
    explanation: str = Field(min_length=1, max_length=600)


class LessonFlow(StrictModel):
    key_idea: str = Field(min_length=1, max_length=300)
    adult_detail: str = Field(min_length=1, max_length=600)
    sharing: dict[ExplanationTier, SharingMaterial]
    follow_up: FollowUp | None = None
    extension: Extension | None = None


class Experience(StrictModel):
    id: str
    object: str
    state: str
    mechanism_id: str
    title: str = Field(min_length=1)
    min_age: int = Field(ge=5, le=18)
    tiers: dict[ExplanationTier, LessonTier]
    flow: LessonFlow
    myth: str | None = Field(default=None, min_length=1, max_length=420)
    safety: str = Field(min_length=1)
    review: ExperienceReview
    claims: dict[str, str] = Field(min_length=1)
    sources: list[dict] = Field(min_length=1)
    visual: ExperienceVisual

    @model_validator(mode='after')
    def complete_and_reviewable(self) -> 'Experience':
        if set(self.tiers) != set(ALL_TIERS):
            raise ValueError(f'{self.id}: all five age tiers are required')
        if set(self.flow.sharing) != set(ALL_TIERS):
            raise ValueError(f'{self.id}: sharing materials require all five age tiers')
        if len(self.flow.key_idea.split()) > 30 or len(self.flow.adult_detail.split()) > 55:
            raise ValueError(f'{self.id}: adult brief exceeds the concise card budget')
        for material in self.flow.sharing.values():
            if len(material.script.split()) > 32 or len(material.invitation.split()) > 24 or len(material.support.split()) > 40:
                raise ValueError(f'{self.id}: sharing material exceeds the concise card budget')
        if self.flow.key_idea == self.flow.adult_detail:
            raise ValueError(f'{self.id}: adult explanation repeats the key idea')
        if self.id != f'{self.object}__{self.state}':
            raise ValueError('Experience identity must match object and state')
        unknown = {claim for source in self.sources for claim in source.get('supports', [])} - set(self.claims)
        if unknown:
            raise ValueError(f'{self.id}: unknown source claim IDs {unknown}')
        if self.review.status == 'reviewed':
            if self.flow.follow_up and self.flow.follow_up.status != 'reviewed':
                raise ValueError(f'{self.id}: follow-up review is required for admission')
            digest = experience_hash(self.model_dump(mode='json'))
            if not (self.review.reviewed_by and self.review.reviewed_at and self.review.content_sha256 == digest):
                raise ValueError(f'{self.id}: approval must identify a reviewer, date, and current content hash')
            if self.visual.status != 'reviewed':
                raise ValueError(f'{self.id}: illustration review is required for admission')
            covered = {claim for source in self.sources if source.get('url') and source.get('locator_review') == 'human_verified' for claim in source.get('supports', [])}
            if set(self.claims) - covered:
                raise ValueError(f'{self.id}: approval requires claim-linked public sources')
        return self


def experience_hash(payload: dict) -> str:
    content = {k: v for k, v in payload.items() if k != 'review'}
    return hashlib.sha256(json.dumps(content, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def compile_experiences(root: Path, nodes: list) -> dict:
    source = root / 'i18n' / 'experiences.fr.yaml'
    if not source.exists():
        return {'locale': 'fr', 'experiences': []}
    raw = yaml.safe_load(source.read_text())
    expected = {(o.object, o.state): n.id for n in nodes for o in n.observables}
    lessons = [Experience.model_validate(item) for item in raw['experiences']]
    keys = [(x.object, x.state) for x in lessons]
    if len(set(keys)) != len(keys) or set(keys) != set(expected):
        raise ValueError('Experiences must cover every active object/state exactly once')
    for item in lessons:
        if item.review.status == 'reviewed':
            path = root / item.visual.asset
            if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != item.visual.asset_sha256:
                raise ValueError(f'{item.id}: illustration changed after review')
        if expected[(item.object, item.state)] != item.mechanism_id:
            raise ValueError(f'{item.id}: wrong mechanism')
        if '..' in Path(item.visual.asset).parts or not item.visual.asset.startswith('overlays/'):
            raise ValueError(f'{item.id}: invalid visual path')
    payload = [x.model_dump(mode='json') for x in lessons]
    for item in payload:
        item['content_sha256'] = experience_hash(item)
    return {'locale': 'fr', 'experiences': payload}
