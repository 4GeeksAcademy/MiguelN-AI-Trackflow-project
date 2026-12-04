"""Re-export of `trackflow_shared.guardrails.normalize`.

The module moved to the shared package in the NIST audit (2026-11-30), so the RFP
pipeline under `data/` can use the same guards; the agent keeps importing it here.
"""

from trackflow_shared.guardrails.normalize import *  # noqa: F403
