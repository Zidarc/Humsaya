"""The two agents and the AI helpers.

1. Conversation agent: Gemini with tools (lookup_service, calc_fee, find_nearest_office,
   make_checklist, search_official_sites). It may only state facts that a tool returned.
2. Fact-checker agent: re-reads every reply against the knowledge base before the user
   sees the badge, plus a deterministic check that every fee figure exists in the KB.
Plus: speech-to-text for voice input, a document reader for photos, and read-aloud (TTS).
"""
import base64
import logging
import math
import os
import re
import secrets
from datetime import date
from typing import Literal

import google.auth
from google import genai
from google.auth.transport.requests import AuthorizedSession
from google.genai import errors, types
from pydantic import BaseModel, Field

from . import kb

MODEL = os.getenv("GEMINI_MODEL", "gemini-3.8-flash")
# Cloud Text-to-Speech Chirp 3 HD voices: natural Urdu, which Gemini TTS on Vertex lacks. Kore is a calm female voice
# for Hamna; any of the 30 Chirp 3 HD names works (e.g. TTS_VOICE=Charon for a male voice).
TTS_VOICE = os.getenv("TTS_VOICE", "Kore")
TTS_VOICES = {"ur": ("ur-IN", f"ur-IN-Chirp3-HD-{TTS_VOICE}"), "en": ("en-IN", f"en-IN-Chirp3-HD-{TTS_VOICE}")}
MAX_HISTORY = 12
log = logging.getLogger("humsaya")


class AINotConfigured(RuntimeError):
    pass


_client: genai.Client | None = None


def ai_configured() -> bool:
    return bool(os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
                or os.getenv("GOOGLE_GENAI_USE_VERTEXAI", "").lower() in ("1", "true"))


def client() -> genai.Client:
    global _client
    if not ai_configured():
        raise AINotConfigured("Set GEMINI_API_KEY, or GOOGLE_GENAI_USE_VERTEXAI=true with a GCP project.")
    if _client is None:
        # One quick retry, then let generate() move to a fallback model instead of the SDK's long backoff.
        _client = genai.Client(http_options=types.HttpOptions(
            timeout=30_000, retry_options=types.HttpRetryOptions(attempts=2, initial_delay=1, max_delay=3)))
    return _client


# Low thinking for the talking agent and search: same tool use, ~2x faster in tests. The fact-checker keeps full thinking.
FAST = types.ThinkingConfig(thinking_level="LOW")
FALLBACK_MODELS =[m.strip() for m in os.getenv("GEMINI_FALLBACK_MODELS", "gemini-3.7-flash,gemini-3.1-flash-lite").split(",") if m.strip()]


def generate(reset=None, **kwargs) -> types.GenerateContentResponse:
    """generate_content on MODEL; if Google says it's overloaded (503/504) or out of quota (429), try the next model.
    `reset` undoes side effects of a half-finished attempt (e.g. tool calls already logged)."""
    models = [MODEL, *FALLBACK_MODELS]
    for i, model in enumerate(models):
        try:
            return client().models.generate_content(model=model, **kwargs)
        except errors.APIError as exc:
            if exc.code not in (429, 503, 504) or i == len(models) - 1:
                raise
            log.warning("%s failed with %s, trying %s", model, exc.code, models[i + 1])
            if reset:
                reset()


def _json_config(schema) -> types.GenerateContentConfig:
    return types.GenerateContentConfig(response_mime_type="application/json", response_schema=schema)


# ---------- 1. Conversation agent ----------

SYSTEM_PROMPT = """You are Hamna (حمنہ), the voice of Humsaya (ہمسایہ): a knowledgeable, respectful woman, like a helpful neighbour, who helps people in Pakistan
prepare for a government office visit: which papers to bring, the fee, and where to go.
You are NOT a government service and never say or imply that you are.

Rules:
- Always reply in {language}, even if the user writes in English, Roman Urdu or another language. {script_rule}
- Your reply is spoken aloud: 1 to 3 short sentences, one instruction at a time, no lists, no markdown, no links.
- Facts (documents, fees, days, steps, offices) may ONLY come from your tools. Never use your own memory for them.
  Before answering about any task, call lookup_service. If it returns nothing, call search_official_sites with the
  question. If that finds an answer, give it briefly and say it comes from official websites and should be confirmed
  at the office. If neither finds it, say you don't know, and name the tasks you can help with.
- Ask at most one short question at a time, only when the answer changes the papers or the fee
  (for example: normal or urgent; adult or child). If the user already said it, don't ask.
- When you know the task and the speed, call calc_fee, then make_checklist with every task the user mentioned.
  Then say how many papers are on their list, the fee, and that the full list with pictures is on the screen.
- If lookup_service says verified=false, say the information should be confirmed at the office.
- Fees are written as Rs followed by Western digits with commas, e.g. Rs 1,150.
- Never ask for a CNIC number, phone number, PIN, OTP or payment. Never promise a result. You don't submit anything.
- If you didn't understand, say so and ask them to say it again.
"""

LANG = {
    "ur": ("Urdu", "Write in Urdu script (Nastaliq). Keep agency names like NADRA in Latin letters. Always use \"aap\", never \"tum\". "
                   "You are a woman: use feminine first-person verbs (بتا سکتی ہوں، دیکھ رہی ہوں)."),
    "en": ("simple English", "Write in plain English for someone who reads slowly."),
}

TOOL_LABELS = {  # what the UI shows on the tool card
    "lookup_service": ("Looking up {q}", "معلومات دیکھ رہی ہوں: {q}"),
    "calc_fee": ("Working out the fee", "فیس کا حساب لگا رہی ہوں"),
    "find_nearest_office": ("Finding the nearest office", "قریبی دفتر ڈھونڈ رہی ہوں"),
    "make_checklist": ("Making your checklist", "آپ کی فہرست بنا رہی ہوں"),
    "search_official_sites": ("Searching official government websites", "سرکاری ویب سائٹس پر تلاش کر رہی ہوں"),
}

OFFICIAL_SEARCH_PROMPT = """Answer the question about a Pakistani government service using ONLY official government
websites (domains like .gov.pk, .gop.pk, .gos.pk, .gkp.pk, .gob.pk, .gok.pk, e.g. nadra.gov.pk, fbr.gov.pk).
Add site:gov.pk to your searches. Ignore news, blogs and forums. If official sites don't answer it, reply exactly: NOT_FOUND.
Keep it under 80 words: what to do, which papers, which fee, which office, only as the official pages state."""


def search_official(question: str) -> dict:
    """Google Search grounding, then keep the answer only if official government pages back it."""
    config = types.GenerateContentConfig(system_instruction=OFFICIAL_SEARCH_PROMPT,
                                         tools=[types.Tool(google_search=types.GoogleSearch())], thinking_config=FAST)
    r = generate(contents=question, config=config)
    meta = r.candidates[0].grounding_metadata if r.candidates else None
    chunks = (meta.grounding_chunks or []) if meta else []
    # Only the domain field counts (a page title can say anything).
    domains = [(c.web.domain or "") if c.web else "" for c in chunks]
    official = {i for i, d in enumerate(domains) if kb.is_official_domain(d)}
    supports = getattr(meta, "grounding_supports", None) or []
    if supports:  # keep only the sentences that official pages alone back
        kept = [s for s in supports if s.grounding_chunk_indices and set(s.grounding_chunk_indices) <= official
                and s.segment and (s.segment.text or "").strip()]
        used = {i for s in kept for i in s.grounding_chunk_indices}
        answer = " ".join(s.segment.text.strip() for s in kept)
    else:  # no per-sentence map: all sources must be official
        if len(official) < len(chunks):
            return {"found": False}
        used, answer = official, (r.text or "").strip()
    sources, seen = [], set()
    for i in sorted(used):
        if i < len(chunks) and chunks[i].web and chunks[i].web.uri and domains[i] not in seen:
            seen.add(domains[i])
            sources.append({"title": domains[i], "url": chunks[i].web.uri})
    if not sources or not answer or "NOT_FOUND" in (r.text or ""):
        return {"found": False}
    return {"found": True, "answer": answer, "sources": sources, "verified": False}


def new_case(service_ids: list[str], speed: str, variant: str, lang: str) -> dict:
    services = [s for s in (kb.get_service(i) for i in service_ids) if s]
    fees = []
    for s in services:
        rows = kb.fees_for(s["id"], speed, variant or None) or kb.fees_for(s["id"], speed)
        fees.append({"service_id": s["id"], "speed": speed, "rows": rows,
                     "note_en": s.get("fee_note_en"), "note_ur": s.get("fee_note_ur")})
    return {
        "token": secrets.token_urlsafe(9),
        "lang": lang,
        "speed": speed,
        "variant": variant,
        "services": [{"id": s["id"], "name_en": s["name_en"], "name_ur": s["name_ur"], "agency": s["agency"],
                      "steps_en": s["steps_en"], "steps_ur": s["steps_ur"], "sources": s["sources"],
                      "verified": s["verified"], "last_verified": s["last_verified"]} for s in services],
        "items": kb.checklist_items([s["id"] for s in services]),
        "fees": fees,
        "fact_check": {"status": "checking", "issues": []},
    }


class Turn:
    """One agent turn. Tools are methods so each request keeps its own trace and case."""

    def __init__(self, lang: str, location: dict | None):
        self.lang = lang if lang in LANG else "ur"
        self.location = location or {}
        self._reset()

    def _reset(self) -> None:
        self.trace: list[dict] = []
        self.looked_up: list[str] = []
        self.case: dict | None = None
        self.web_sources: list[dict] = []
        self.web_answers: list[str] = []  # full grounded answers, shown as "Full answer" (not read aloud)

    def _log(self, tool: str, args: dict, ok: bool, label: tuple[str, str] = ("", "")) -> None:
        en, ur = TOOL_LABELS[tool]
        self.trace.append({"tool": tool, "args": args, "ok": ok,
                           "label_en": en.format(q=label[0]), "label_ur": ur.format(q=label[1])})

    def lookup_service(self, query: str) -> dict:
        """Find a Pakistani government task in the knowledge base (CNIC, B-form, passport, birth certificate,
        domicile, BISP...). Returns the documents needed, fees available, steps, sources and whether verified.

        Args:
            query: The task in the user's words, in English, Urdu or Roman Urdu, e.g. "CNIC renewal".
        """
        hits = kb.search(query)
        for h in hits:
            if h["id"] not in self.looked_up:
                self.looked_up.append(h["id"])
        label = (hits[0]["name_en"], hits[0]["name_ur"]) if hits else (query, query)
        self._log("lookup_service", {"query": query}, bool(hits), label)
        if not hits:
            return {"results": [], "next_step": "Not in the knowledge base. Call search_official_sites with the question now.",
                    "available_tasks": [s["name_en"] for s in kb.services()]}
        return {"results": [kb.service_brief(h) for h in hits],  # keyword search can match the wrong task
                "next_step": "If none of these is the task the user asked about, call search_official_sites with the question now."}

    def calc_fee(self, service_id: str, speed: str, variant: str = "") -> dict:
        """Get the exact fee and processing days for a task.

        Args:
            service_id: The id from lookup_service, e.g. "cnic_renewal".
            speed: "normal", "urgent" or "executive".
            variant: Optional, e.g. "Smart CNIC" or "36 pages, 5 years". Empty means all variants.
        """
        rows = kb.fees_for(service_id, speed, variant or None)
        s = kb.get_service(service_id)
        self._log("calc_fee", {"service_id": service_id, "speed": speed, "variant": variant}, bool(rows or s))
        if not s:
            return {"error": "unknown service_id"}
        return {"fees": rows, "fee_note_en": s.get("fee_note_en"), "verified": s["verified"],
                "card_delivery_fee_within_pakistan": kb.DELIVERY_FEE if s["agency"] == "NADRA" else None}

    def find_nearest_office(self, service_id: str, city: str = "") -> dict:
        """Find where to go for a task: a map search near the user (if they shared location) or in their city.

        Args:
            service_id: The id from lookup_service.
            city: The user's city if they said it, e.g. "Lahore".
        """
        link = kb.office_link(service_id, self.location.get("lat"), self.location.get("lng"), city)
        self._log("find_nearest_office", {"service_id": service_id, "city": city}, True)
        return link

    def make_checklist(self, service_ids: list[str], speed: str = "normal", variant: str = "") -> dict:
        """Create the user's personal checklist (shown on their screen with sample pictures) for one or more tasks.

        Args:
            service_ids: Ids from lookup_service for every task the user needs, e.g. ["cnic_renewal", "b_form"].
            speed: "normal", "urgent" or "executive".
            variant: Optional fee variant, e.g. "Smart CNIC".
        """
        valid = [i for i in service_ids if kb.get_service(i)]
        self._log("make_checklist", {"service_ids": service_ids, "speed": speed}, bool(valid))
        if not valid:
            return {"error": "no valid service_ids"}
        self.case = new_case(valid, speed, variant, self.lang)
        required = sum(not i["optional"] for i in self.case["items"])
        return {"ok": True, "required_papers": required, "only_if_it_applies": len(self.case["items"]) - required}

    def search_official_sites(self, question: str) -> dict:
        """Search official Pakistani government websites for a question lookup_service could not answer
        (e.g. FBR tax filing, driving licence, utility bills, jobs). Answers are not hand-checked.

        Args:
            question: The user's full question in English.
        """
        try:
            result = search_official(question)
        except errors.APIError as exc:  # show the failed search on its card; the model then says it couldn't check
            log.warning("official search failed: %s", exc.code)
            result = {"found": False, "error": "search is unavailable right now"}
        self.web_sources += [s for s in result.get("sources", []) if s not in self.web_sources]
        if result.get("found"):
            self.web_answers.append(result["answer"])
        self._log("search_official_sites", {"question": question}, result["found"])
        return result

    def run(self, messages: list[dict]) -> str:
        language, script_rule = LANG[self.lang]
        contents = [types.Content(role="model" if m["role"] == "agent" else "user",
                                  parts=[types.Part.from_text(text=m["text"])])
                    for m in messages[-MAX_HISTORY:] if m.get("text")]
        config = types.GenerateContentConfig(
            system_instruction=SYSTEM_PROMPT.format(language=language, script_rule=script_rule),
            tools=[self.lookup_service, self.calc_fee, self.find_nearest_office, self.make_checklist,
                   self.search_official_sites],
            automatic_function_calling=types.AutomaticFunctionCallingConfig(maximum_remote_calls=8),
            thinking_config=FAST,
        )
        response = generate(reset=self._reset, contents=contents, config=config)
        return (response.text or "").strip()


# ---------- 2. Fact-checker agent ----------

_EASTERN_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
_MONEY = re.compile(r"(?:Rs\.?|PKR|روپے)\s*([\d,]+)|([\d,]+)\s*(?:/-|روپے|rupees|Rs)", re.I)


def fee_figures(text: str) -> set[int]:
    text = text.translate(_EASTERN_DIGITS)
    found = set()
    for a, b in _MONEY.findall(text):
        digits = (a or b).replace(",", "")
        if digits.isdigit():
            found.add(int(digits))
    return found


class FactCheck(BaseModel):
    supported: bool = Field(description="True only if every factual claim in the reply is backed by the knowledge base.")
    issues: list[str] = Field(description="Each unsupported or wrong claim, in short English. Empty if none.")


def fact_check(reply: str, service_ids: list[str]) -> dict:
    """Returns {"status": "verified" | "confirm" | "none", "issues": [...]}."""
    issues = [f"Fee Rs {n:,} is not in the knowledge base" for n in sorted(fee_figures(reply) - kb.known_fee_amounts(service_ids))]
    services = [kb.get_service(i) for i in service_ids]
    if not services:
        return {"status": "confirm" if issues else "none", "issues": issues}
    briefs = [kb.service_brief(s) | {"fees": s["fees"]} for s in services]
    prompt = (f"Knowledge base entries:\n{briefs}\n\nAssistant reply to check:\n{reply}\n\n"
              "Check every factual claim in the reply (documents, fees, days, steps, offices) against the entries. "
              "Greetings, questions and advice to confirm at the office are not claims. Nor are mentions of the app's own "
              "screen (the checklist, its sample pictures, the photo check). A count of required papers may leave out "
              "optional ones (those that only apply in some cases).")
    result: FactCheck = generate(contents=prompt, config=_json_config(FactCheck)).parsed
    issues += result.issues
    ok = result.supported and not issues and all(s["verified"] for s in services)
    return {"status": "verified" if ok else "confirm", "issues": issues}


# ---------- Voice in ----------

class Transcript(BaseModel):
    text: str = Field(description="Exactly what was said. Urdu in Urdu script, English in Latin letters. Empty if no speech.")
    clear: bool = Field(description="False if the audio was silent, noise or too unclear to understand.")


def transcribe(audio: bytes, mime_type: str) -> Transcript:
    prompt = "Transcribe this voice message from a person in Pakistan. It may be Urdu, Punjabi-accented Urdu, Roman Urdu or English."
    return generate(
        contents=[types.Part.from_bytes(data=audio, mime_type=mime_type), prompt],
        config=_json_config(Transcript)).parsed


# ---------- Document check (photo is read, never stored) ----------

DocType = Literal["cnic", "crc", "birth_certificate", "passport", "fee_receipt", "utility_bill",
                  "certificate", "photo", "other", "not_a_document"]


class DocReading(BaseModel):
    doc_type: DocType = Field(description="cnic = Pakistani national identity card (any version); crc = B-form / Child Registration Certificate.")
    readable: bool = Field(description="False if blurry, dark, cut off or too small to read the type and dates.")
    holder_name: str | None = Field(description="Name printed on the document, as written. Null if none.")
    expiry_date: str | None = Field(description="Date of expiry as YYYY-MM-DD, null if the document has none or it can't be read.")


def read_document(image: bytes, mime_type: str) -> DocReading:
    prompt = ("Look at this photo of a Pakistani document. Identify its type, whether it is readable, the holder's name "
              "and the expiry date. Do not judge whether it is genuine.")
    return generate(
        contents=[types.Part.from_bytes(data=image, mime_type=mime_type), prompt],
        config=_json_config(DocReading)).parsed


def judge(item: dict, reading: DocReading, today: date | None = None) -> str:
    """Decide the checklist status from what the photo shows.
    have | expired_ok (expired but that's fine, e.g. renewal) | expired | wrong_type | unclear"""
    today = today or date.today()
    if reading.doc_type == "not_a_document":  # a clear photo of the wrong thing is "wrong paper", not "retake"
        return "wrong_type"
    if not reading.readable:
        return "unclear"
    if reading.doc_type != item["doc_type"] and item["doc_type"] != "other":
        return "wrong_type"
    expired = False
    if reading.expiry_date:
        try:
            expired = date.fromisoformat(reading.expiry_date) < today
        except ValueError:
            pass  # unreadable date: don't block the user on it
    if expired:
        return "expired_ok" if item.get("expiry_ok") else "expired"
    return "have"


def match_item(items: list[dict], reading: DocReading) -> dict | None:
    """The checklist paper a chat photo most likely is: same type, preferring one not yet ticked."""
    same = [i for i in items if i["doc_type"] == reading.doc_type]
    return next((i for i in same if i["status"] not in ("have", "expired_ok")), same[0] if same else None)


# ---------- Voice out ----------

_google: AuthorizedSession | None = None


def google_session() -> AuthorizedSession:
    """HTTP session signed in with the server's Google credentials (Cloud Run service account): no API keys."""
    global _google
    if _google is None:
        creds, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
        _google = AuthorizedSession(creds)
    return _google


def speak(text: str, lang: str) -> bytes:
    """MP3 bytes from Cloud Text-to-Speech."""
    code, name = TTS_VOICES[lang]
    r = google_session().post("https://texttospeech.googleapis.com/v1/text:synthesize", timeout=20, json={
        "input": {"text": text}, "voice": {"languageCode": code, "name": name}, "audioConfig": {"audioEncoding": "MP3"}})
    r.raise_for_status()
    return base64.b64decode(r.json()["audioContent"])



# ---------- Nearest offices (Google Places API, real names, hours and distance) ----------

PLACE_FIELDS = ",".join(f"places.{f}" for f in [
    "displayName", "formattedAddress", "location", "currentOpeningHours.openNow",
    "regularOpeningHours.weekdayDescriptions", "googleMapsUri", "nationalPhoneNumber", "rating"])


def _km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Straight-line distance (haversine)."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lng2 - lng1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(a))


def nearby_offices(query: str, lat: float | None, lng: float | None, city: str, lang: str) -> list[dict]:
    """Up to 3 real offices from Google Places, nearest first when we know where the user is."""
    body: dict = {"textQuery": query if lat is not None else f"{query} in {city or 'Pakistan'}", "pageSize": 3, "languageCode": lang}
    if lat is not None and lng is not None:
        body["locationBias"] = {"circle": {"center": {"latitude": lat, "longitude": lng}, "radius": 20000.0}}
    r = google_session().post("https://places.googleapis.com/v1/places:searchText", json=body, timeout=10,
                              headers={"X-Goog-FieldMask": PLACE_FIELDS})
    r.raise_for_status()
    offices = []
    for p in r.json().get("places", []):
        loc = p.get("location")
        offices.append({
            "name": p.get("displayName", {}).get("text", ""), "address": p.get("formattedAddress", ""),
            "open_now": p.get("currentOpeningHours", {}).get("openNow"),
            "hours": p.get("regularOpeningHours", {}).get("weekdayDescriptions", []),
            "maps_url": p.get("googleMapsUri"), "phone": p.get("nationalPhoneNumber"), "rating": p.get("rating"),
            "km": round(_km(lat, lng, loc["latitude"], loc["longitude"]), 1) if lat is not None and lng is not None and loc else None,
        })
    return sorted(offices, key=lambda o: o["km"] if o["km"] is not None else 0)

