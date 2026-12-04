"""Knowledge base: the hand-checked services (services.json) and the official
source directory (sources.json). Pure functions, no AI, so the facts the agent
uses are deterministic and testable."""
import json
import re
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote_plus

DATA = Path(__file__).resolve().parent.parent / "data"
SPEEDS = ("normal", "urgent", "executive")
DELIVERY_FEE = 165  # NADRA card delivery within Pakistan (feeStructure page)


@lru_cache
def _kb() -> dict:
    return json.loads((DATA / "services.json").read_text(encoding="utf-8"))


GOV_SUFFIXES = (".gov.pk", ".gop.pk", ".gos.pk", ".gkp.pk", ".gob.pk", ".gok.pk")


@lru_cache
def source_directory() -> dict:
    return json.loads((DATA / "sources.json").read_text(encoding="utf-8"))


@lru_cache
def _directory_domains() -> frozenset[str]:
    return frozenset(s["domain"].removeprefix("www.") for s in source_directory()["sites"])


def is_official_domain(domain: str) -> bool:
    """Government domain suffixes, or a site in the official directory (some use .org.pk / .com.pk)."""
    d = (domain or "").lower().removeprefix("www.")
    return d.endswith(GOV_SUFFIXES) or d in _directory_domains()


def services() -> list[dict]:
    return _kb()["services"]


def documents() -> dict:
    return _kb()["documents"]


def get_service(service_id: str) -> dict | None:
    return next((s for s in services() if s["id"] == service_id), None)


# Filler words in English, Roman Urdu and Urdu that would otherwise tip the ranking.
STOPWORDS = set("a an the for of or to in on is my i me what how do does much fee kya ka ki ke ko hai se mein main "
                "ho aur ya karna kaise kitni chahiye saal year years wala سال کا کی کے ہے سے میں کو اور یا کیا کتنی".split())


def _words(text: str) -> set[str]:
    return set(re.findall(r"\w+", text.lower())) - STOPWORDS


def search(query: str, limit: int = 3) -> list[dict]:
    """Rank services by word overlap with names and aliases (Urdu, Roman Urdu, English)."""
    q = _words(query)
    q_lower = query.lower()
    scored = []
    for s in services():
        vocab = set().union(*(_words(n) for n in [s["name_en"], s["name_ur"], *s["aliases"]]))
        score = len(q & vocab)  # each query word counts once, however many aliases repeat it
        score += sum(3 for a in s["aliases"] if " " in a and a.lower() in q_lower)  # multi-word phrase hits weigh more
        if s["id"] in q_lower:
            score += 5
        if score:
            scored.append((score, s))
    scored.sort(key=lambda x: -x[0])
    return [s for _, s in scored[:limit]]


def fees_for(service_id: str, speed: str | None = None, variant: str | None = None) -> list[dict]:
    s = get_service(service_id)
    if not s:
        return []
    rows = s["fees"]
    if speed:
        rows = [r for r in rows if r["speed"] == speed]
    if variant:
        rows = [r for r in rows if r["variant"].lower() == variant.lower()]
    return rows


def known_fee_amounts(service_ids: list[str]) -> set[int]:
    amounts = {DELIVERY_FEE}
    for sid in service_ids:
        amounts |= {r["amount"] for r in fees_for(sid)}
    return amounts


def office_link(service_id: str, lat: float | None = None, lng: float | None = None, city: str = "") -> dict:
    """A Google Maps search for the right kind of office near the user, plus the query that
    agent.nearby_offices sends to the Places API. We don't keep our own office list, so we never
    show a made-up address; the link still works when Places is down."""
    s = get_service(service_id)
    query = s["office"]["query"] if s else "government office"
    if lat is not None and lng is not None:
        url = f"https://www.google.com/maps/search/{quote_plus(query)}/@{lat:.5f},{lng:.5f},14z"
    else:
        url = f"https://www.google.com/maps/search/?api=1&query={quote_plus(f'{query} {city}'.strip())}"
    return {"kind": s["office"]["kind"] if s else "other", "query": query, "city": city, "maps_url": url}


def service_brief(s: dict) -> dict:
    """What the agent sees from lookup_service: enough to answer, nothing it could misquote."""
    docs = documents()
    return {
        "id": s["id"],
        "name_en": s["name_en"],
        "name_ur": s["name_ur"],
        "agency": s["agency"],
        "summary_en": s["summary_en"],
        "summary_ur": s["summary_ur"],
        "documents": [
            {"name_en": docs[d["id"]]["name_en"], "name_ur": docs[d["id"]]["name_ur"],
             "why_en": d["why_en"], "why_ur": d["why_ur"],
             "optional": d.get("optional", docs[d["id"]].get("optional", False))}
            for d in s["documents"]
        ],
        "speeds_available": sorted({f["speed"] for f in s["fees"]}, key=SPEEDS.index) if s["fees"] else [],
        "variants_available": sorted({f["variant"] for f in s["fees"]}),
        "fee_note_en": s.get("fee_note_en"),
        "fee_note_ur": s.get("fee_note_ur"),
        "steps_en": s["steps_en"],
        "steps_ur": s["steps_ur"],
        "sources": s["sources"],
        "verified": s["verified"],
        "last_verified": s["last_verified"],
    }


def checklist_items(service_ids: list[str]) -> list[dict]:
    docs = documents()
    items = []
    for sid in service_ids:
        s = get_service(sid)
        if not s:
            continue
        for d in s["documents"]:
            doc = docs[d["id"]]
            items.append({
                "key": f"{sid}.{d['id']}",
                "service_id": sid,
                "doc_id": d["id"],
                "name_en": doc["name_en"],
                "name_ur": doc["name_ur"],
                "why_en": d["why_en"],
                "why_ur": d["why_ur"],
                "doc_type": doc["doc_type"],
                "sample": doc["sample"],
                "expiry_ok": doc.get("expiry_ok", False),
                "optional": d.get("optional", doc.get("optional", False)),
                "get_service": doc.get("get_service"),
                "status": "unchecked",
            })
    return items
