from __future__ import annotations

from tools.validate import validate_repository
from pathlib import Path
import xml.etree.ElementTree as ET

from tools.ar_illustrations import generate_object_ar_illustrations


ROOT = Path(__file__).resolve().parents[1]


def test_every_compiled_object_state_gets_a_valid_shape_asset(tmp_path: Path) -> None:
    nodes = [n.model_dump(mode="json") for n in validate_repository(ROOT).nodes.values()]

    count = generate_object_ar_illustrations(nodes, tmp_path)
    expected = {
        f"{item['object']}__{item['state']}.svg"
        for node in nodes
        for item in node["observables"]
    }

    assert count == len(expected)
    assert {path.name for path in tmp_path.glob("*.svg")} == expected
    for path in tmp_path.glob("*.svg"):
        root = ET.parse(path).getroot()
        assert root.tag.endswith("svg")
        assert root.attrib["preserveAspectRatio"] == "none"
        assert root.find("{http://www.w3.org/2000/svg}title") is not None
