"""Prompt-injection guards that every model-calling runtime shares.

`normalize`, `input_guard` and `isolation` are pure standard-library code: the
agent (`services/agent/`), the knowledge assistant (`services/knowledge/`) and the
RFP pipeline (`data/pipelines/rfp_intake/`, which may not import `services/`)
all clean and envelope external text with the same rules. They moved here from
`services/agent/guardrails/` in the NIST audit (2026-11-30); the old modules
re-export them, so the agent's imports did not change.
"""
