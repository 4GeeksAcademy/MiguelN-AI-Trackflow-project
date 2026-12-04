"""The AI systems inventory stays complete (NIST audit, Govern/Identify).

`docs/security/ai-inventory.md` is the register of every component that uses a
model, with a business and a technical owner. These tests find every place in
the code that calls a model and fail when one is missing from the register,
so a new model call cannot ship without an owner.
"""

import ast
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
INVENTORY = ROOT / "docs" / "security" / "ai-inventory.md"
SCANNED = ("services", "data", "mcps", "scripts", "packages")
# A call whose attribute chain ends like this reaches a model through the
# OpenAI SDK, whatever the client variable or factory is called.
MODEL_CALLS = ("chat.completions.create", "embeddings.create")


def attribute_chain(node: ast.expr) -> str:
    parts: list[str] = []
    while isinstance(node, ast.Attribute):
        parts.append(node.attr)
        node = node.value
    return ".".join(reversed(parts))


def model_call_sites() -> set[str]:
    found: set[str] = set()
    for folder in SCANNED:
        for path in (ROOT / folder).rglob("*.py"):
            if "node_modules" in path.parts or ".venv" in path.parts:
                continue
            tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
            for node in ast.walk(tree):
                if isinstance(node, ast.Call) and attribute_chain(node.func).endswith(MODEL_CALLS):
                    found.add(path.relative_to(ROOT).as_posix())
    return found


def section(text: str, number: int) -> str:
    match = re.search(rf"^## {number}\. .*?(?=^## |\Z)", text, re.MULTILINE | re.DOTALL)
    assert match, f"the inventory has no section {number}"
    return match.group(0)


def table_rows(block: str) -> tuple[list[str], list[list[str]]]:
    lines = [line.strip() for line in block.splitlines() if line.strip().startswith("|")]
    header = [cell.strip() for cell in lines[0].strip("|").split("|")]
    rows = [[cell.strip() for cell in line.strip("|").split("|")] for line in lines[2:]]
    return header, rows


def systems() -> dict[str, dict[str, str]]:
    header, rows = table_rows(section(INVENTORY.read_text(encoding="utf-8"), 1))
    return {row[0]: dict(zip(header, row, strict=True)) for row in rows}


def test_the_scanner_finds_the_known_model_calls() -> None:
    # Proves the walker works before trusting what it does not find.
    assert {"data/pipelines/rag.py", "data/process/knowledge_base.py"} <= model_call_sites()


def test_every_model_call_site_is_in_the_inventory() -> None:
    listed = section(INVENTORY.read_text(encoding="utf-8"), 2)
    missing = sorted(path for path in model_call_sites() if f"`{path}`" not in listed)
    assert not missing, (
        f"these files call a model but are not in {INVENTORY.name} §2: {missing}. "
        "Add the call site there, and its component (with owners) to §1."
    )


def test_every_call_site_row_points_at_a_listed_system() -> None:
    known = set(systems())
    _, rows = table_rows(section(INVENTORY.read_text(encoding="utf-8"), 2))
    for row in rows:
        used_by = set(re.findall(r"AI-\d{2}", row[-1]))
        assert used_by, f"call site {row[0]} names no component"
        assert used_by <= known, f"call site {row[0]} names unknown components {used_by - known}"


def test_every_system_has_both_owners() -> None:
    for system_id, row in systems().items():
        for column in ("Business owner", "Technical owner"):
            value = row[column]
            assert value and value.lower() not in {"n/a", "-", "tbd", "none"}, (
                f"{system_id} has no {column.lower()}"
            )
