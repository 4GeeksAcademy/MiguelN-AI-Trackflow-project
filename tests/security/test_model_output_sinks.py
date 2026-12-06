"""Model output never reaches code, a shell or raw HTML (NIST audit, stages-todo 2.5).

No component generates code, SQL or shell commands from a model's output, and
these tests keep it that way: the packages that call a model, or carry its
output, contain no `eval`/`exec`, no subprocess or `os.system`, and the
backoffice renders no raw HTML. Tool calls a model makes are validated where
they arrive: the planner's (`planner.plan_from_calls`, `restrict_plan`), the MCP
server's (input schemas, scopes, the read-only inventory and the human-only
incident statuses) and the RFP agents' (Pydantic, then code checks).
"""

import ast
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODEL_PACKAGES = (
    "services/agent",
    "services/knowledge",
    "data/pipelines/rag.py",
    "data/pipelines/rfp_intake",
    "mcps",
    "packages/shared/trackflow_shared/guardrails",
)
DANGEROUS_NAMES = {"eval", "exec", "__import__"}
DANGEROUS_MODULES = {"subprocess", "pty", "pickle", "marshal"}
DANGEROUS_ATTRIBUTES = {("os", "system"), ("os", "popen"), ("os", "execv"), ("os", "spawnv")}


def python_files() -> list[Path]:
    files: list[Path] = []
    for entry in MODEL_PACKAGES:
        path = ROOT / entry
        files.extend([path] if path.is_file() else path.rglob("*.py"))
    return files


def test_no_model_package_can_execute_text():
    found: list[str] = []
    for path in python_files():
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            where = f"{path.relative_to(ROOT)}:{getattr(node, 'lineno', '?')}"
            if (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Name)
                and node.func.id in DANGEROUS_NAMES
            ):
                found.append(f"{where} {node.func.id}()")
            if (
                isinstance(node, ast.Attribute)
                and isinstance(node.value, ast.Name)
                and (node.value.id, node.attr) in DANGEROUS_ATTRIBUTES
            ):
                found.append(f"{where} {node.value.id}.{node.attr}")
            if isinstance(node, ast.Import | ast.ImportFrom):
                names = (
                    [a.name for a in node.names]
                    if isinstance(node, ast.Import)
                    else [node.module or ""]
                )
                found.extend(
                    f"{where} import {n}" for n in names if n.split(".")[0] in DANGEROUS_MODULES
                )
    assert not found, found


def test_the_backoffice_never_renders_raw_html():
    found = [
        f"{path.relative_to(ROOT)}"
        for folder in ("app", "components", "lib")
        for path in (ROOT / "uis" / "backoffice" / folder).rglob("*.ts*")
        if "dangerouslySetInnerHTML" in path.read_text(encoding="utf-8")
        or ".innerHTML =" in path.read_text(encoding="utf-8")
    ]
    assert not found, found
