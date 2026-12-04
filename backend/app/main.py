"""Humsaya API + the built web app, one Cloud Run service."""
import base64
import binascii
import hmac
import logging
import os
import re
import secrets
import time
from collections import Counter, defaultdict, deque
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel, Field

from . import agent, kb, pii
from .store import make_store, now_iso

log = logging.getLogger("humsaya")
app = FastAPI(title="Humsaya")
store = make_store()
WEB_DIST = Path(os.getenv("WEB_DIST", Path(__file__).resolve().parents[2] / "frontend" / "dist"))
MAX_AUDIO = 3 * 1024 * 1024
MAX_IMAGE = 8 * 1024 * 1024
DIDNT_CATCH = {"ur": "معاف کیجیے، آواز صاف نہیں آئی۔ دوبارہ بتا دیں؟",
               "en": "Sorry, I didn't catch that. Could you say it again?"}


RATE_LIMIT = int(os.getenv("RATE_LIMIT", "40"))  # AI requests per IP per window
RATE_WINDOW = 600
ADMIN_LIMIT = 10  # admin password attempts per IP per window
_hits: dict[str, deque] = defaultdict(deque)
_admin_hits: dict[str, deque] = defaultdict(deque)


@app.middleware("http")
async def limit_ai_calls(request: Request, call_next):
    """Every AI call spends credits, so cap them per visitor.
    shortcut: in-memory per instance; move to Firestore/Redis if Cloud Run scales past a few instances."""
    path = request.url.path
    if path.startswith("/api/admin"):  # stops password guessing
        book, cap = _admin_hits, ADMIN_LIMIT
    elif path.startswith("/api/office") or (  # office is a GET but calls the paid Places API
            request.method == "POST" and path.startswith(("/api/ask", "/api/tts", "/api/case/", "/api/photo"))):
        book, cap = _hits, RATE_LIMIT
    else:
        return await call_next(request)
    forwarded = request.headers.get("x-forwarded-for", "")
    ip = forwarded.split(",")[-1].strip() or (request.client.host if request.client else "?")  # last hop = added by Google
    now = time.monotonic()
    if len(book) > 10_000:  # forget visitors whose window has passed, so memory doesn't grow forever
        for k in [k for k, v in book.items() if not v or now - v[-1] > RATE_WINDOW]:
            del book[k]
    hits = book[ip]
    while hits and now - hits[0] > RATE_WINDOW:
        hits.popleft()
    if len(hits) >= cap:
        return JSONResponse({"error": "rate_limited"}, status_code=429)
    hits.append(now)
    return await call_next(request)


CSP = ("default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
       "font-src https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' blob:; "
       "connect-src 'self'; frame-ancestors 'none'")


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.update({"X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin",
                             "X-Frame-Options": "DENY", "Content-Security-Policy": CSP})
    return response


@app.exception_handler(agent.AINotConfigured)
async def _no_ai(_, exc):
    return JSONResponse({"error": "ai_not_configured", "detail": str(exc)}, status_code=503)


@app.exception_handler(RequestValidationError)
async def _bad_request(_, exc):  # one error code the UI understands, not a list of pydantic messages
    return JSONResponse({"error": "bad_request"}, status_code=400)


@app.exception_handler(Exception)
async def _server_error(request: Request, exc: Exception):  # never leak a stack trace to the user
    log.exception("Unhandled error on %s", request.url.path)
    return JSONResponse({"error": "server_error"}, status_code=500)


def _ai_call(fn, *args):
    """Run an AI call; turn SDK failures into a clean 502 the UI can show as 'try again'."""
    try:
        return fn(*args)
    except agent.AINotConfigured:
        raise
    except Exception as exc:  # network, quota, safety block: the user just sees "try again"
        log.exception("AI call failed")
        raise HTTPException(502, {"error": "ai_error", "detail": type(exc).__name__}) from exc


# ---------- Ask ----------

class Message(BaseModel):
    role: Literal["user", "agent"]
    text: str = Field(max_length=2000)


class Location(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class AskIn(BaseModel):
    messages: list[Message] = Field(default_factory=list, max_length=40)
    lang: Literal["ur", "en"] = "ur"
    location: Location | None = None
    audio_base64: str | None = Field(None, max_length=4_200_000)  # 3 MB of audio as base64
    audio_mime: Literal["audio/wav", "audio/webm", "audio/ogg", "audio/mpeg", "audio/mp4"] = "audio/wav"


@app.post("/api/ask")
def ask(body: AskIn):
    messages = [m.model_dump() for m in body.messages]
    transcript = None
    if body.audio_base64:
        try:
            audio = base64.b64decode(body.audio_base64, validate=True)
        except binascii.Error:
            raise HTTPException(400, {"error": "bad_audio"})
        if len(audio) > MAX_AUDIO:
            raise HTTPException(413, {"error": "audio_too_long"})
        heard = _ai_call(agent.transcribe, audio, body.audio_mime)
        if not heard.clear or not heard.text.strip():
            return {"reply": DIDNT_CATCH[body.lang], "transcript": "", "trace": [], "case": None,
                    "fact_check": {"status": "none", "issues": []}, "web_sources": []}
        transcript = heard.text.strip()
        messages.append({"role": "user", "text": transcript})
    while messages and messages[0]["role"] == "agent":  # the model expects the user to speak first
        messages.pop(0)
    if not messages or messages[-1]["role"] != "user":
        raise HTTPException(400, {"error": "no_question"})

    turn = agent.Turn(body.lang, body.location.model_dump() if body.location else None)
    reply = _ai_call(turn.run, messages)
    checked_ids = [s["id"] for s in turn.case["services"]] if turn.case else turn.looked_up
    try:
        fact = agent.fact_check(reply, checked_ids)
    except Exception:  # a failed check must never show as "verified"
        log.exception("fact-check failed")
        fact = {"status": "confirm", "issues": ["Fact-check could not run"]}
    if turn.web_sources:  # web answers are never hand-checked, whatever the fact-checker said
        fact = {"status": "confirm", "issues": fact["issues"] + ["Answer from official websites, not hand-checked"]}
    if turn.case:
        turn.case["fact_check"] = fact
        turn.case["created_at"] = now_iso()
        store.put_case(turn.case)

    store.add_conversation({
        "id": secrets.token_hex(8), "at": now_iso(), "channel": "web", "lang": body.lang,
        "voice": bool(body.audio_base64), "question": pii.mask(messages[-1]["text"]), "reply": pii.mask(reply),
        "services": checked_ids, "tools": [t["tool"] for t in turn.trace], "fact_check": fact["status"],
        "issues": [pii.mask(i) for i in fact["issues"]], "case_token": turn.case["token"] if turn.case else None,
    })
    return {"reply": reply, "transcript": transcript, "trace": turn.trace, "case": turn.case, "fact_check": fact,
            "web_sources": turn.web_sources, "details": _details(checked_ids, turn.web_answers)}


def _details(service_ids: list[str], web_answers: list[str]) -> dict:
    """The long-form answer shown under a reply (never read aloud): everything we hand-checked about each task,
    with the full fee table, plus any full answer from official websites."""
    services = []
    for sid in service_ids[:3]:
        s = kb.get_service(sid)
        if s:
            services.append({**kb.service_brief(s), "fees": s["fees"]})
    return {"services": services, "web": web_answers}


# ---------- Case ("My case" page) ----------

def _case_or_404(token: str) -> dict:
    case = store.get_case(token)
    if not case:
        raise HTTPException(404, {"error": "case_not_found"})
    return case


def _item_or_404(case: dict, key: str) -> dict:
    item = next((i for i in case["items"] if i["key"] == key), None)
    if not item:
        raise HTTPException(404, {"error": "item_not_found"})
    return item


@app.get("/api/case/{token}")
def get_case(token: str):
    return _case_or_404(token)


class ItemStatusIn(BaseModel):
    status: Literal["missing", "unchecked"]


@app.post("/api/case/{token}/items/{key}")
def set_item_status(token: str, key: str, body: ItemStatusIn):
    case = _case_or_404(token)
    _item_or_404(case, key)["status"] = body.status
    store.put_case(case)
    return case


async def _read_photo(image: UploadFile) -> agent.DocReading:
    if not (image.content_type or "").startswith("image/"):
        raise HTTPException(415, {"error": "not_an_image"})
    data = await image.read(MAX_IMAGE + 1)
    if len(data) > MAX_IMAGE:
        raise HTTPException(413, {"error": "image_too_big"})
    return _ai_call(agent.read_document, data, image.content_type)  # the photo is never stored


@app.post("/api/case/{token}/items/{key}/check")
async def check_item(token: str, key: str, image: UploadFile = File(...)):
    case = _case_or_404(token)
    item = _item_or_404(case, key)
    reading = await _read_photo(image)
    item["status"] = agent.judge(item, reading)
    store.put_case(case)
    # The name is shown back once so the user can confirm it's the right card; it is not stored.
    return {"status": item["status"], "doc_type": reading.doc_type, "holder_name": reading.holder_name,
            "expiry_date": reading.expiry_date, "case": case}


@app.post("/api/photo")
async def check_photo(image: UploadFile = File(...), token: str = Form("")):
    """A photo sent in the chat: say what paper it is and, if a checklist exists, tick the matching paper."""
    case = _case_or_404(token) if token else None
    reading = await _read_photo(image)
    item = agent.match_item(case["items"], reading) if case else None
    # No matching paper: judge it on its own (type "other" never counts as the wrong paper).
    status = agent.judge(item or {"doc_type": "other", "expiry_ok": False}, reading)
    if item:
        item["status"] = status
        store.put_case(case)
    return {"status": status, "doc_type": reading.doc_type, "holder_name": reading.holder_name,
            "expiry_date": reading.expiry_date, "item_key": item["key"] if item else None, "case": case}


@app.get("/api/office")
def office(service_id: str, lat: float | None = None, lng: float | None = None, city: str = Query("", max_length=60), lang: Literal["ur", "en"] = "ur"):
    if not kb.get_service(service_id):
        raise HTTPException(404, {"error": "service_not_found"})
    link = kb.office_link(service_id, lat, lng, city)
    try:
        places = agent.nearby_offices(link["query"], lat, lng, city, lang)
    except Exception:  # Places down or not set up: the Maps search link still works
        log.exception("Places lookup failed")
        places = []
    return {**link, "places": places}


# ---------- Knowledge base, read-aloud ----------

@app.get("/api/services")
def list_services():
    return [kb.service_brief(s) for s in kb.services()]


@app.get("/api/sources")
def sources():
    return kb.source_directory()


class SpeakIn(BaseModel):
    text: str = Field(min_length=1, max_length=1200)
    lang: Literal["ur", "en"] = "ur"


_tts_cache: dict[tuple[str, str], bytes] = {}


@app.post("/api/tts")
def tts(body: SpeakIn):
    key = (body.lang, body.text)
    audio = _tts_cache.get(key)
    if audio is None:
        audio = _ai_call(agent.speak, body.text, body.lang)
        if len(_tts_cache) > 300:
            _tts_cache.clear()  # shortcut: crude cap instead of LRU; fine for demo traffic
        _tts_cache[key] = audio
    return Response(audio, media_type="audio/mpeg")


@app.get("/api/health")
def health():
    return {"ok": True, "ai_configured": agent.ai_configured(), "model": agent.MODEL}


# ---------- Admin ----------

@app.get("/api/admin/summary")
def admin_summary(x_admin_password: str = Header(default="")):
    expected = os.getenv("ADMIN_PASSWORD", "")
    if not expected or not hmac.compare_digest(x_admin_password.encode(), expected.encode()):
        raise HTTPException(401, {"error": "wrong_password"})
    rows = store.recent_conversations()
    today = now_iso()[:10]
    names = {s["id"]: s["name_en"] for s in kb.services()}
    top = Counter(sid for r in rows for sid in r["services"]).most_common(5)
    return {
        "today": sum(r["at"].startswith(today) for r in rows),
        "total": len(rows),
        "top_services": [{"id": sid, "name": names.get(sid, sid), "count": n} for sid, n in top],
        "flags": sum(r["fact_check"] == "confirm" for r in rows),
        "conversations": rows[:50],
    }


# ---------- Web app (built frontend) ----------

@app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
def web(path: str):
    if path.startswith("api/"):
        raise HTTPException(404, {"error": "not_found"})
    file = (WEB_DIST / path).resolve()
    if path and file.is_file() and WEB_DIST.resolve() in file.parents:
        return FileResponse(file)
    index = WEB_DIST / "index.html"
    if index.is_file():  # the web app draws its own 404 page; the status tells crawlers too
        known = path.strip("/") in ("", "admin", "sources") or re.fullmatch(r"case/[\w-]+", path.strip("/"))
        return FileResponse(index, status_code=200 if known else 404)
    return JSONResponse({"detail": "Frontend not built. Run `npm run build` in frontend/."}, status_code=404)
