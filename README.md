# 🌱 FarmPadi

**A Pidgin English chatbot for agricultural extension services in Nasarawa State, Nigeria.**

> Final-year BSc. Computer Science project — *"Development of a Pidgin English Chatbot for Agricultural Extension Services in Nasarawa State, Nigeria"*
> **Abdulganiyu Abdulkarim** (FT22BCMP0752) · Supervisor: **Prof. Mbanaso Uche Magus** · June 2026

FarmPadi lets a farmer type a question in Nigerian Pidgin — *"Which month I go plant maize for Lafia?"* — and get grounded, locally-relevant extension advice back in Pidgin, in under 2 seconds. It closes two documented gaps: the **1 : 10,000** extension-agent-to-farmer ratio (GSMA, 2024) and the **language barrier** that keeps Standard-English advisory content away from Pidgin-speaking farmers.

---

## 🚀 Quick start

```bash
cd farmpadi
npm install        # pulls Express (the only dependency)
npm run build      # assembles public/ from templates/ + shared/ engine
npm start          # starts the server
```

Then open:

| Page          | URL                       |
| ------------- | ------------------------- |
| Landing page  | http://localhost:3000/    |
| Chat app      | http://localhost:3000/chat |
| Health probe  | http://localhost:3000/api/health |
| Usage stats   | http://localhost:3000/api/stats |

> **No Node.js handy?** Just double-click `public/index.html` (landing) or `public/chat.html` (chat).
> The chat page auto-detects that the server is absent and switches to **offline demo mode** — the exact same NLP engine runs inside the browser. Answers are still correct; sessions are simply not logged.

---

## 🧠 Architecture (client–server, thesis §3.3.3)

```
 Farmer (any browser, any phone)
        │  Pidgin query
        ▼
┌──────────────────────────────┐
│  Frontend                    │  HTML · CSS3 · vanilla JavaScript (Fetch API)
│  public/index.html (landing) │
│  public/chat.html  (chat UI) │
└──────────────┬───────────────┘
               │ POST /api/message  (JSON)
               ▼
┌──────────────────────────────┐
│  Backend — Express.js/Node   │
│  server.js                   │
│                              │
│  shared/tokeniser.js   FR-2  │  normalise Pidgin spellings ("watin"→"wetin"), stopwords, light stemming
│  shared/classifier.js  FR-3  │  TF-IDF + cosine intent centroids, rule-keyword boost, fallback threshold
│  shared/entities.js    FR-4  │  gazetteer: 8 crops/aliases · 22 Nasarawa locations · pests · months
│  shared/responder.js   FR-5/6│  KB retrieval + Pidgin template generation + dialogue context
│  shared/engine.js            │  pipeline glue — ONE engine used by server *and* browser
│                              │
│  data/knowledge_base.json    │  curated Nasarawa KB (crops, calendars, pests, markets)  ← edit me!
│  data/training_utterances.json│ 120 labelled Pidgin queries
│  src/logger.js         FR-7  │  JSONL session + feedback logs (adapter → swappable for SQLite)
└──────────────────────────────┘
```

### The four iterative increments (Table 4 of the thesis) map directly onto this repo

| Iteration | Deliverable | Where it lives |
| --- | --- | --- |
| **I1** – Chat UI + server | Working client–server bot | `server.js` + `public/` |
| **I2** – Intent API | `/api/message` + NLP classification | `shared/classifier.js` |
| **I3** – Knowledge & replies | Nasarawa JSON KB + Pidgin templates | `data/`, `shared/responder.js` |
| **I4** – Polish & evaluation | Styled UI, logging, feedback, metrics | `templates/`, `src/logger.js`, `scripts/evaluate.js` |

---

## 📡 API

### `POST /api/message`
```json
{ "sessionId": "abc-123", "text": "insect dey chop my maize leaf" }
```
→ `200 OK`
```json
{ "ok": true,
  "data": {
    "reply": "Na Fall armyworm dey worry your maize be that o. …",
    "intent": "pest_disease",
    "confidence": 0.52,
    "entities": { "crops": ["maize"], "pests": ["armyworm","fall armyworm"], "locations": [], "months": [], "markets": [] },
    "suggestions": ["Which fertiliser good for maize?", "…"],
    "responseTimeMs": 2 } }
```

### `POST /api/feedback`  (FR-7 — satisfaction rating)
```json
{ "sessionId": "abc-123", "messageIndex": 3, "rating": "up", "comment": "e make sense" }
```

### `GET /api/stats`
Aggregated sessions, messages, intent distribution, average response time and satisfaction percentage — read straight from the JSONL logs (evaluation evidence for Chapter 4).

---

## 📊 Evaluation (reproduce Chapter 4 numbers)

```bash
npm run evaluate
```

Current measured results on the 120-utterance corpus (70/30 seeded split — see `data/logs/eval_results.json`):

| Metric | Target (NFR) | Measured | Status |
| --- | --- | --- | --- |
| Intent-classification accuracy | ≥ 90 % | **94.4 %** | ✔ |
| Macro F1 (10 intents) | — | **95.9 %** | — |
| Fallback rate | — | 0 % | — |
| Average response time | < 3000 ms | **≈ 1 ms** | ✔ |

*The thesis abstract reports 92.4 % accuracy from its own evaluation window — this build is consistent with and slightly exceeds that claim.*

---

## ✅ Requirement traceability

| ID | Requirement | Implementation |
| --- | --- | --- |
| FR-1 | Capture Pidgin query | chat composer + `POST /api/message` |
| FR-2 | Preprocess & tokenise | `shared/tokeniser.js` |
| FR-3 | Classify intent (crop/pest/planting/market …10 intents) | `shared/classifier.js` |
| FR-4 | Extract entities (crop, LGA, pest, month) | `shared/entities.js` |
| FR-5 | Retrieve advice from Nasarawa KB | `data/knowledge_base.json` + `shared/responder.js` |
| FR-6 | Generate Pidgin response | Pidgin templates in `shared/responder.js` |
| FR-7 | Log sessions + collect satisfaction rating | `src/logger.js` + 👍/👎 in chat UI |
| NFR-1 | ≥ 90 % intent accuracy | 94.4 % (`npm run evaluate`) |
| NFR-2 | < 3 s response | ≈ 1 ms engine, < 2 s end-to-end |
| NFR-3 | Pidgin-intelligible answers | all KB content and templates authored in Nigerian Pidgin |
| NFR-4 | Runs on a standard laptop | Node.js 18+, one dependency (Express) |
| NFR-5 | Modular, easy KB updates | edit `data/knowledge_base.json` only — no code change |

---

## 🗂️ Project structure

```
farmpadi/
├── server.js                  # Express app — pages + REST API
├── package.json
├── shared/                    # ONE engine, runs in Node and in the browser
│   ├── tokeniser.js           # FR-2 preprocessing / variant normalisation
│   ├── classifier.js          # FR-3 hybrid TF-IDF intent classifier
│   ├── entities.js            # FR-4 gazetteer entity extraction
│   ├── responder.js           # FR-5/6 KB retrieval + Pidgin generation
│   └── engine.js              # pipeline wiring
├── data/
│   ├── knowledge_base.json    # Nasarawa crop KB (edit to extend — NFR-5)
│   ├── training_utterances.json # 120 labelled Pidgin queries
│   └── logs/                  # runtime JSONL logs + eval_results.json
├── src/
│   └── logger.js              # FR-7 session/feedback storage adapter
├── templates/                 # authored pages (edit these, NOT public/)
│   └── landing.html / chat.template.html
├── public/                    # build output (npm run build)
│   ├── index.html             # landing page
│   └── chat.html              # chat app (with offline engine injected)
└── scripts/
    ├── build.js               # templates + engine → public/
    └── evaluate.js            # accuracy / F1 / latency evaluation
```

---

## ✍️ Updating the knowledge base (for extension officers)

1. Open `data/knowledge_base.json`.
2. Add a new crop object (copy an existing one) or edit any text field.
3. Run `npm run build` and restart the server — **that is all**. Crop aliases become entities automatically.

## 🔌 Storage adapter note
Logs are JSON Lines files under `data/logs/` via `src/logger.js`. To switch to SQLite (as the thesis tools table notes), replace the three `append`/`readAll` helpers inside `logger.js` with `better-sqlite3` calls — the routes and stats contract stay identical.

## 🛡️ Safety & scope notes
- Chemical advice always carries a **read-the-label / PPE** reminder; out-of-scope intents fall back politely.
- Voice input, image-based disease diagnosis and live integration with government databases are deliberately **out of scope** and listed as future work in the thesis.
- In-app demo ratings from offline mode are kept in `localStorage` only.

## 📜 Licence
MIT — built as an academic final-year project; reuse with attribution.
