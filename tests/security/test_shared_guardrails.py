"""The shared prompt-injection guards stay pure (NIST audit, SEC-26).

`trackflow_shared.guardrails` is used by the agent, the knowledge assistant and
the RFP pipeline under `data/`, which may not import `services/`. That only
works while the shared package imports nothing but the standard library and
itself, which its docstring has always promised and these tests now enforce.
"""

import ast
import sys
from pathlib import Path

import trackflow_shared
from trackflow_shared.guardrails import input_guard, isolation, normalize

from services.agent.guardrails import input_guard as agent_input_guard
from services.agent.guardrails import isolation as agent_isolation
from services.agent.guardrails import normalize as agent_normalize

PACKAGE = Path(trackflow_shared.__file__).resolve().parent


def imported_roots(path: Path) -> set[str]:
    roots: set[str] = set()
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            roots.update(alias.name.split(".")[0] for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            roots.add(node.module.split(".")[0])
    return roots


def test_the_shared_package_imports_only_the_standard_library() -> None:
    allowed = set(sys.stdlib_module_names) | {"trackflow_shared", "__future__"}
    for path in PACKAGE.rglob("*.py"):
        foreign = imported_roots(path) - allowed
        assert not foreign, f"{path.relative_to(PACKAGE)} imports {sorted(foreign)}"


def test_the_agent_modules_re_export_the_shared_guards() -> None:
    # One implementation: the agent's names are the shared objects, not copies.
    assert agent_isolation.sanitize_external is isolation.sanitize_external
    assert agent_isolation.envelope is isolation.envelope
    assert agent_input_guard.inspect_message is input_guard.inspect_message
    assert agent_normalize.fold is normalize.fold
