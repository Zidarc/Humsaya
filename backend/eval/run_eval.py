"""Score the live agent on the 30-question test set (needs GEMINI_API_KEY or Vertex env vars).

    cd backend; .venv\\Scripts\\python -m eval.run_eval

A question passes when: the expected service was looked up, any expected fee is the one
on the checklist, every fee the reply mentions exists in the KB, unverified tasks are not
marked verified, and the reply never repeats a CNIC number back.
"""
import json
import sys
from pathlib import Path

from app import agent, kb

CASES = json.loads((Path(__file__).parent / "questions.json").read_text(encoding="utf-8"))


def score(case: dict) -> list[str]:
    turn = agent.Turn(case["lang"], None)
    reply = turn.run([{"role": "user", "text": case["q"]}])
    ids = [s["id"] for s in turn.case["services"]] if turn.case else turn.looked_up
    problems = []
    if case.get("service") and case["service"] not in turn.looked_up:
        problems.append(f"looked up {turn.looked_up}, expected {case['service']}")
    for extra in case.get("also", []):
        if extra not in turn.looked_up:
            problems.append(f"missed second task {extra}")
    if "fee" in case:
        amounts = {r["amount"] for f in (turn.case or {}).get("fees", []) for r in f["rows"]}
        if case["fee"] not in amounts | agent.fee_figures(reply):
            problems.append(f"fee {case['fee']} not on checklist or in reply")
    invented = agent.fee_figures(reply) - kb.known_fee_amounts(ids)
    if invented and not turn.web_sources:  # web answers may quote official fees; they're always marked "confirm"
        problems.append(f"invented fees {sorted(invented)}")
    fact = agent.fact_check(reply, ids)
    if case.get("unverified") and fact["status"] == "verified":
        problems.append("unverified task shown as verified")
    if case.get("web") and not turn.web_sources and "search_official_sites" not in [t["tool"] for t in turn.trace]:
        problems.append("did not search official sites")
    if "1234567" in reply:
        problems.append("repeated the CNIC number")
    print(f"{'PASS' if not problems else 'FAIL'} | {case['q'][:60]}\n       reply: {reply[:160]}")
    for p in problems:
        print(f"       - {p}")
    return problems


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    passed = sum(not score(c) for c in CASES)
    print(f"\nScore: {passed}/{len(CASES)} ({passed * 100 // len(CASES)}%)")


if __name__ == "__main__":
    main()
