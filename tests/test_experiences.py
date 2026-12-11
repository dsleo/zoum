from pathlib import Path
import copy
import pytest
from pydantic import ValidationError
from tools.experiences import Experience, compile_experiences, experience_hash
from tools.validate import validate_repository

ROOT = Path(__file__).resolve().parents[1]

def test_catalog_retains_all_object_states_and_all_five_tiers():
    report = validate_repository(ROOT)
    compiled = compile_experiences(ROOT, list(report.nodes.values()))['experiences']
    assert len(compiled) == sum(len(n.observables) for n in report.nodes.values())
    assert len({e['object'] for e in compiled}) == 37
    assert all(len(e['tiers']) == 5 and e['flow']['adult_detail'] and e['safety'] for e in compiled)
    for key in ['microwave_oven__heating_food_while_plate_stays_cool', 'refrigerator__warm_rear_panel']:
        item = next(e for e in compiled if e['id'] == key)
        assert item['min_age'] == 5
        assert item['visual']['callouts']
        assert (ROOT / item['visual']['asset']).is_file()

def test_approval_is_invalidated_by_content_change():
    report = validate_repository(ROOT)
    item = compile_experiences(ROOT, list(report.nodes.values()))['experiences'][0]
    item.pop('content_sha256')
    item['visual']['status'] = 'reviewed'
    item['sources'][0].update(url='https://example.org/science', supports=list(item['claims']), locator_review='human_verified')
    item['review'].update(status='reviewed', reviewed_by='Human reviewer', reviewed_at='2026-12-09', content_sha256=experience_hash(item))
    Experience.model_validate(item)
    stale = copy.deepcopy(item)
    stale['flow']['sharing']['age_5_7']['script'] = 'Changed after review'
    with pytest.raises(ValidationError, match='current content hash'):
        Experience.model_validate(stale)

def test_shared_reader_materials_are_concise_and_activities_are_reviewable():
    report = validate_repository(ROOT)
    compiled = compile_experiences(ROOT, list(report.nodes.values()))['experiences']
    assert len(compiled) == 45
    assert sum(bool(e['flow']['follow_up']) for e in compiled) == 11
    for e in compiled:
        f = e['flow']
        assert len(f['sharing']) == 5
        assert f['key_idea'] != f['adult_detail']
        for material in f['sharing'].values():
            assert len(material['script'].split()) <= 32
            assert material['script'] != material['invitation'] != material['support']
        activity = f['follow_up']
        if activity:
            assert len(activity['steps']) in range(2, 5)
            assert activity['safety'] and activity['limits'] and activity['sources']
            assert activity['status'] == 'ai_draft'
    rainbow = next(e for e in compiled if e['id'] == 'sky__rainbow_after_rain')
    assert 'dos' in rainbow['flow']['follow_up']['steps'][0]
    assert 'devant' in rainbow['flow']['follow_up']['steps'][1]
    assert 'cercle' in rainbow['flow']['extension']['explanation']


def test_follow_up_changes_invalidate_approval_and_unreviewed_activity_blocks_it():
    report = validate_repository(ROOT)
    item = next(e for e in compile_experiences(ROOT, list(report.nodes.values()))['experiences'] if e['flow']['follow_up'])
    item.pop('content_sha256')
    item['visual']['status'] = 'reviewed'
    item['sources'][0].update(url='https://example.org/science', supports=list(item['claims']), locator_review='human_verified')
    item['review'].update(status='reviewed', reviewed_by='Human reviewer', reviewed_at='2026-12-10', content_sha256=experience_hash(item))
    with pytest.raises(ValidationError, match='follow-up review'):
        Experience.model_validate(item)
    item['flow']['follow_up']['status'] = 'reviewed'
    item['review']['content_sha256'] = experience_hash(item)
    Experience.model_validate(item)
    item['flow']['follow_up']['steps'][0] = 'Changed after review'
    with pytest.raises(ValidationError, match='current content hash'):
        Experience.model_validate(item)


def test_reader_rejects_missing_age_material_and_overlong_scripts():
    report = validate_repository(ROOT)
    item = compile_experiences(ROOT, list(report.nodes.values()))['experiences'][0]
    item.pop('content_sha256')
    missing = copy.deepcopy(item)
    missing['flow']['sharing'].pop('undergrad')
    with pytest.raises(ValidationError, match='all five age tiers'):
        Experience.model_validate(missing)
    item['flow']['sharing']['age_5_7']['script'] = 'mot ' * 33
    with pytest.raises(ValidationError, match='concise card budget'):
        Experience.model_validate(item)
