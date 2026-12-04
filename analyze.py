"""The brief's command: `python analyze.py data/raw/incidents-trackflow.csv`.

The analysis is stdlib only, so any Python 3.10+ runs it: when the project
is not installed (`uv run` installs it), `packages/shared` is put on the import path.
"""

import sys
from pathlib import Path

try:
    import trackflow_shared  # noqa: F401
except ModuleNotFoundError:
    sys.path.insert(0, str(Path(__file__).resolve().parent / "packages" / "shared"))

from scripts.analyze_incidents import main

if __name__ == "__main__":
    raise SystemExit(main())
