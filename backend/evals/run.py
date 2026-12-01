"""Run the eval set.

    python -m evals.run                    fixture mode: free, deterministic, part of `make check`
    python -m evals.run --live             live model (spends API credits; ask first)
    python -m evals.run --live --model claude-opus-5-5
    python -m evals.run --live --heldout   the held-out set, never tuned on
    python -m evals.run --rescore FILE     score a saved run again (free: no model is called)

Fixture mode proves the lookups, the assistant loop, the number check and the scorer
end to end. It cannot tell whether a model picks the right lookup; only a live run can.
A live run asks every question three times and writes its table to docs/EVALS.md,
one section per model, so two models can sit side by side. It also saves every answer
to a file under backend/evals/runs/, to be committed with the table, so the score can
be checked again later with --rescore.
"""

import argparse
import json
import subprocess
import sys
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from app.assistant import answer_question
from app.cache import TTLCache
from app.config import REPO_ROOT, Settings, get_settings
from app.db import load_database
from app.llm import (
    AnthropicClient,
    FixtureClient,
    ModelClient,
    ModelUnavailable,
    load_fixtures,
)
from app.lookups import Lookups
from app.sources import build_source
from evals.scoring import passes

EVALS_DIR = Path(__file__).resolve().parent
RESULTS_FILE = REPO_ROOT / "docs" / "EVALS.md"
# One file per live run: every answer as the scorer saw it. Committed with the table.
RUNS_DIR = EVALS_DIR / "runs"
TIERS = ("direct", "indirect", "comparison", "refusal")
LIVE_RUNS = 3


@dataclass(frozen=True)
class Outcome:
    question: dict[str, Any]
    answers: tuple[str, ...]
    passed: tuple[bool, ...]
    cost_usd: float
    # Whether each reply was a refusal, and which lookups each one called. The scorer
    # needs the first; both are saved with the answers so a run can be studied later.
    refused: tuple[bool, ...] = ()
    lookups: tuple[tuple[dict[str, str], ...], ...] = ()

    @property
    def stable_pass(self) -> bool:
        """Right every time it was asked."""
        return all(self.passed)


def load_questions(heldout: bool = False) -> list[dict[str, Any]]:
    if heldout:
        document = json.loads((EVALS_DIR / "questions_heldout.json").read_text())
        held: list[dict[str, Any]] = document["questions"]
        return held
    questions: list[dict[str, Any]] = json.loads((EVALS_DIR / "questions.json").read_text())
    return questions


def run(client: ModelClient, lookups: Lookups, runs: int, heldout: bool = False) -> list[Outcome]:
    outcomes = []
    for question in load_questions(heldout):
        answers: list[str] = []
        passed: list[bool] = []
        refused: list[bool] = []
        called: list[tuple[dict[str, str], ...]] = []
        cost = 0.0
        for _ in range(runs):
            try:
                result = answer_question(question["question"], client, lookups)
            except ModelUnavailable as error:
                # One outage must not throw away a paid run: count it and carry on.
                answers.append(f"<model unavailable: {error}>")
                passed.append(False)
                refused.append(False)
                called.append(())
                continue
            answers.append(result.answer)
            passed.append(passes(question, result.answer, result.refused))
            refused.append(result.refused)
            called.append(
                tuple({"name": call.name, "window": call.window} for call in result.lookups_called)
            )
            cost += result.cost_usd
        outcomes.append(
            Outcome(question, tuple(answers), tuple(passed), cost, tuple(refused), tuple(called))
        )
    return outcomes


def commit_of_tree() -> str:
    """The commit the run was made on, or "unknown" outside a git checkout."""
    try:
        done = subprocess.run(
            ["git", "rev-parse", "HEAD"],  # noqa: S607
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
            check=True,
        )
    except (OSError, subprocess.CalledProcessError):
        return "unknown"
    return done.stdout.strip()


def run_record(
    model: str, outcomes: list[Outcome], runs: int, heldout: bool, when: datetime
) -> dict[str, Any]:
    """Everything needed to score a run again: each question as asked, and every answer."""
    return {
        "model": model,
        "set": "heldout" if heldout else "tuning",
        "run_at": when.isoformat(timespec="seconds"),
        "commit": commit_of_tree(),
        "runs_per_question": runs,
        "cost_usd": round(sum(o.cost_usd for o in outcomes), 6),
        "questions": [
            {
                "id": o.question["id"],
                "tier": o.question["tier"],
                "question": o.question["question"],
                "refuse": o.question["refuse"],
                "expect": o.question.get("expect"),
                "runs": [
                    {"answer": answer, "refused": refused, "lookups": list(called), "passed": ok}
                    for answer, refused, called, ok in zip(
                        o.answers, o.refused, o.lookups, o.passed, strict=True
                    )
                ],
            }
            for o in outcomes
        ],
    }


def write_run_file(
    model: str,
    outcomes: list[Outcome],
    runs: int,
    heldout: bool = False,
    directory: Path | None = None,
    when: datetime | None = None,
) -> Path:
    """Save every answer of a run to one JSON file and return its path."""
    when = when or datetime.now(UTC)
    directory = directory or RUNS_DIR
    directory.mkdir(parents=True, exist_ok=True)
    kind = "heldout" if heldout else "tuning"
    path = directory / f"{when.strftime('%Y-%m-%dT%H%MZ')}-{kind}-{model}.json"
    record = run_record(model, outcomes, runs, heldout, when)
    path.write_text(json.dumps(record, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return path


def rescore(path: Path) -> list[Outcome]:
    """Score a saved run again with today's scorer. No model is called.

    The question, its expected answer and each reply are read from the file, so the
    result does not depend on the question set as it stands now.
    """
    record = json.loads(path.read_text(encoding="utf-8"))
    outcomes = []
    for entry in record["questions"]:
        question = {key: entry[key] for key in ("id", "tier", "question", "refuse", "expect")}
        replies = entry["runs"]
        outcomes.append(
            Outcome(
                question,
                tuple(reply["answer"] for reply in replies),
                tuple(passes(question, reply["answer"], reply["refused"]) for reply in replies),
                0.0,
                tuple(reply["refused"] for reply in replies),
                tuple(tuple(reply["lookups"]) for reply in replies),
            )
        )
    return outcomes


def changed_since_saved(path: Path, outcomes: list[Outcome]) -> list[str]:
    """Runs whose pass or fail differs from what the file recorded, as "id run n"."""
    record = json.loads(path.read_text(encoding="utf-8"))
    return [
        f"{entry['id']} run {index}"
        for entry, outcome in zip(record["questions"], outcomes, strict=True)
        for index, (reply, ok) in enumerate(zip(entry["runs"], outcome.passed, strict=True), 1)
        if reply["passed"] != ok
    ]


def table(outcomes: list[Outcome], runs: int) -> str:
    """Results per tier. With several runs, a question passes only if every run did."""
    header = "| Tier | Questions | Passed | Rate |"
    rule = "|---|---|---|---|"
    if runs > 1:
        header = f"| Tier | Questions | Passed all {runs} runs | Rate | Single runs passed |"
        rule = "|---|---|---|---|---|"
    lines = [header, rule]
    for tier in (*TIERS, "all"):
        rows = [o for o in outcomes if tier in ("all", o.question["tier"])]
        if not rows:
            continue
        passed = sum(o.stable_pass for o in rows)
        line = f"| {tier} | {len(rows)} | {passed} | {passed / len(rows):.0%} |"
        if runs > 1:
            line += f" {sum(sum(o.passed) for o in rows)} of {len(rows) * runs} |"
        lines.append(line)
    return "\n".join(lines)


def failures(outcomes: list[Outcome]) -> str:
    lines = []
    for outcome in outcomes:
        if outcome.stable_pass:
            continue
        q = outcome.question
        expected = "a refusal" if q["refuse"] else json.dumps(q["expect"])
        lines.append(f"- **{q['id']}** ({q['tier']}): {q['question']}")
        lines.append(f"  - expected: {expected}")
        for index, (answer, ok) in enumerate(zip(outcome.answers, outcome.passed, strict=True), 1):
            lines.append(f"  - run {index} {'passed' if ok else 'FAILED'}: {answer}")
    return "\n".join(lines) or "None."


def write_live_section(
    model: str, outcomes: list[Outcome], runs: int, heldout: bool = False
) -> None:
    """Replace this model's section in docs/EVALS.md, or add it. The held-out set has its own."""
    key = f"heldout:{model}" if heldout else model
    title = f"`{model}`, held-out set" if heldout else f"`{model}`"
    begin, end = f"<!-- begin:{key} -->", f"<!-- end:{key} -->"
    when = datetime.now(UTC).strftime("%d %b %Y, %H:%M UTC")
    cost = sum(o.cost_usd for o in outcomes)
    section = (
        f"{begin}\n### {title}\n\nRun on {when}. {len(outcomes)} questions, {runs} runs each. "
        f"Cost: ${cost:.4f}.\n\n{table(outcomes, runs)}\n\n"
        f"Failures (any run):\n\n{failures(outcomes)}\n{end}"
    )
    current = RESULTS_FILE.read_text(encoding="utf-8")
    if begin in current:
        start, stop = current.index(begin), current.index(end) + len(end)
        current = current[:start] + section + current[stop:]
    else:
        current = current.replace("None yet.\n", "").rstrip() + "\n\n" + section + "\n"
    RESULTS_FILE.write_text(current, encoding="utf-8")


def build_lookups(settings: Settings) -> Lookups:
    return Lookups(load_database(build_source(settings)), TTLCache())


def fixture_settings() -> Settings:
    """Fixture mode never reads .env: it always scores the seeded file.

    The fixtures were generated from that file, and `make check` must not send a
    request to Mixpanel just because a local .env points the app at it.
    """
    return Settings(_env_file=None, event_source="file", anthropic_api_key="")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--live", action="store_true", help="call the live model (spends credits)")
    parser.add_argument("--model", help="model id for a live run (default: ANTHROPIC_MODEL)")
    parser.add_argument("--heldout", action="store_true", help="the held-out set (live only)")
    parser.add_argument("--rescore", type=Path, metavar="FILE", help="score a saved run again")
    arguments = parser.parse_args()

    if arguments.rescore is not None:
        outcomes = rescore(arguments.rescore)
        runs = max(len(o.answers) for o in outcomes)
        print(f"Evals, rescored from {arguments.rescore} (no model was called):\n")
        print(table(outcomes, runs))
        print("\nFailures (any run):\n" + failures(outcomes))
        changed = changed_since_saved(arguments.rescore, outcomes)
        if changed:
            print("\nScored differently from the saved run: " + ", ".join(changed))
            return 1
        print("\nEvery run scores as it did when the file was saved.")
        return 0

    if arguments.heldout and not arguments.live:
        print("evals: the held-out set has no fixtures; it only runs with --live.", file=sys.stderr)
        return 2
    if not arguments.live:
        lookups = build_lookups(fixture_settings())
        client: ModelClient = FixtureClient(load_fixtures(EVALS_DIR / "fixtures.json"))
        outcomes = run(client, lookups, runs=1)
        print("Evals, fixture mode (no model was called):\n")
        print(table(outcomes, runs=1))
        if not all(o.stable_pass for o in outcomes):
            print("\nFailures:\n" + failures(outcomes))
            return 1
        return 0

    settings = get_settings()
    if not settings.anthropic_api_key:
        print("evals: ANTHROPIC_API_KEY is not set, so there is no live run.", file=sys.stderr)
        return 2
    model = arguments.model or settings.anthropic_model
    client = AnthropicClient(settings.anthropic_api_key, model)
    lookups = build_lookups(settings)
    outcomes = run(client, lookups, runs=LIVE_RUNS, heldout=arguments.heldout)
    write_live_section(model, outcomes, LIVE_RUNS, heldout=arguments.heldout)
    saved = write_run_file(model, outcomes, LIVE_RUNS, heldout=arguments.heldout)
    print(f"Evals, live, {model}{', held-out set' if arguments.heldout else ''}:\n")
    print(table(outcomes, LIVE_RUNS))
    print("\nFailures (any run):\n" + failures(outcomes))
    print(f"\nWritten to {RESULTS_FILE.relative_to(REPO_ROOT)}. A failing question is a finding.")
    print(f"Every answer saved to {saved.relative_to(REPO_ROOT)}. Commit it with the table.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
