# 🎓 AI-Tutoring-Agent

**An installable AI tutor that turns any topic into a cited lesson with interactive 2D/3D visuals, theory and visuals side by side.**

![status](https://img.shields.io/badge/status-in%20development-orange)
![license](https://img.shields.io/badge/license-MIT-blue)
![python](https://img.shields.io/badge/python-3.11+-3776AB)
![node](https://img.shields.io/badge/node-20+-339933)
![platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20PWA-lightgrey)

> **Project status:** the first local-first MVP is underway. This document describes the full product goals and planned architecture; several features below are not implemented yet. For the runnable scope, setup commands and current API/UI behavior, see the repository-root [README](../README.md).

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Problem and Solution](#problem-and-solution)
3. [Objectives](#objectives)
4. [Who It Is For](#who-it-is-for)
5. [Features](#features)
6. [How It Works](#how-it-works)
7. [Architecture](#architecture)
8. [Tech Stack](#tech-stack)
9. [Install as an App](#install-as-an-app)
10. [Developer Setup (From Source)](#developer-setup-from-source)
11. [Connecting a Language Model](#connecting-a-language-model)
12. [Configuration](#configuration)
13. [Project Structure](#project-structure)
14. [Interactive Scenes](#interactive-scenes)
15. [API Overview](#api-overview)
16. [Citations and Image Licensing](#citations-and-image-licensing)
17. [Security and Privacy](#security-and-privacy)
18. [Testing](#testing)
19. [Deployment](#deployment)
20. [Roadmap](#roadmap)
21. [FAQ](#faq)
22. [Contributing](#contributing)
23. [Author](#author)
24. [License](#license)

---

## Project Overview

| | |
|---|---|
| **Name** | AI-Tutoring-Agent |
| **Type** | Installable desktop app (Windows, macOS, Linux) with a phone-friendly web app |
| **Purpose** | Visual, source-backed learning on any topic the student chooses |
| **Input** | A topic and a level (school, undergraduate, advanced) |
| **Output** | A structured lesson: theory, interactive 2D/3D scenes, images with credit, citations, quiz, and a tutor chat |
| **AI** | Open or hosted language models, with retrieval from live web sources |
| **Repository** | https://github.com/Developer3009/AI-Tutoring-Agent |

## Problem and Solution

**The problem.** Many students learn best by seeing and manipulating ideas, but most study material is plain text or a passive video. Chatbots can explain a topic, yet they rarely show it, and their answers often come without trustworthy sources.

**The solution.** AI-Tutoring-Agent researches the topic on the web, writes a lesson only from what it found, cites every claim, and pairs each section with an interactive scene the student can rotate, slow down, and experiment with. Theory is on one side, the visual is on the other, and a tutor chat can answer follow-ups and even control the scene.

## Objectives

- Make visual, interactive learning available for any topic, not just a fixed catalog.
- Keep every factual statement traceable to a source.
- Be usable like any normal app: install, open, learn. No terminal required.
- Let users choose where the AI runs: cloud API, Kaggle GPU, or their own computer.
- Stay open source and easy for others to run, extend, and contribute to.

## Who It Is For

- **Students** who learn visually and want to explore a concept hands-on.
- **Self-learners** who want sourced explanations rather than unverified answers.
- **Teachers and schools** who want a customizable classroom tool (server edition).
- **Developers** who want a reference project combining RAG, LLM routing, and 3D web graphics.

## Features

- **Any topic, on demand.** Enter a topic and level; the lesson is generated in minutes and streams in section by section.
- **Theory and visuals side by side.** The scene on the right changes as you scroll the theory on the left.
- **Interactive 2D and 3D scenes.** Rotate, zoom, change parameters, step through processes.
- **Grounded in real sources.** Web search, page extraction, and retrieval-augmented writing with inline citations.
- **Image understanding and credit.** Only openly licensed images, checked for relevance, each with author and license.
- **AI tutor chat.** Cites the lesson's sources and can adjust the scene ("slow it down", "highlight the second layer").
- **Quizzes.** Questions tied to each section with explanations.
- **Bring your own model.** Cloud API, Kaggle GPU tunnel, or local Ollama, with automatic fallback.
- **Private by default (desktop).** Lessons are stored on your computer.
- **Math and science friendly.** Equations render with KaTeX; molecules, graphs, circuits and physics have dedicated scenes.

## How It Works

1. **Plan.** The model drafts an outline of 4 to 8 sections, from intuition to detail.
2. **Research.** The app searches, fetches, cleans, chunks, and embeds sources.
3. **Write.** For each section it retrieves the best chunks and writes theory with citation markers.
4. **Visualize.** It picks a prebuilt interactive scene and fills in the parameters.
5. **Illustrate.** It finds openly licensed images and checks they match the section.
6. **Assess.** It creates quiz questions and a summary.
7. **Stream.** Each section appears in the app the moment it is ready.
8. **Tutor.** The chat answers follow-ups from the same sources.

```mermaid
sequenceDiagram
    participant S as Student
    participant A as App
    participant E as Engine
    participant W as Web sources
    participant M as AI model
    S->>A: Topic + level
    A->>E: Create lesson
    E->>M: Plan outline
    E->>W: Search and fetch
    E->>E: Chunk, embed, store
    loop each section
        E->>M: Write theory from retrieved chunks
        E->>M: Choose scene and parameters
        E-->>A: Section ready
    end
    S->>A: Ask follow-up
    A->>E: Chat
    E->>M: Answer with citations
```

## Architecture

```mermaid
flowchart LR
    UI[Interface<br/>Next.js + three.js] -->|REST + SSE| API[Engine<br/>FastAPI]
    API --> DB[(Database<br/>SQLite or PostgreSQL + vectors)]
    API --> Q[Job queue<br/>in-process or Redis]
    Q --> P[Lesson pipeline]
    P --> S[Search + extraction]
    P --> R[LLM router]
    R --> K[Kaggle GPU / vLLM]
    R --> O[Ollama local]
    R --> H[Hosted API]
    P --> DB
```

**Desktop app layout**

```
┌──────────────── Desktop app (Tauri window) ────────────────┐
│  Interface (Next.js, three.js)                             │
│        │ talks to                                          │
│  Bundled engine (Python/FastAPI, started automatically)    │
│        │                                                   │
│  SQLite + sqlite-vec   (lessons, sources, vectors)         │
│  Files on disk         (cached images)                     │
│        │                                                   │
│  Model: cloud API  |  Kaggle tunnel  |  local Ollama       │
└────────────────────────────────────────────────────────────┘
```

**Design principles**

- **Template first.** The model fills JSON parameters for tested scenes instead of writing risky code.
- **Grounded generation.** The model writes only from retrieved text and must cite it.
- **Validate everything.** Every model output is checked against a schema before use.
- **Provider independence.** One OpenAI-compatible interface for all models.
- **Stream, don't wait.** Sections appear as they finish.

### Two editions, one codebase

| | Desktop edition | Server edition |
|---|---|---|
| Database | SQLite + sqlite-vec | PostgreSQL + pgvector |
| Queue | In-process | Redis + workers |
| Users | Single user | Accounts and quotas |
| Install | Installer | Docker / Kubernetes |
| Best for | Individual students | Schools or a public site |

## Tech Stack

| Layer | Technology |
|---|---|
| App shell | Tauri 2 (desktop), PWA (phones) |
| Engine packaging | PyInstaller sidecar |
| Frontend | Next.js, TypeScript, React Three Fiber, D3, Matter.js, KaTeX, Tailwind CSS, Zustand |
| Backend | FastAPI, Pydantic v2, SQLAlchemy, Alembic |
| Database | SQLite + sqlite-vec (desktop), PostgreSQL 16 + pgvector (server) |
| Jobs | In-process (desktop), Redis + ARQ (server) |
| Search | Built-in providers, optional Tavily or Brave, SearXNG (server) |
| Extraction | trafilatura |
| Embeddings | `BAAI/bge-small-en-v1.5` (CPU) |
| Models | Qwen2.5 family via vLLM or Ollama, or any OpenAI-compatible endpoint |
| Object storage | Local disk (desktop), MinIO or S3 (server) |
| Delivery | GitHub Actions, GitHub Releases, Tauri updater |
| Containers | Docker and Docker Compose (server edition and development) |

## Install as an App

AI-Tutoring-Agent is built to be used like any other app: download, install, open.

| Platform | How you get it | Status |
|---|---|---|
| Windows | `.exe` / `.msi` from [Releases](https://github.com/Developer3009/AI-Tutoring-Agent/releases) | Planned |
| macOS | `.dmg` from Releases | Planned |
| Linux | `.AppImage` / `.deb` from Releases | Planned |
| Phone / tablet | Installable web app (PWA): open the address, tap *Add to Home Screen* | Planned |
| Android / iOS stores | Thin native wrapper connecting to your desktop app or a server | Later |

### First launch

1. Install and open the app.
2. A setup screen asks where the AI model should run:
   - **Cloud API:** paste an API key.
   - **Kaggle GPU:** paste the tunnel link and key printed by your Kaggle notebook (or scan its QR code).
   - **On this computer:** one click to set up a small local model with Ollama.
3. Type a topic and press **Generate**.

Settings (model, search provider, theme, language) are in the in-app Settings screen. API keys are kept in your operating system's secure keychain.

> Phones cannot run the Python engine. The phone app connects to the desktop app on your network, or to a server you host.

## Developer Setup (From Source)

Only needed to modify or contribute to the code.

### Prerequisites

- Git
- Docker 24+ with Docker Compose
- Node.js 20+ and Python 3.11+ (when running outside Docker)
- 8 GB RAM minimum (16 GB recommended)
- No local GPU needed

### Option 1: Docker (server edition)

```bash
git clone https://github.com/Developer3009/AI-Tutoring-Agent.git
cd AI-Tutoring-Agent

cp .env.example .env        # then configure a model provider
docker compose up --build -d
docker compose exec api alembic upgrade head
```

- App: http://localhost:3000
- API docs: http://localhost:8000/docs
- Health check: `curl http://localhost:8000/api/v1/health`

### Option 2: Run services directly

```bash
# infrastructure only
docker compose up -d postgres redis minio searxng

# backend
cd apps/api
python -m venv .venv && source .venv/bin/activate    # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
alembic upgrade head
uvicorn app.main:app --reload --port 8000

# worker (new terminal)
arq app.workers.arq_worker.WorkerSettings

# frontend (new terminal)
cd apps/web
npm install
npm run dev
```

### Option 3: Desktop app in development mode

```bash
cd apps/desktop
npm install
npm run tauri dev
```

## Connecting a Language Model

Choose one.

**A. Kaggle GPU notebook**

1. In Kaggle, turn on **GPU** and **Internet** for the notebook.
2. Add Kaggle Secrets: `HF_TOKEN` and `KAGGLE_API_KEY` (any long random string).
3. Run `services/kaggle/bootstrap.py`. It installs vLLM, starts the model server, and opens a Cloudflare tunnel.
4. Copy the printed link into the app's Settings (or into `.env` for developer setups):

   ```bash
   KAGGLE_LLM_URL=https://xxxx.trycloudflare.com
   KAGGLE_API_KEY=the-same-key-you-set-in-kaggle
   ```

The link changes each time the notebook restarts. Kaggle is intended for development and demos; use a hosted endpoint for a public service.

**B. Ollama (fully local)**

```bash
ollama pull qwen2.5:7b
```

Choose "On this computer" in setup, or set `LLM_DEFAULT_PROVIDER=ollama_qwen`.

**C. Hosted API**

Paste your API key in Settings, or set it in `.env` with `LLM_DEFAULT_PROVIDER=hosted`.

Model routing, timeouts and fallbacks are defined in `config/models.yaml`. If the first model is offline, the router tries the next one, and the lesson waits instead of failing.

## Configuration

Main variables (see `.env.example` for all):

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Database connection string |
| `REDIS_URL` | Redis connection (server edition) |
| `LLM_DEFAULT_PROVIDER` | Which model backend to try first |
| `KAGGLE_LLM_URL`, `KAGGLE_API_KEY` | Kaggle tunnel link and shared key |
| `SEARCH_PROVIDER` | `builtin`, `searxng`, `tavily`, or `brave` |
| `EMBED_MODEL` | Embedding model name |
| `ENABLE_TIER2_CODEGEN` | Enable experimental generated scenes |
| `AUTH_ENABLED` | Turn on user accounts (server edition) |
| `RATE_LIMIT_PER_MIN` | Per-user request limit |

Never commit your `.env` file.

## Project Structure

```
AI-Tutoring-Agent/
├── apps/
│   ├── web/                 # Next.js interface and scene components
│   ├── api/                 # FastAPI engine, lesson pipeline, workers
│   └── desktop/             # Tauri shell, sidecar config, installer settings
├── packages/schema/         # Shared lesson and scene JSON schemas
├── services/
│   ├── kaggle/              # Model server bootstrap for Kaggle
│   ├── searxng/             # Search engine settings (server edition)
│   └── sandbox-runner/      # Headless validator for generated scenes
├── config/models.yaml       # Model routing and fallbacks
├── infra/                   # Kubernetes and cloud files
├── scripts/                 # Seed data and helpers
├── docs/                    # Architecture and contributor guides
├── docker-compose.yml
└── .env.example
```

## Interactive Scenes

**Tier 1: templates (default).** Tested components; the model only supplies JSON parameters.

| Template | Typical use |
|---|---|
| Orbit system | Solar system, atoms, satellites |
| Molecule viewer | Chemistry and proteins |
| Function grapher | Math and calculus |
| Vector field | Physics and math |
| Physics sandbox | Mechanics and collisions |
| Circuit simulator | Electronics |
| Cell explorer | Biology |
| Anatomy layers | Human body |
| Graph and network | Computer science |
| Neural network viewer | Machine learning |
| Algorithm stepper | Sorting and graph algorithms |
| Timeline and map | History and geography |
| Wave simulator | Sound, light, quantum |
| Concept graph | Universal fallback |

**Tier 2: generated code (experimental, off by default).** For topics with no template, the model writes scene code. It is checked statically, test-run in a headless browser, and executed in a sandboxed iframe with no network access. It is labeled "AI-generated visual (experimental)".

**Add a template**

1. Create `apps/web/components/scenes/MyScene/` with `Component.tsx`, `schema.json`, and `examples.json`.
2. Register it in `scenes/registry.ts`.
3. Run `make test-templates`.

## API Overview

Base path: `/api/v1`. Full interactive docs at `/docs`.

| Method | Endpoint | Description |
|---|---|---|
| POST | `/lessons` | Start generating a lesson |
| GET | `/lessons/{id}` | Get a lesson (partial while generating) |
| GET | `/lessons/{id}/stream` | Server-sent events as sections finish |
| POST | `/lessons/{id}/chat` | Ask the tutor a question |
| GET | `/lessons/{id}/quiz` | Quiz questions |
| POST | `/lessons/{id}/quiz/submit` | Score answers |
| GET | `/templates` | Scene templates and their schemas |
| GET | `/health` | Engine and model status |

## Citations and Image Licensing

- Each source stores URL, title, author, publisher and date accessed.
- Lessons paraphrase sources; they do not copy passages.
- Images must be public domain, CC0, CC-BY, CC-BY-SA or similarly open. Each stores its author, license and attribution, and an image without them is rejected.
- Claims without a source are marked "unverified".
- Every lesson carries a notice that content is AI-generated and should be checked against the cited sources.

## Security and Privacy

- Web page text is treated as untrusted data to reduce prompt-injection risk.
- The page fetcher blocks private and local network addresses.
- Generated scene code runs only in a sandboxed iframe with a strict content security policy.
- The Kaggle tunnel is protected with an API key.
- API keys are stored in the OS keychain (desktop) and never committed.
- Desktop edition keeps lessons and chats on your computer. Only your search queries and the text sent to your chosen model leave the device.
- Rate limiting is applied per user or IP (server edition).

## Testing

```bash
make test            # backend and frontend unit tests
make test-pipeline   # full lesson pipeline with a mock model
make test-templates  # validate and render every scene template
make e2e             # end-to-end browser tests
```

Quality is measured by schema pass rate, citation coverage, time to first section, and answer groundedness against sources.

## Deployment

| Stage | Setup |
|---|---|
| Installed app (end users) | Download the installer; everything runs on the user's computer |
| Developer local | `docker compose up` |
| Small public demo | One VPS with Docker Compose and Caddy for HTTPS, model on a hosted endpoint |
| Scalable | Kubernetes, managed Postgres and Redis, autoscaled workers, GPU inference pool |

The engine and workers are stateless, so they scale by adding replicas. Moving the model to another host only changes `config/models.yaml`.

## Roadmap

- [ ] Monorepo, database migrations, lesson schema
- [ ] Split-view lesson page with first two scene templates
- [ ] Model router and Kaggle bootstrap script
- [ ] Outline and theory generation
- [ ] Search, extraction, retrieval, and citations
- [ ] Scene selection with schema validation (6 to 8 templates)
- [ ] Image pipeline with license tracking
- [ ] Tutor chat with scene control, quiz, and progress
- [ ] SQLite desktop mode with in-process queue and built-in search
- [ ] Tauri shell that starts and stops the bundled engine
- [ ] First-run setup screen and in-app Settings
- [ ] Windows, macOS and Linux installers built by GitHub Actions
- [ ] Auto-update and installable phone web app (PWA)
- [ ] Rate limiting, security hardening, evaluation set, CI
- [ ] Experimental generated scenes (Tier 2)
- [ ] Kubernetes deployment and user accounts

**Ideas for later:** voice tutor, WebXR mode, teacher dashboards, spaced repetition, multilingual lessons, lesson export to PDF or slides, community template marketplace.

## FAQ

**Do I need a GPU?** No. The model runs on Kaggle, a hosted API, or small local models through Ollama.

**Can it work offline?** Writing from a local model works offline, but fetching new web sources needs internet.

**Is the content always correct?** No. Lessons are written from retrieved sources and cited so you can verify them, but AI can still make mistakes. Always check important facts.

**Can I use it for a class?** Yes, with the server edition, which supports accounts and quotas.

**Why do some topics get a simple diagram instead of a 3D scene?** Tested templates cover common subjects. For others the app falls back to a concept graph, or to the experimental generated-scene mode if enabled.

## Contributing

Contributions are welcome.

1. Fork the repository and create a branch: `git checkout -b feature/my-change`
2. Make your changes with tests
3. Run `make test` and the linters
4. Open a pull request describing what changed and why

Please open an issue first for large changes.

## Author

Created by [Developer3009](https://github.com/Developer3009).

## License

Released under the MIT License (see `LICENSE`). Third-party models, datasets and assets keep their own licenses; see `THIRD_PARTY_LICENSES.md`.
