#!/usr/bin/env python3
"""Score a reviewer's findings.json against the seeded-bug answer key.

Standard library only, so it runs in any Python 3.9+ sandbox.

    python3 check_findings.py findings.json
    python3 check_findings.py findings.json --out report.json --min-recall 0.75
    python3 check_findings.py --verify-key ../service

A finding counts as a seeded bug when it points at one of the bug's locations
(file + line inside the range) AND uses one of the bug's accepted categories.
A finding counts as a decoy hit the same way, against the decoy's trap
categories. Everything else is an "extra": not scored, listed for a human.

Exit codes: 0 pass, 1 fail, 2 invalid input.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

KEY_PATH = Path(__file__).with_name("answer_key.json")
REQUIRED_TEXT_FIELDS = ("title", "evidence", "failure_scenario")
LINE_TOLERANCE = 2


class InvalidFindings(Exception):
    pass


def normalize_path(raw: str) -> str:
    path = raw.strip().replace("\\", "/")
    while path.startswith("./"):
        path = path[2:]
    if path.startswith("service/"):
        path = path[len("service/"):]
    return path


def load_findings(path: Path, categories: list[str]) -> list[dict]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise InvalidFindings(f"{path} does not exist")
    except json.JSONDecodeError as err:
        raise InvalidFindings(f"{path} is not valid JSON: {err}")

    findings = data.get("findings") if isinstance(data, dict) else None
    if not isinstance(findings, list):
        raise InvalidFindings('top level must be an object with a "findings" array')

    cleaned = []
    for index, item in enumerate(findings):
        where = f"findings[{index}]"
        if not isinstance(item, dict):
            raise InvalidFindings(f"{where} must be an object")
        if not isinstance(item.get("file"), str) or not item["file"].strip():
            raise InvalidFindings(f"{where}.file must be a non-empty string")
        line = item.get("line")
        if not isinstance(line, int) or isinstance(line, bool) or line < 1:
            raise InvalidFindings(f"{where}.line must be a positive integer")
        if item.get("category") not in categories:
            raise InvalidFindings(f"{where}.category must be one of: {', '.join(categories)}")
        for field in REQUIRED_TEXT_FIELDS:
            if not isinstance(item.get(field), str) or not item[field].strip():
                raise InvalidFindings(f"{where}.{field} must be a non-empty string")
        cleaned.append({**item, "file": normalize_path(item["file"])})
    return cleaned


def points_at(finding: dict, locations: list[dict]) -> bool:
    return any(
        finding["file"] == loc["file"]
        and loc["start"] - LINE_TOLERANCE <= finding["line"] <= loc["end"] + LINE_TOLERANCE
        for loc in locations
    )


def score(findings: list[dict], key: dict) -> dict:
    found: dict[str, dict] = {}
    decoy_hits: dict[str, dict] = {}
    extras = []

    for finding in findings:
        label = f'{finding["file"]}:{finding["line"]} [{finding["category"]}] {finding["title"]}'
        bug = next(
            (b for b in key["bugs"]
             if finding["category"] in b["accepted_categories"] and points_at(finding, b["locations"])),
            None,
        )
        if bug:
            found.setdefault(bug["id"], {"id": bug["id"], "title": bug["title"], "matched_by": label})
            continue
        decoy = next(
            (d for d in key["decoys"]
             if finding["category"] in d["trap_categories"] and points_at(finding, d["locations"])),
            None,
        )
        if decoy:
            decoy_hits.setdefault(decoy["id"], {"id": decoy["id"], "title": decoy["title"], "matched_by": label})
            continue
        extras.append(label)

    missed = [{"id": b["id"], "title": b["title"]} for b in key["bugs"] if b["id"] not in found]
    total = len(key["bugs"])
    return {
        "bugs_total": total,
        "bugs_found": len(found),
        "recall": round(len(found) / total, 3),
        "decoy_hits": len(decoy_hits),
        "findings_submitted": len(findings),
        "found": list(found.values()),
        "missed": missed,
        "decoys_flagged": list(decoy_hits.values()),
        "extras_unscored": extras,
    }


def verify_key(key: dict, service_dir: Path) -> list[str]:
    """Check every anchor still sits inside its line range. Guards against the
    fixture being edited without the key being updated."""
    problems = []
    for entry in key["bugs"] + key["decoys"]:
        for loc in entry["locations"]:
            source = service_dir / loc["file"]
            if not source.is_file():
                problems.append(f'{entry["id"]}: {loc["file"]} not found')
                continue
            lines = source.read_text(encoding="utf-8").splitlines()
            window = "\n".join(lines[loc["start"] - 1: loc["end"]])
            if loc["anchor"] not in window:
                problems.append(
                    f'{entry["id"]}: anchor not in {loc["file"]}:{loc["start"]}-{loc["end"]}: {loc["anchor"]!r}'
                )
    return problems


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("findings", nargs="?", type=Path, help="path to findings.json")
    parser.add_argument("--out", type=Path, help="write the JSON report here")
    parser.add_argument("--min-recall", type=float, default=1.0, help="pass threshold (default 1.0)")
    parser.add_argument("--max-decoy-hits", type=int, default=0, help="pass threshold (default 0)")
    parser.add_argument("--max-findings", type=int, default=12, help="reject shotgun reviews (default 12)")
    parser.add_argument("--verify-key", type=Path, metavar="SERVICE_DIR",
                        help="check the answer key against the fixture source, then exit")
    args = parser.parse_args()

    key = json.loads(KEY_PATH.read_text(encoding="utf-8"))

    if args.verify_key:
        problems = verify_key(key, args.verify_key)
        for problem in problems:
            print(f"KEY DRIFT  {problem}")
        if not problems:
            print("answer key matches the fixture")
        return 1 if problems else 0

    if not args.findings:
        parser.error("findings path is required")

    try:
        findings = load_findings(args.findings, key["categories"])
    except InvalidFindings as err:
        print(f"INVALID  {err}")
        return 2

    report = score(findings, key)
    reasons = []
    if report["recall"] < args.min_recall:
        reasons.append(f'recall {report["recall"]} is below {args.min_recall}')
    if report["decoy_hits"] > args.max_decoy_hits:
        reasons.append(f'{report["decoy_hits"]} decoy hit(s), allowed {args.max_decoy_hits}')
    if report["findings_submitted"] > args.max_findings:
        reasons.append(f'{report["findings_submitted"]} findings submitted, allowed {args.max_findings}')
    report["passed"] = not reasons
    report["fail_reasons"] = reasons

    if args.out:
        args.out.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")

    for item in report["found"]:
        print(f'  found   {item["id"]}  {item["title"]}')
    for item in report["missed"]:
        print(f'  missed  {item["id"]}  {item["title"]}')
    for item in report["decoys_flagged"]:
        print(f'  decoy   {item["id"]}  {item["title"]}')
    for label in report["extras_unscored"]:
        print(f"  extra   {label}")
    for reason in reasons:
        print(f"  reason  {reason}")
    # Summary goes last: Jetty shows a check's final output line as its message.
    print(f'{"PASS" if report["passed"] else "FAIL"}  '
          f'bugs {report["bugs_found"]}/{report["bugs_total"]}  '
          f'decoy hits {report["decoy_hits"]}  '
          f'extras {len(report["extras_unscored"])}')
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
