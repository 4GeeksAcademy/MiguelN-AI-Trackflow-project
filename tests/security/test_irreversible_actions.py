"""Every action a model can trigger is classified, and the irreversible ones need a person.

NIST audit, stages-todo "confirm that irreversible actions (deleting data, sending
communications, approving processes) require explicit human confirmation";
briefing §5. A model reaches actions through two tool sets: the agent's planner
tools and the MCP server's tools (which outside LLM apps can call too). Like
`test_access_control.POLICY` for routes, `POLICY` names what each tool may do;
a new tool fails the suite until it is classified here.
"""

import ast
from pathlib import Path

from trackflow_shared.incidents import IncidentStatus, is_final_status

from mcps.trackflow_tools import permissions
from mcps.trackflow_tools.tools.incidents import HUMAN_ONLY_STATUSES
from services.agent import config as agent_config
from services.agent import planner
from services.agent.tools import mcp_client

ROOT = Path(__file__).resolve().parents[2]

READ = "read"  # no change anywhere
NO_ACTION = "no_action"  # a routing marker: nothing is done
REVERSIBLE = "reversible_write"  # a person can undo it in the backoffice
HUMAN_GATED = "human_gated"  # the irreversible part is refused; a person does it

POLICY: dict[str, str] = {
    # MCP server (mcps/trackflow_tools)
    "get_incident": READ,
    "search_incidents": READ,
    "query_inventory": READ,  # and the server refuses any inventory write
    "create_incident": REVERSIBLE,  # a person can discard a wrong incident
    "update_incident_status": HUMAN_GATED,  # resolved/discarded are refused (SEC-29)
    # The agent's planner (services/agent/planner.py)
    "lookup_ticket": READ,
    "lookup_stock": READ,
    "search_knowledge_base": READ,
    "note_team_update": NO_ACTION,  # opens a memory proposal a person must approve
    "note_small_talk": NO_ACTION,
}

# The briefing's §5 irreversible actions. None has a tool today; if one is added
# it must be HUMAN_GATED, which this list makes explicit.
BRIEFING_IRREVERSIBLE = (
    "approve_return",
    "dispatch_shipment",
    "confirm_dispatch",
    "change_carrier",
    "assign_carrier",
    "share_client_data",
)


def all_tools() -> set[str]:
    return set(permissions.POLICIES) | set(planner.PLANNER_TOOLS)


def test_every_tool_a_model_can_call_is_classified():
    unclassified = all_tools() - set(POLICY)
    assert not unclassified, f"classify these tools in POLICY first: {sorted(unclassified)}"
    assert not set(POLICY) - all_tools(), "POLICY names a tool that no longer exists"


def test_the_mcp_write_tools_are_the_classified_writes():
    writes = {t for t, p in permissions.POLICIES.items() if p.access is permissions.Access.WRITE}
    assert writes == {t for t, kind in POLICY.items() if kind in {REVERSIBLE, HUMAN_GATED}}


def test_the_final_incident_statuses_are_human_only():
    assert {s for s in IncidentStatus if is_final_status(s)} == HUMAN_ONLY_STATUSES
    assert {IncidentStatus.RESOLVED, IncidentStatus.DISCARDED} == HUMAN_ONLY_STATUSES


def test_the_agent_can_only_read():
    assert {t for t, kind in POLICY.items() if kind == READ} >= mcp_client.AGENT_TOOLS
    assert set(agent_config.DEFAULT_OAUTH_SCOPES.split()) == {"incidents:read", "inventory:read"}


def test_none_of_the_briefings_irreversible_actions_has_a_tool():
    for action in BRIEFING_IRREVERSIBLE:
        assert not any(action in tool for tool in all_tools()), action


def test_only_the_password_reset_flow_can_send_email():
    senders = set()
    for path in [
        *ROOT.joinpath("services").rglob("*.py"),
        *ROOT.joinpath("data").rglob("*.py"),
        *ROOT.joinpath("mcps").rglob("*.py"),
    ]:
        tree = ast.parse(path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.ImportFrom) and (
                node.module == "services.core.email"
                or (node.module == "services.core" and any(a.name == "email" for a in node.names))
            ):
                senders.add(path.relative_to(ROOT).as_posix())
    # Exactly one importer: the password-reset messages. No agent, RFP or MCP code.
    assert senders == {"services/auth/emails.py"}, senders
