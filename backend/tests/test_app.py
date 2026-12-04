import base64
from datetime import date
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import agent, kb, main, pii


# ---------- knowledge base ----------

def test_kb_references_are_consistent():
    ids = {s["id"] for s in kb.services()}
    for s in kb.services():
        for d in s["documents"]:
            assert d["id"] in kb.documents(), (s["id"], d["id"])
        assert s["sources"], s["id"]
        assert s["verified"] == bool(s["last_verified"]), s["id"]
    for doc in kb.documents().values():
        assert doc.get("get_service") in (None, *ids)


@pytest.mark.parametrize("query,expected", [
    ("mera shanakhti card expire ho gaya", "cnic_renewal"),
    ("شناختی کارڈ کی تجدید", "cnic_renewal"),
    ("beti ka b form banwana hai", "b_form"),
    ("passport renewal", "passport_new"),
    ("bachay ka passport", "passport_child"),
    ("BISP 8171", "bisp_eligibility"),
    ("domicile", "domicile"),
])
def test_search_finds_service(query, expected):
    assert kb.search(query)[0]["id"] == expected


def test_search_unknown_returns_nothing():
    assert kb.search("xyzzy") == []


def test_fees_match_official_tables():
    assert kb.fees_for("cnic_renewal", "normal", "CNIC")[0]["amount"] == 400
    assert kb.fees_for("cnic_new", "normal", "CNIC")[0]["amount"] == 0
    assert kb.fees_for("b_form", "executive")[0]["amount"] == 500
    assert kb.fees_for("passport_new", "urgent", "36 pages, 10 years")[0]["amount"] == 22500


def test_office_link_uses_location_or_city():
    near = kb.office_link("cnic_renewal", 31.5204, 74.3587)
    assert "@31.52040,74.35870" in near["maps_url"] and near["kind"] == "nadra"
    city = kb.office_link("birth_certificate", city="Lahore")
    assert "Union+Council+office+Lahore" in city["maps_url"]


# ---------- privacy ----------

def test_mask_hides_cnic_and_phone():
    text = "Mera CNIC 35202-1234567-1 hai aur number 0300-1234567, +92 321 7654321, 3520212345671"
    out = pii.mask(text)
    assert "1234567" not in out and "7654321" not in out and "3520212345671" not in out
    assert out.count("[CNIC]") == 2 and out.count("[PHONE]") == 2
    assert pii.mask("call 0300 123 4567 or 35202 1234567 1") == "call [PHONE] or [CNIC]"


def test_mask_keeps_fees_and_dates():
    assert pii.mask("Fee Rs 1,150, 12 days, 2026-12-04") == "Fee Rs 1,150, 12 days, 2026-12-04"


# ---------- fact-checker (deterministic part) ----------

def test_fee_figures_reads_urdu_and_english():
    assert agent.fee_figures("فیس Rs 1,150 ہے اور ۴۰۰ روپے، 15 دن") == {1150, 400}
    assert agent.fee_figures("pay 400/- at the counter") == {400}


class FakeModels:
    def __init__(self, parsed):
        self.parsed = parsed

    def generate_content(self, **_):
        return SimpleNamespace(parsed=self.parsed, text="")


@pytest.fixture
def fake_client(monkeypatch):
    def install(parsed):
        monkeypatch.setattr(agent, "client", lambda: SimpleNamespace(models=FakeModels(parsed)))
    return install


def test_fact_check_flags_invented_fee(fake_client):
    fake_client(agent.FactCheck(supported=True, issues=[]))
    assert agent.fact_check("Fee is Rs 400", ["cnic_renewal"])["status"] == "verified"
    bad = agent.fact_check("Fee is Rs 999", ["cnic_renewal"])
    assert bad["status"] == "confirm" and "999" in bad["issues"][0]


def test_fact_check_unverified_service_needs_confirmation(fake_client):
    fake_client(agent.FactCheck(supported=True, issues=[]))
    assert agent.fact_check("Go to your Union Council.", ["birth_certificate"])["status"] == "confirm"


# ---------- document judge ----------

def _reading(**kw):
    base = dict(doc_type="cnic", readable=True, holder_name="Abdul Ghafoor", expiry_date="2030-01-01")
    return agent.DocReading(**(base | kw))


@pytest.mark.parametrize("item,reading,expected", [
    ({"doc_type": "cnic"}, _reading(), "have"),
    ({"doc_type": "cnic"}, _reading(readable=False), "unclear"),
    ({"doc_type": "cnic"}, _reading(doc_type="crc"), "wrong_type"),
    ({"doc_type": "cnic"}, _reading(doc_type="not_a_document", readable=False), "wrong_type"),
    ({"doc_type": "cnic"}, _reading(expiry_date="2020-01-01"), "expired"),
    ({"doc_type": "cnic", "expiry_ok": True}, _reading(expiry_date="2020-01-01"), "expired_ok"),
    ({"doc_type": "cnic"}, _reading(expiry_date="garbled"), "have"),
    ({"doc_type": "other"}, _reading(doc_type="certificate"), "have"),
])
def test_judge(item, reading, expected):
    assert agent.judge(item, reading, today=date(2026, 12, 4)) == expected


# ---------- API ----------

@pytest.fixture
def api(monkeypatch):
    monkeypatch.setattr(main, "store", main.make_store())
    main._hits.clear()
    main._admin_hits.clear()
    monkeypatch.setattr(agent, "fact_check", lambda reply, ids: {"status": "verified", "issues": []})
    return TestClient(main.app)


def fake_run(self, messages):
    """Behaves like the model: looks up the task, prices it, makes the checklist."""
    hit = self.lookup_service(messages[-1]["text"])["results"][0]
    self.calc_fee(hit["id"], "normal")
    self.make_checklist([hit["id"]], "normal")
    return "آپ کی فہرست تیار ہے۔"


def test_ask_builds_case_and_logs_masked(api, monkeypatch):
    monkeypatch.setattr(agent.Turn, "run", fake_run)
    r = api.post("/api/ask", json={"lang": "ur", "messages": [
        {"role": "agent", "text": "السلام علیکم"},
        {"role": "user", "text": "CNIC renewal, mera number 35202-1234567-1"}]})
    assert r.status_code == 200, r.text
    body = r.json()
    assert [t["tool"] for t in body["trace"]] == ["lookup_service", "calc_fee", "make_checklist"]
    token = body["case"]["token"]
    case = api.get(f"/api/case/{token}").json()
    assert case["items"][0]["key"] == "cnic_renewal.old_cnic"
    assert case["fees"][0]["rows"][0]["amount"] == 400
    details = body["details"]["services"][0]  # long form: full fee table, not just the chosen speed
    assert details["id"] == "cnic_renewal" and {f["speed"] for f in details["fees"]} == {"normal", "urgent", "executive"}
    logged = main.store.recent_conversations()[0]
    assert "1234567" not in logged["question"] and logged["case_token"] == token


def test_mark_missing_then_unknown_case(api, monkeypatch):
    monkeypatch.setattr(agent.Turn, "run", fake_run)
    token = api.post("/api/ask", json={"messages": [{"role": "user", "text": "b form"}]}).json()["case"]["token"]
    r = api.post(f"/api/case/{token}/items/b_form.birth_certificate", json={"status": "missing"})
    assert next(i for i in r.json()["items"] if i["doc_id"] == "birth_certificate")["status"] == "missing"
    assert api.get("/api/case/nope").status_code == 404
    assert api.post(f"/api/case/{token}/items/nope", json={"status": "missing"}).status_code == 404


def test_check_document_updates_status_without_storing_photo(api, monkeypatch):
    monkeypatch.setattr(agent.Turn, "run", fake_run)
    monkeypatch.setattr(agent, "read_document", lambda data, mime: _reading(expiry_date="2020-01-01"))
    token = api.post("/api/ask", json={"messages": [{"role": "user", "text": "cnic renewal"}]}).json()["case"]["token"]
    r = api.post(f"/api/case/{token}/items/cnic_renewal.old_cnic/check",
                 files={"image": ("card.jpg", b"\xff\xd8fake", "image/jpeg")})
    assert r.status_code == 200 and r.json()["status"] == "expired_ok"
    assert "Abdul" not in str(main.store.get_case(token))  # name shown once, never stored
    bad = api.post(f"/api/case/{token}/items/cnic_renewal.old_cnic/check",
                   files={"image": ("x.txt", b"hi", "text/plain")})
    assert bad.status_code == 415


def test_unclear_voice_gets_retry_message(api, monkeypatch):
    monkeypatch.setattr(agent, "transcribe", lambda a, m: agent.Transcript(text="", clear=False))
    r = api.post("/api/ask", json={"lang": "en", "audio_base64": base64.b64encode(b"RIFF").decode()})
    assert r.json()["reply"].startswith("Sorry")


def test_ai_not_configured_is_503(api, monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_GENAI_USE_VERTEXAI", raising=False)
    r = api.post("/api/ask", json={"messages": [{"role": "user", "text": "hi"}]})
    assert r.status_code == 503 and r.json()["error"] == "ai_not_configured"


def test_admin_needs_password(api, monkeypatch):
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret")
    assert api.get("/api/admin/summary").status_code == 401
    assert api.get("/api/admin/summary", headers={"X-Admin-Password": "s3cret"}).json()["total"] == 0
    assert api.get("/api/admin/summary", headers={"X-Admin-Password": "é".encode()}).status_code == 401  # non-ASCII, not a 500


def test_admin_password_attempts_are_capped(api, monkeypatch):
    monkeypatch.setenv("ADMIN_PASSWORD", "s3cret")
    codes = [api.get("/api/admin/summary", headers={"X-Admin-Password": "guess"}).status_code for _ in range(main.ADMIN_LIMIT + 1)]
    assert codes[-2:] == [401, 429]


def test_head_and_security_headers(api):
    r = api.head("/")
    assert r.status_code != 405
    assert r.headers["X-Content-Type-Options"] == "nosniff" and "frame-ancestors 'none'" in r.headers["Content-Security-Policy"]


def test_rate_limit_forgets_old_visitors(api, monkeypatch):
    main._hits.update({f"9.9.{i // 256}.{i % 256}": main.deque([-1e9]) for i in range(10_001)})
    api.post("/api/tts", json={"text": "x"})
    assert len(main._hits) < 10


def test_sources_and_services(api):
    assert len(api.get("/api/sources").json()["sites"]) == 194
    assert {s["id"] for s in api.get("/api/services").json()} >= {"cnic_renewal", "b_form"}


# ---------- official-sites search (AskPakistan baseline) ----------

def test_is_official_domain():
    assert kb.is_official_domain("www.fbr.gov.pk")
    assert kb.is_official_domain("punjabpolice.gov.pk")
    assert kb.is_official_domain("iesco.com.pk")  # in the directory despite .com.pk
    assert not kb.is_official_domain("propakistani.pk")
    assert not kb.is_official_domain("")


def _grounded(text, domains, supports=None):
    """supports: list of (chunk indices, sentence) pairs, as Google returns per answer sentence."""
    chunks = [SimpleNamespace(web=SimpleNamespace(domain=d, title=d, uri=f"https://redirect/{d}")) for d in domains]
    meta = SimpleNamespace(grounding_chunks=chunks, grounding_supports=[
        SimpleNamespace(grounding_chunk_indices=idx, segment=SimpleNamespace(text=seg)) for idx, seg in supports or []])
    return SimpleNamespace(text=text, candidates=[SimpleNamespace(grounding_metadata=meta)])


def _fake_search(monkeypatch, resp):
    monkeypatch.setattr(agent, "client", lambda: SimpleNamespace(models=SimpleNamespace(generate_content=lambda **_: resp)))


def test_search_keeps_official_sources(monkeypatch):
    _fake_search(monkeypatch, _grounded("File your return on IRIS.", ["fbr.gov.pk", "fbr.gov.pk"]))
    out = agent.search_official("how to become a filer")
    assert out["found"] and [s["title"] for s in out["sources"]] == ["fbr.gov.pk"]


def test_search_keeps_only_sentences_backed_by_official_pages(monkeypatch):
    _fake_search(monkeypatch, _grounded("File on IRIS. Agents charge Rs 500. Mixed.", ["fbr.gov.pk", "propakistani.pk"],
                                        supports=[([0], "File on IRIS."), ([1], "Agents charge Rs 500."), ([0, 1], "Mixed.")]))
    out = agent.search_official("x")
    assert out["answer"] == "File on IRIS." and [s["title"] for s in out["sources"]] == ["fbr.gov.pk"]


def test_search_rejects_answer_backed_only_by_unofficial_pages(monkeypatch):
    _fake_search(monkeypatch, _grounded("Agents charge Rs 500.", ["fbr.gov.pk", "propakistani.pk"],
                                        supports=[([1], "Agents charge Rs 500.")]))
    assert agent.search_official("x") == {"found": False}


def test_search_ignores_unused_unofficial_chunk(monkeypatch):
    _fake_search(monkeypatch, _grounded("File on IRIS.", ["fbr.gov.pk", "propakistani.pk"], supports=[([0], "File on IRIS.")]))
    assert agent.search_official("x")["found"]


def test_search_ignores_title_spoofing(monkeypatch):
    chunk = SimpleNamespace(web=SimpleNamespace(domain="evil.com", title="fbr.gov.pk", uri="https://evil.com"))
    meta = SimpleNamespace(grounding_chunks=[chunk], grounding_supports=[])
    _fake_search(monkeypatch, SimpleNamespace(text="x", candidates=[SimpleNamespace(grounding_metadata=meta)]))
    assert agent.search_official("x") == {"found": False}


def test_search_without_official_sources_is_not_found(monkeypatch):
    resp = _grounded("Some blog says...", ["someblog.com"])
    monkeypatch.setattr(agent, "client", lambda: SimpleNamespace(models=SimpleNamespace(generate_content=lambda **_: resp)))
    assert agent.search_official("x") == {"found": False}


def test_web_answer_is_marked_confirm(api, monkeypatch):
    def run(self, messages):
        self.web_sources.append({"title": "fbr.gov.pk", "url": "https://fbr.gov.pk"})
        return "Official websites say: file on IRIS."
    monkeypatch.setattr(agent.Turn, "run", run)
    monkeypatch.setattr(agent, "fact_check", lambda reply, ids: {"status": "verified", "issues": []})
    body = api.post("/api/ask", json={"messages": [{"role": "user", "text": "filer kaise banun"}]}).json()
    assert body["fact_check"]["status"] == "confirm" and body["web_sources"][0]["title"] == "fbr.gov.pk"


def test_eval_questions_rank_expected_service_first():
    import json
    from pathlib import Path
    cases = json.loads((Path(__file__).parents[1] / "eval" / "questions.json").read_text(encoding="utf-8"))
    misses = [c["q"] for c in cases if c.get("service") and kb.search(c["q"])[0]["id"] != c["service"]]
    assert not misses, misses


def test_rate_limit_per_visitor(api, monkeypatch):
    monkeypatch.setattr(main, "RATE_LIMIT", 2)
    monkeypatch.setattr(agent, "transcribe", lambda a, m: agent.Transcript(text="", clear=False))
    body = {"audio_base64": base64.b64encode(b"RIFF").decode()}
    codes = [api.post("/api/ask", json=body, headers={"X-Forwarded-For": "1.1.1.1"}).status_code for _ in range(3)]
    assert codes == [200, 200, 429]
    assert api.post("/api/ask", json=body, headers={"X-Forwarded-For": "2.2.2.2"}).status_code == 200
    assert api.get("/api/services").status_code == 200  # reads are not limited
    monkeypatch.setattr(agent, "nearby_offices", lambda *a: [])
    office = [api.get("/api/office", params={"service_id": "cnic_renewal", "city": "Lahore"},
                      headers={"X-Forwarded-For": "3.3.3.3"}).status_code for _ in range(3)]
    assert office == [200, 200, 429]  # office calls the paid Places API, so it counts too
    assert api.get("/api/office", params={"service_id": "cnic_renewal", "city": "x" * 61}).status_code == 400


def test_busy_model_falls_back_and_resets_turn(monkeypatch):
    calls, turn = [], agent.Turn("en", None)

    def gen(model, **_):
        calls.append(model)
        turn.trace.append({"tool": "half-done"})
        if len(calls) == 1:
            raise agent.errors.ServerError(503, {"error": {"message": "busy"}})
        if len(calls) == 2:
            raise agent.errors.ClientError(429, {"error": {"message": "quota"}})
        return "ok"
    monkeypatch.setattr(agent, "client", lambda: SimpleNamespace(models=SimpleNamespace(generate_content=gen)))
    assert agent.generate(reset=turn._reset, contents="x") == "ok"
    assert calls == [agent.MODEL, *agent.FALLBACK_MODELS[:2]] and len(turn.trace) == 1


def test_other_ai_errors_do_not_fall_back(monkeypatch):
    def gen(model, **_):
        raise agent.errors.ClientError(400, {"error": {"message": "bad request"}})
    monkeypatch.setattr(agent, "client", lambda: SimpleNamespace(models=SimpleNamespace(generate_content=gen)))
    with pytest.raises(agent.errors.ClientError):
        agent.generate(contents="x")


def test_failed_web_search_shows_on_card(monkeypatch):
    def boom(q):
        raise agent.errors.ServerError(503, {"error": {"message": "busy"}})
    monkeypatch.setattr(agent, "search_official", boom)
    turn = agent.Turn("en", None)
    assert turn.search_official_sites("filer?")["found"] is False
    assert turn.trace[-1]["tool"] == "search_official_sites" and turn.trace[-1]["ok"] is False


def test_tool_labels_use_each_languages_service_name():
    turn = agent.Turn("ur", None)
    turn.lookup_service("CNIC renewal")
    s = kb.search("CNIC renewal")[0]
    assert s["name_en"] in turn.trace[0]["label_en"] and s["name_ur"] in turn.trace[0]["label_ur"]


def test_tts_uses_the_requested_language(api, monkeypatch):
    calls = []
    monkeypatch.setattr(agent, "speak", lambda text, lang: calls.append((text, lang)) or b"mp3")
    r = api.post("/api/tts", json={"text": "سلام", "lang": "ur"})
    assert r.status_code == 200 and r.headers["content-type"] == "audio/mpeg" and calls == [("سلام", "ur")]


def test_chat_photo_ticks_the_matching_paper_or_judges_alone(api, monkeypatch):
    monkeypatch.setattr(agent.Turn, "run", fake_run)
    monkeypatch.setattr(agent, "read_document", lambda data, mime: _reading(expiry_date="2020-01-01"))
    photo = {"image": ("card.jpg", b"\xff\xd8fake", "image/jpeg")}
    alone = api.post("/api/photo", files=photo).json()
    assert alone["status"] == "expired" and alone["item_key"] is None and alone["case"] is None
    token = api.post("/api/ask", json={"messages": [{"role": "user", "text": "cnic renewal"}]}).json()["case"]["token"]
    r = api.post("/api/photo", files=photo, data={"token": token}).json()
    assert r["status"] == "expired_ok" and r["item_key"] == "cnic_renewal.old_cnic"
    assert next(i for i in main.store.get_case(token)["items"] if i["key"] == r["item_key"])["status"] == "expired_ok"


def test_office_lists_nearest_places_and_survives_places_failure(api, monkeypatch):
    class Resp:
        def raise_for_status(self): pass
        def json(self): return {"places": [
            {"displayName": {"text": "Far NRC"}, "location": {"latitude": 31.60, "longitude": 74.36}, "currentOpeningHours": {"openNow": True}},
            {"displayName": {"text": "Near NRC"}, "location": {"latitude": 31.53, "longitude": 74.36}, "regularOpeningHours": {"weekdayDescriptions": ["Monday: 8 AM – 4 PM"]}}]}
    monkeypatch.setattr(agent, "google_session", lambda: SimpleNamespace(post=lambda *a, **k: Resp()))
    r = api.get("/api/office", params={"service_id": "cnic_renewal", "lat": 31.52, "lng": 74.36}).json()
    assert [p["name"] for p in r["places"]] == ["Near NRC", "Far NRC"] and r["places"][0]["km"] < 2 and r["maps_url"]
    monkeypatch.setattr(agent, "google_session", lambda: (_ for _ in ()).throw(RuntimeError("no creds")))
    r = api.get("/api/office", params={"service_id": "cnic_renewal", "city": "Lahore"}).json()
    assert r["places"] == [] and "Lahore" in r["maps_url"]


def test_unknown_pages_and_apis_get_404_and_bad_input_gets_400(api):
    assert api.get("/api/nope").json()["detail"]["error"] == "not_found"
    assert api.get("/no-such-page").status_code == 404 and api.get("/sources").status_code != 404
    assert api.post("/api/ask", json={"lang": "xx"}).json() == {"error": "bad_request"}
