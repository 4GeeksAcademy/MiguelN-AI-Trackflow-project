"""Incident Report Processor CLI: `python analyze.py data/raw/incidents-trackflow.csv`.

Prints the console report from `contexts/indicent-file-analysis.md`, then asks whether
to export the metrics to CSV (one row per metric). The analysis itself lives in
`trackflow_shared.incidents_analysis`, shared with the backoffice upload screen
(`POST /api/incidents/analysis`), so both report the same numbers.

`--export PATH` / `--no-export` skip the question for scripted runs; without a terminal
and without either flag nothing is exported. No customer email is ever printed or
exported.

Exit codes: 0 analysed, 1 the file is missing, unreadable or not an incident export.
"""

from __future__ import annotations

import argparse
import sys
from collections.abc import Callable, Sequence
from pathlib import Path

from trackflow_shared.incidents_analysis import (
    AnalysisError,
    analyze_csv_file,
    export_csv,
    format_report,
)

DEFAULT_CSV = Path("data/raw/incidents-trackflow.csv")
EXPORT_PROMPT = "Export results to CSV? [y / n]: "


def default_export_path(source: Path) -> Path:
    """`incidents-trackflow.csv` -> `incidents-trackflow_results.csv`, beside the source."""
    return source.with_name(f"{source.stem}_results.csv")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="analyze.py",
        description="Validate and summarise a TrackFlow helpdesk incident export (CSV).",
    )
    parser.add_argument(
        "csv_path",
        nargs="?",
        type=Path,
        default=DEFAULT_CSV,
        help=f"the helpdesk export to analyse (default: {DEFAULT_CSV})",
    )
    choice = parser.add_mutually_exclusive_group()
    choice.add_argument("--export", type=Path, metavar="PATH", help="write the metrics CSV here")
    choice.add_argument("--no-export", action="store_true", help="do not ask, do not export")
    return parser


def main(
    argv: Sequence[str] | None = None,
    *,
    ask: Callable[[str], str] = input,
    interactive: bool | None = None,
) -> int:
    args = build_parser().parse_args(argv)
    source: Path = args.csv_path
    try:
        analysis = analyze_csv_file(source)
    except FileNotFoundError:
        print(f"File not found: {source}", file=sys.stderr)
        return 1
    except UnicodeDecodeError:
        print(f"{source} is not a UTF-8 text file.", file=sys.stderr)
        return 1
    except AnalysisError as error:
        print(f"{source}: {error}", file=sys.stderr)
        return 1

    print(format_report(analysis, source.name))

    target: Path | None = args.export
    if target is None and not args.no_export:
        if interactive is None:
            interactive = sys.stdin.isatty()
        if interactive:
            try:
                answer = ask(EXPORT_PROMPT)
            except EOFError:
                answer = ""
            if answer.strip().lower() in {"y", "yes", "s", "si", "sí"}:
                target = default_export_path(source)

    if target is not None:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(export_csv(analysis), encoding="utf-8")
        print(f"Metrics exported to {target}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
