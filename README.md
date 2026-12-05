# Humsaya (ہمسایہ)

**Ask in Urdu, by voice. Get the exact papers, fee and office for your Pakistani government task, and check your documents with a photo before you leave home.**

Humsaya ("neighbour") is the knowledgeable neighbour you ask before going to a NADRA or passport office. You speak (or type, or tap a task), an AI agent works out *your* case, builds a checklist with sample pictures, checks photos of the papers you have, and tells you how to get the ones you're missing and where.

Built for the **DevFest Pakistan 2026 Buildathon: "Agents of Change"**.

> Humsaya is an independent project, **not a government service**. Information comes from official government websites, with links. Always confirm at the office.

**Live demo:** <https://humsaya.onrender.com> (free hosting: the first visit after 15 idle minutes takes about a minute to wake up)

> The link in our Buildathon submission (`humsaya-680801698713.asia-south1.run.app`) ran on the event's Google Cloud credits and went offline when they ended on 5 Dec 2026. The app above is the same code.

| Ask by voice (Urdu) | Hamna answers and reads it aloud | Your checklist |
|---|---|---|
| ![Home screen in Urdu with the big Speak button](assets/screenshots/mobile-home-ur.png) | ![Passport question answered in Urdu, fact-checked, with Listen](assets/screenshots/mobile-conversation-ur.png) | ![Passport checklist: fee, papers with SAMPLE pictures](assets/screenshots/mobile-checklist-ur.png) |
| **Check a paper with a photo** | **3 nearest offices, open now** | |
| ![Expired CNIC photo checked: fine for renewal](assets/screenshots/mobile-photo-check-ur.png) | ![Nearest NADRA offices in Lahore with distance, hours, Directions and Call](assets/screenshots/mobile-offices-ur.png) | |

![Desktop, English: conversation with the agent's steps beside the live checklist](assets/screenshots/desktop-conversation-en.png)

<sub>Screenshots from the live site, 4 Dec 2026. The ID card in the photo check is a made-up test image marked SPECIMEN.</sub>

## The problem
Finding out how to do a government task in Pakistan (CNIC, B-form, passport, domicile…) means confusing English websites, wrong advice, wasted trips and paying middlemen. The failing moment: **you reach the office without the right paper or fee and are sent home.** Existing AI tools are search boxes: they answer, but they don't work out your case or check what you're carrying.

## Features
- **Talk to Hamna** (حمنہ), Humsaya's assistant, by voice in Urdu (or Roman Urdu / English), or type, or tap a task tile. Your words appear live as you speak; tap to interrupt her. She always answers in the language you picked. Urdu right-to-left by default, English toggle.
- **Agent with tools**, not a chatbot: it looks the task up, works out the fee for your speed (normal / urgent / executive), finds the right office, and builds your checklist. Each tool call is shown live as a card.
- **Personal checklist with SAMPLE pictures** for every paper (simple drawings stamped *SAMPLE · نمونہ*, never realistic IDs).
- **Check a paper with a photo**, from the checklist or straight in the chat: the agent reads the type, expiry date and name, then ticks ✓ / ✗ (e.g. "expired, and that's fine for renewal"). The photo is **never stored**, and it never judges whether a paper is genuine.
- **Missing a paper?** "I don't have this" shows how to get it first (e.g. birth certificate from the Union Council before a B-form) and the nearest office on Google Maps from your location or city.
- **Nearest offices, for real**: share your location or pick a city and get the 3 nearest offices from the Google Places API, with open now / closed, today's hours, distance, Directions and Call. Uses the server's Google Cloud sign-in, so no Maps API key is needed.
- **Fact-checker agent**: a second pass checks every reply against the knowledge base, and a deterministic check flags any fee figure that isn't in it. Answers show *Fact-checked* or *Please confirm at the office*.
- **Any other government question**: answered only from **official government websites** (Google Search grounding, filtered to the official directory and `.gov.pk`-type domains), with links, always marked "confirm at the office".
- **Read aloud** in a natural female Urdu or English voice (Google Cloud Text-to-Speech, Chirp 3 HD; set `TTS_VOICE` to change it; browser voice as a fallback) for people who can't read the screen.
- **My case page**: a shareable link to show at the counter, send on WhatsApp, or copy.
- **Official websites directory**: 194 federal, provincial and regulatory sites by category.
- **Admin dashboard** (`/admin`): conversations (CNIC and phone numbers masked), top tasks, fact-checker flags.
- **Friendly errors**: a custom 404 page, a crash screen with Reload, an offline banner, and plain-language messages for every server error code.
- **Accessible**: WCAG 2.1 AA colours, 44–56 px touch targets, visible focus, `aria-live` status, works without the mic, respects reduced motion.

## How the agents work
```mermaid
flowchart LR
  U[Voice / text / task tile] --> T[Transcribe<br/>Gemini]
  T --> A[Conversation agent<br/>Gemini + tools]
  A --> K1[lookup_service]
  A --> K2[calc_fee]
  A --> K3[find_nearest_office]
  A --> K4[make_checklist]
  A --> K5[search_official_sites<br/>Google Search, official domains only]
  K1 & K2 & K4 --> KB[(Hand-checked<br/>knowledge base)]
  A --> F[Fact-checker agent<br/>reply vs knowledge base]
  F --> C[(Case: Firestore)]
  C --> P[My case page<br/>checklist + photo check]
  P --> D[Document reader<br/>Gemini vision, photo not stored]
```
The conversation agent is fast and short-spoken; the fact-checker is slow and careful. Facts (documents, fees, days) can only come from tools, never from the model's memory.

## Knowledge base
- `backend/data/services.json`: 8 tasks with documents, fees, steps and source links. **Verified on 4 Dec 2026** against NADRA's fee structure and service pages (CNIC new / renewal, B-form) and DGI&P's passport page (adult and child passport). Birth certificate, domicile and BISP are marked **unverified**, so the agent tells people to confirm at the office.
- `backend/data/sources.json`: the 194 official websites, rebuilt with `python scripts/fetch_sources.py`.

## Tech stack
| Layer | Tech |
|---|---|
| AI | Gemini (`gemini-3.8-flash` for the agents, speech-to-text and vision; Cloud Text-to-Speech for read-aloud) via the `google-genai` SDK, on the Gemini API or **Vertex AI** |
| Backend | Python 3.13, FastAPI, Pydantic |
| Database | Firestore (cases, masked conversation logs); in-memory when run locally |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, Lucide icons, Atkinson Hyperlegible + Noto Nastaliq Urdu |
| Hosting | One Docker container (web app + API): Render free tier now; Google Cloud Run during the Buildathon |

## Run it locally
Needs Python 3.13+, Node 22+ and a Gemini API key (<https://aistudio.google.com/apikey>) or a Google Cloud project with Vertex AI.

```powershell
# 1. Backend
cd backend
python -m venv .venv
.venv\Scripts\pip install -r requirements-dev.txt
copy .env.example .env        # then put your GEMINI_API_KEY and ADMIN_PASSWORD in .env
.venv\Scripts\uvicorn app.main:app --reload --env-file .env

# 2. Frontend (second terminal)
cd frontend
npm install
npm run dev                   # http://localhost:5173 (proxies /api to :8000)
```
Or build the frontend once (`npm run build`) and open <http://localhost:8000>: the backend serves it.

Tests: `cd backend; .venv\Scripts\python -m pytest` (52 tests, no API key needed). Frontend type-check + build: `cd frontend; npm run build`.

Agent test set: 30 real questions (Urdu, Roman Urdu, English) in `backend/eval/questions.json`. Score the live agent with `cd backend; .venv\Scripts\python -m eval.run_eval` (needs the API key).

## Deploy to Render (free)
New → Web Service → Public Git Repository `https://github.com/Zidarc/Humsaya` → Language **Docker** → Instance type **Free**. Add the environment variables `GEMINI_API_KEY` and `ADMIN_PASSWORD`. Without Vertex AI, read-aloud uses the browser's voice, "nearest offices" is a Google Maps link, and cases are kept in memory (they reset when the app restarts).

## Deploy to Cloud Run (full features)
```powershell
gcloud run deploy humsaya --source . --region asia-south1 --allow-unauthenticated --max-instances 3 `
  --set-env-vars GOOGLE_GENAI_USE_VERTEXAI=true,GOOGLE_CLOUD_PROJECT=<project-id>,GOOGLE_CLOUD_LOCATION=global,USE_FIRESTORE=1 `
  --set-secrets ADMIN_PASSWORD=humsaya-admin:latest
```
Enable the Vertex AI, Cloud Run, Cloud Build, Firestore, Cloud Text-to-Speech and Places API (New) APIs first, and create a Firestore database in Native mode.

## Privacy
- Free, and never asks for a CNIC number, phone number, PIN, OTP or payment.
- Stored conversation logs have CNIC numbers, phone numbers and other long numbers masked.
- Document photos are read and dropped; only the ✓ / ✗ result is kept. The holder's name is shown back once and never stored.

## Credits
- Inspired by [AskPakistan](https://pakistangov.online) by Raheel Siddiqui. Our list of official websites comes from its public directory. Humsaya is a separate project and is not affiliated with it.
- Facts from NADRA, DGI&P (passports), BISP and other official government websites, linked on every answer.
- **Team:** Ali Hussain, Mufeez, Abdul Rehman Afroz, Haseeb.

## License
MIT, see [LICENSE](LICENSE).
