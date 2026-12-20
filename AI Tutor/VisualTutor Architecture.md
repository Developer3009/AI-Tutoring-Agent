# VisualTutor: AI-Powered 2D/3D Interactive Learning Platform

> Type a topic. Get a cited, theory-plus-visual lesson with an interactive 2D/3D scene, side by side, and a tutor chat grounded in the same sources.

This document is the target product blueprint: architecture, workflow, data model, APIs, repo layout, Kaggle GPU integration, deployment, scaling, security, and a build roadmap. It includes planned components that are not implemented in the current MVP. See the repository-root [README](../README.md) for what runs today and how to set it up.

> **Current implementation:** the initial vertical slice uses a local Next.js app, a FastAPI service, Wikipedia retrieval by default with optional Tavily web search, schema- and citation-validated lesson generation through an OpenAI-compatible Kaggle endpoint, and local SQLite lesson history. Its 2D and 3D visuals are fixed application-owned templates; the planned PostgreSQL/pgvector, Redis, worker queue, chat, quiz, and desktop packaging layers remain future work.

---

## Table of Contents

1. [Goals and Non-Goals](#1-goals-and-non-goals)
2. [System Architecture](#2-system-architecture)
3. [Technology Stack](#3-technology-stack)
4. [End-to-End Workflow](#4-end-to-end-workflow)
5. [Lesson Generation Pipeline (Detailed)](#5-lesson-generation-pipeline-detailed)
6. [The Two-Tier Visual System](#6-the-two-tier-visual-system)
7. [Data Model (PostgreSQL + pgvector)](#7-data-model)
8. [Lesson JSON Schema](#8-lesson-json-schema)
9. [API Specification](#9-api-specification)
10. [LLM Layer and Model Routing](#10-llm-layer-and-model-routing)
11. [Kaggle GPU Model Server](#11-kaggle-gpu-model-server)
12. [Repository Structure](#12-repository-structure)
13. [Local Setup (Anyone Can Run It)](#13-local-setup)
14. [Docker Compose](#14-docker-compose)
15. [Environment Variables](#15-environment-variables)
16. [Frontend Design](#16-frontend-design)
17. [Citations, Images and Licensing](#17-citations-images-and-licensing)
18. [Security](#18-security)
19. [Testing and Quality](#19-testing-and-quality)
20. [Deployment and Scaling](#20-deployment-and-scaling)
21. [Cost Estimate](#21-cost-estimate)
22. [VS Code + GitHub Copilot Workflow](#22-vs-code--github-copilot-workflow)
23. [Roadmap](#23-roadmap)
24. [Risks and Mitigations](#24-risks-and-mitigations)

---

## 1. Goals and Non-Goals

**Goals**

- User enters any topic; system produces a structured lesson with theory, interactive visuals, citations and quiz.
- Visual-first learning: theory on the left, interactive scene on the right, synced per section.
- Grounded in real sources (web search + RAG). Every claim carries a citation.
- Runs fully locally with `docker compose up`. No paid service is mandatory.
- Pluggable LLM backend: Kaggle GPU tunnel, local Ollama, Hugging Face, or a hosted API.
- Scales from one laptop to a multi-user cloud deployment without a rewrite.

**Non-Goals (v1)**

- Arbitrary photorealistic 3D generation for any topic.
- Replacing a teacher. This is a study aid; always show sources.
- Hosting a public service on Kaggle (their terms discourage this; use it for development and demos).

---

## 2. System Architecture

### 2.1 High-level diagram

```mermaid
flowchart LR
    U[Student Browser<br/>Next.js + R3F] -->|HTTPS / SSE| GW[API Gateway<br/>FastAPI]
    GW --> Q[(Redis<br/>queue + cache)]
    GW --> DB[(PostgreSQL<br/>+ pgvector)]
    Q --> W[Worker<br/>Lesson Pipeline]
    W --> S[Search Layer<br/>SearXNG / Tavily / Wikipedia]
    W --> F[Fetch + Extract<br/>trafilatura]
    W --> E[Embeddings + Rerank<br/>bge models]
    W --> L[LLM Router]
    L --> K[Kaggle GPU<br/>vLLM via tunnel]
    L --> O[Ollama<br/>local]
    L --> H[HF Inference<br/>Providers]
    L --> A[Hosted API<br/>Claude / others]
    W --> OBJ[(MinIO / S3<br/>image cache)]
    W --> DB
    GW --> SB[Scene Sandbox<br/>iframe runtime]
```

### 2.2 Components

| Component | Responsibility | Runs where |
| --- | --- | --- |
| **Web app** | UI, 3D/2D rendering, split view, chat, quiz | Browser / Node |
| **API gateway** | Auth, REST + SSE, request validation, job creation | FastAPI container |
| **Worker** | Runs the lesson pipeline asynchronously | Python worker container (ARQ/Celery) |
| **Search layer** | Finds sources and images | SearXNG (self-hosted) or Tavily/Brave API |
| **Extractor** | Cleans HTML to text, metadata, license info | trafilatura + readability |
| **Embedding/rerank** | Vectorizes chunks, ranks relevance | `bge-small-en` locally on CPU; `bge-m3` on GPU optional |
| **LLM router** | One interface, many model backends, retries, fallbacks | Python module |
| **Vector + relational DB** | Lessons, sources, chunks, users, chat | PostgreSQL 16 + pgvector |
| **Cache/queue** | Job queue, rate limiting, lesson cache | Redis |
| **Object storage** | Cached images, generated assets | MinIO locally, S3/R2 in cloud |
| **Scene runtime** | Renders template scenes or sandboxed generated code | Browser (R3F components + sandboxed iframe) |

### 2.3 Design principles

1. **Template-first, codegen-second.** Reliable prebuilt scenes are filled with LLM-chosen parameters. Free-form generated code is an opt-in experimental tier.
2. **Grounded generation.** The LLM only writes from retrieved chunks and must cite chunk IDs.
3. **Stream everything.** Sections appear as they are ready (SSE), so the user is never staring at a spinner for 60 seconds.
4. **Stateless services.** API and workers hold no state, so horizontal scaling is trivial.
5. **Provider independence.** Everything LLM-related goes through an OpenAI-compatible interface.
6. **Validate every LLM output** against JSON schemas before saving or rendering.

---

## 3. Technology Stack

| Layer | Choice | Alternatives |
| --- | --- | --- |
| Frontend framework | Next.js 14+ (App Router), TypeScript | Vite + React |
| 3D | three.js via React Three Fiber, drei, @react-three/rapier (physics) | Babylon.js |
| 2D | D3, Matter.js, p5.js, Konva | PixiJS |
| Math | KaTeX, mafs / function-plot | Desmos/GeoGebra embeds |
| Molecules | 3Dmol.js (PDB, SDF) | Mol\* |
| UI | Tailwind CSS, shadcn/ui, Zustand | MUI |
| Backend | FastAPI, Pydantic v2, SQLAlchemy 2, Alembic | NestJS |
| Queue | ARQ (Redis) | Celery, RQ |
| DB | PostgreSQL 16 + pgvector | Supabase (hosted) |
| Cache | Redis 7 | Valkey |
| Object store | MinIO (local) / Cloudflare R2 or S3 (cloud) | Local disk |
| Search | SearXNG (free, self-hosted), Tavily, Brave API | Exa, Serper |
| Extraction | trafilatura, httpx, Playwright (JS-heavy pages) | Firecrawl, Jina Reader |
| Embeddings | `BAAI/bge-small-en-v1.5` (CPU), `bge-m3` (GPU) | OpenAI embeddings |
| Reranker | `BAAI/bge-reranker-v2-m3` | Cohere Rerank |
| LLM (lessons) | Qwen2.5/Qwen3 7B-14B Instruct, or Claude/GPT via API | Llama 3.x, Mistral |
| LLM (code) | Qwen2.5-Coder 7B-14B | DeepSeek-Coder |
| Vision | Qwen2-VL-7B, SmolVLM, Florence-2; CLIP/SigLIP for relevance | GPT/Claude vision |
| LLM serving | vLLM (Kaggle/GPU), Ollama (local CPU/GPU) | llama.cpp, TGI |
| Tunnel | Cloudflare Tunnel (`cloudflared`) | ngrok |
| Containers | Docker + Docker Compose | Podman |
| CI | GitHub Actions |  |
| Observability | OpenTelemetry, Prometheus, Grafana, Sentry | Langfuse for LLM traces |

---

## 4. End-to-End Workflow

```mermaid
sequenceDiagram
    participant U as User
    participant W as Web
    participant A as API
    participant R as Redis
    participant K as Worker
    participant S as Search/Fetch
    participant L as LLM Router
    participant D as DB

    U->>W: Enter topic "How transformers work"
    W->>A: POST /lessons {topic, level}
    A->>D: Check cache (normalized topic + level)
    alt cache hit
        A-->>W: lesson_id (ready)
    else miss
        A->>R: enqueue job
        A-->>W: lesson_id, job_id
    end
    W->>A: GET /lessons/{id}/stream (SSE)
    K->>R: dequeue job
    K->>L: Step 1: plan outline
    K->>S: Step 2: search + fetch + extract
    K->>D: store sources, chunks, embeddings
    loop each section
        K->>D: retrieve top-k chunks
        K->>L: write theory with citations
        K->>L: pick scene template + params
        K->>D: save section
        K-->>W: SSE event: section_ready
    end
    K->>L: generate quiz + summary
    K-->>W: SSE event: lesson_complete
    U->>W: Ask follow-up in chat
    W->>A: POST /lessons/{id}/chat
    A->>D: RAG over lesson chunks
    A->>L: answer with citations (streamed)
```

### Step summary

1. **Request.** Topic + level (school / undergrad / advanced) + optional subject hint.
2. **Normalize and cache lookup.** Lowercase, lemmatize, embed the topic; if a lesson with similarity > 0.92 and same level exists, reuse it.
3. **Plan.** LLM produces an outline: 4-8 sections, each with a learning objective and a visual intent.
4. **Research.** Search per section, fetch pages, extract clean text and metadata, chunk, embed.
5. **Write.** Per section, retrieve top-k chunks, rerank, write theory with inline citation markers.
6. **Visualize.** Pick a scene template and fill parameters (Tier 1). Optionally request custom code (Tier 2).
7. **Images.** Fetch openly licensed images, verify relevance with CLIP/VLM, store license + attribution.
8. **Assess.** Generate quiz questions and a summary.
9. **Validate and save.** Schema validation, citation check, store, emit SSE events.
10. **Tutor chat.** RAG over the lesson's chunks, scene-aware (the chat knows which section is active and can change scene parameters via tool calls).

---

## 5. Lesson Generation Pipeline (Detailed)

Implemented in `apps/api/app/pipeline/`. Each step is a pure async function with typed input and output so it can be tested alone.

```
topic ──► normalize ──► plan_outline ──► research ──► index
                                                       │
         ┌─────────────────────────────────────────────┘
         ▼
   for each section:
     retrieve ─► rerank ─► write_theory ─► choose_scene ─► fetch_images ─► validate ─► persist ─► emit
         │
         ▼
   quiz ─► summary ─► finalize
```

### 5.1 `plan_outline`

- Prompt: "Return JSON matching `OutlineSchema`. 4-8 sections ordered from intuition to detail. For each: title, objective, search queries (2-3), visual_intent (free text), suggested_template (from the allowed list)."
- Uses constrained decoding (vLLM `guided_json`) or JSON mode plus a Pydantic retry loop (max 3 attempts, error message fed back to the model).

### 5.2 `research`

1. Run queries via the search provider interface (`SearchProvider.search(query) -> list[Result]`).
2. Rank domains: prefer `.edu`, `.gov`, Wikipedia, OpenStax, arXiv, official docs; drop low-quality/SEO farms via a blocklist.
3. Fetch with `httpx` (respect `robots.txt`, 10s timeout, size limit 2 MB); fall back to Playwright for JS pages.
4. Extract main text + title, author, publish date, canonical URL via trafilatura.
5. Chunk (\~400 tokens, 60 overlap), keep heading path in metadata.
6. Embed and upsert into `chunks` (pgvector, HNSW index).
7. Deduplicate by content hash and near-duplicate cosine similarity.

### 5.3 `write_theory`

- Context = top 6-8 reranked chunks, each labeled `[S1]`, `[S2]`...
- System rules: use only provided context; mark each factual sentence with `[Sx]`; if context is insufficient say so; adapt reading level; use KaTeX for math.
- Output: Markdown with citation markers. Post-processor maps markers to `source_id`s and rejects sentences with no marker (retries once).

### 5.4 `choose_scene`

- Input: section text, objective, allowed template catalog with param schemas.
- Output: `{template: "orbit_system", params: {...}, interactions: [...], narration_steps: [...]}`.
- Validated against the template's JSON schema. Invalid → retry → fallback to a generic `concept_graph` template.

### 5.5 `fetch_images`

- Sources: Wikimedia Commons API, OpenStax, Unsplash API, NASA media library, arXiv figures (only when license permits).
- Relevance: CLIP similarity between section objective and image; optional VLM caption for alt text.
- Store original URL, author, license, license URL, attribution string. Cache in object storage.
- **Never** use an image without a recorded license.

### 5.6 `quiz`

- 4-6 questions (MCQ + one short answer), each linked to a section and chunk ID for the explanation.

### 5.7 Failure handling

| Failure | Behavior |
| --- | --- |
| LLM server offline | Router fails over to next provider; if none, job state `waiting_for_model`, UI shows "model server offline" with retry |
| Schema validation fails 3x | Fall back to a simpler template; mark section `degraded` |
| No sources found | Section written from LLM knowledge with a visible "unverified" badge |
| Search rate limit | Exponential backoff; switch provider |

---

## 6. The Two-Tier Visual System

### Tier 1: Template scenes (default, reliable)

Prebuilt React components. The LLM outputs only JSON params.

| Template ID | Use cases | Key params |
| --- | --- | --- |
| `orbit_system` | Solar system, atoms, satellites | bodies\[\], scale, speed |
| `molecule_viewer` | Chemistry, proteins | pdb_id / smiles, style, labels |
| `function_grapher` | Math, calculus | expressions\[\], domain, sliders\[\] |
| `vector_field` | Physics, math | field_expr, dims |
| `physics_sandbox` | Mechanics, projectiles, collisions | bodies, gravity, constraints |
| `circuit_sim` | Electronics | components\[\], connections\[\] |
| `cell_explorer` | Biology | organelles\[\], highlight |
| `anatomy_layers` | Human body (glTF + layer toggles) | model_id, layers\[\] |
| `graph_network` | CS, networks, neural nets | nodes\[\], edges\[\], layout |
| `neural_net_viz` | ML | layers\[\], activations |
| `algorithm_stepper` | Sorting, graph algorithms | algo, input, steps |
| `timeline_map` | History, geography | events\[\], geojson |
| `wave_sim` | Sound, light, quantum | wave_params |
| `concept_graph` | Universal fallback | nodes, relations |

Each template ships with:

- `schema.json` (param schema, used by backend validation and the LLM prompt)
- `Component.tsx` (React renderer)
- `examples.json` (few-shot examples fed to the LLM)
- Interaction hooks: `onStep`, `onHighlight`, `setParam` (lets the chat tutor drive the scene).

### Tier 2: Sandboxed generated code (experimental)

For topics no template covers:

1. Code LLM writes a self-contained three.js or p5.js module following a strict contract (`export function init(canvas, api)`).
2. **Static checks:** AST scan; block `fetch`, `XMLHttpRequest`, `eval`, `Function`, `import()`, `document.cookie`, `localStorage`, `window.parent` access beyond the `api` object.
3. **Headless run:** Playwright loads it, waits 3s, fails on console errors or a blank canvas (pixel-variance check).
4. **Retry loop:** errors are fed back to the model (max 3).
5. **Runtime:** `<iframe sandbox="allow-scripts" srcdoc=...>` with a strict CSP (`default-src 'none'; script-src 'unsafe-inline' https://cdn.jsdelivr.net`), communication only via `postMessage`.
6. UI labels it **"AI-generated visual (experimental)"**.

### Existing assets worth integrating

PDB (proteins), Sketchfab/NASA 3D models (glTF), Desmos/GeoGebra embeds, PhET simulations (check license per sim).

---

## 7. Data Model

PostgreSQL 16 with the `vector` extension. Managed with Alembic migrations.

```sql
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Users (optional in local mode; enable for multi-user)
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT,
  display_name  TEXT,
  created_at    TIMESTAMPTZ DEFAULT now()
);

-- Lessons
CREATE TABLE lessons (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID REFERENCES users(id) ON DELETE SET NULL,
  topic         TEXT NOT NULL,
  topic_norm    TEXT NOT NULL,
  topic_embedding vector(384),
  level         TEXT NOT NULL CHECK (level IN ('school','undergrad','advanced')),
  language      TEXT DEFAULT 'en',
  status        TEXT NOT NULL DEFAULT 'queued'
                CHECK (status IN ('queued','planning','researching','writing','complete','failed','waiting_for_model')),
  outline       JSONB,
  summary       TEXT,
  model_info    JSONB,            -- which models/providers generated this
  is_public     BOOLEAN DEFAULT false,
  created_at    TIMESTAMPTZ DEFAULT now(),
  updated_at    TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX ON lessons USING hnsw (topic_embedding vector_cosine_ops);
CREATE INDEX ON lessons (topic_norm, level);

-- Sections
CREATE TABLE sections (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id     UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  position      INT NOT NULL,
  title         TEXT NOT NULL,
  objective     TEXT,
  content_md    TEXT NOT NULL,     -- theory with [S#] markers resolved to citation ids
  scene         JSONB,             -- {template, params, interactions, narration_steps}
  scene_tier    SMALLINT DEFAULT 1,
  generated_code TEXT,             -- Tier 2 only
  degraded      BOOLEAN DEFAULT false,
  UNIQUE (lesson_id, position)
);

-- Sources (web pages)
CREATE TABLE sources (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id     UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  url           TEXT NOT NULL,
  title         TEXT,
  author        TEXT,
  publisher     TEXT,
  published_at  DATE,
  accessed_at   TIMESTAMPTZ DEFAULT now(),
  content_hash  TEXT,
  trust_score   REAL,
  UNIQUE (lesson_id, url)
);

-- Chunks for RAG
CREATE TABLE chunks (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id     UUID NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  lesson_id     UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  ordinal       INT,
  heading_path  TEXT,
  text          TEXT NOT NULL,
  embedding     vector(384),
  tsv           tsvector GENERATED ALWAYS AS (to_tsvector('english', text)) STORED
);
CREATE INDEX ON chunks USING hnsw (embedding vector_cosine_ops);
CREATE INDEX ON chunks USING gin (tsv);

-- Section <-> citation mapping
CREATE TABLE citations (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id    UUID NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
  source_id     UUID NOT NULL REFERENCES sources(id),
  chunk_id      UUID REFERENCES chunks(id),
  marker        TEXT NOT NULL      -- e.g. "S3"
);

-- Images
CREATE TABLE images (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id    UUID REFERENCES sections(id) ON DELETE CASCADE,
  storage_key   TEXT NOT NULL,     -- object store path
  original_url  TEXT NOT NULL,
  page_url      TEXT,
  author        TEXT,
  license       TEXT NOT NULL,     -- e.g. CC-BY-SA-4.0, PD
  license_url   TEXT,
  attribution   TEXT NOT NULL,
  caption       TEXT,
  alt_text      TEXT,
  relevance     REAL
);

-- Quiz
CREATE TABLE quiz_questions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id     UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  section_id    UUID REFERENCES sections(id),
  kind          TEXT CHECK (kind IN ('mcq','short')),
  question      TEXT NOT NULL,
  options       JSONB,
  answer        TEXT NOT NULL,
  explanation   TEXT
);

-- Chat
CREATE TABLE chat_sessions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id     UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  user_id       UUID REFERENCES users(id),
  created_at    TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE chat_messages (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id    UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  role          TEXT CHECK (role IN ('user','assistant','tool')),
  content       TEXT NOT NULL,
  citations     JSONB,
  scene_actions JSONB,             -- e.g. [{"op":"setParam","key":"speed","value":2}]
  created_at    TIMESTAMPTZ DEFAULT now()
);

-- Progress
CREATE TABLE progress (
  user_id       UUID REFERENCES users(id) ON DELETE CASCADE,
  lesson_id     UUID REFERENCES lessons(id) ON DELETE CASCADE,
  last_section  INT DEFAULT 0,
  quiz_score    REAL,
  updated_at    TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (user_id, lesson_id)
);

-- Job log + LLM call log (debugging, cost tracking)
CREATE TABLE jobs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id     UUID REFERENCES lessons(id) ON DELETE CASCADE,
  step          TEXT,
  status        TEXT,
  error         TEXT,
  started_at    TIMESTAMPTZ,
  finished_at   TIMESTAMPTZ
);
CREATE TABLE llm_calls (
  id            BIGSERIAL PRIMARY KEY,
  lesson_id     UUID,
  provider      TEXT,
  model         TEXT,
  purpose       TEXT,
  prompt_tokens INT,
  completion_tokens INT,
  latency_ms    INT,
  ok            BOOLEAN,
  created_at    TIMESTAMPTZ DEFAULT now()
);
```

**Why one database:** Postgres + pgvector handles relational data, full-text search, and vector search together, so local setup is a single container. Hybrid retrieval (vector + `tsvector` BM25-style, fused with Reciprocal Rank Fusion) is done in one query layer.

**Redis keys:** `job:{id}` (state), `lesson-cache:{hash}`, `ratelimit:{user|ip}:{minute}`, `sse:{lesson_id}` (pub/sub channel).

---

## 8. Lesson JSON Schema

`packages/schema/lesson.schema.json` is the single contract shared by backend (Pydantic generated from it) and frontend (TypeScript types via `json-schema-to-typescript`).

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Lesson",
  "type": "object",
  "required": ["id", "topic", "level", "sections", "sources"],
  "properties": {
    "id": { "type": "string", "format": "uuid" },
    "topic": { "type": "string" },
    "level": { "enum": ["school", "undergrad", "advanced"] },
    "summary": { "type": "string" },
    "sections": {
      "type": "array",
      "minItems": 1,
      "items": { "$ref": "#/$defs/Section" }
    },
    "sources": { "type": "array", "items": { "$ref": "#/$defs/Source" } },
    "quiz": { "type": "array", "items": { "$ref": "#/$defs/Question" } }
  },
  "$defs": {
    "Section": {
      "type": "object",
      "required": ["position", "title", "content_md", "scene"],
      "properties": {
        "position": { "type": "integer" },
        "title": { "type": "string" },
        "objective": { "type": "string" },
        "content_md": { "type": "string", "description": "Markdown + KaTeX, citations as [[S3]]" },
        "scene": { "$ref": "#/$defs/Scene" },
        "images": { "type": "array", "items": { "$ref": "#/$defs/Image" } }
      }
    },
    "Scene": {
      "type": "object",
      "required": ["tier", "template"],
      "properties": {
        "tier": { "enum": [1, 2] },
        "template": { "type": "string" },
        "params": { "type": "object" },
        "narration_steps": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "text": { "type": "string" },
              "action": { "type": "object" }
            }
          }
        },
        "code": { "type": "string", "description": "Tier 2 only" }
      }
    },
    "Source": {
      "type": "object",
      "required": ["marker", "url", "title"],
      "properties": {
        "marker": { "type": "string" },
        "url": { "type": "string", "format": "uri" },
        "title": { "type": "string" },
        "author": { "type": "string" },
        "published_at": { "type": "string" },
        "accessed_at": { "type": "string" }
      }
    },
    "Image": {
      "type": "object",
      "required": ["url", "license", "attribution"],
      "properties": {
        "url": { "type": "string" },
        "alt_text": { "type": "string" },
        "caption": { "type": "string" },
        "license": { "type": "string" },
        "attribution": { "type": "string" }
      }
    },
    "Question": {
      "type": "object",
      "required": ["kind", "question", "answer"],
      "properties": {
        "kind": { "enum": ["mcq", "short"] },
        "question": { "type": "string" },
        "options": { "type": "array", "items": { "type": "string" } },
        "answer": { "type": "string" },
        "explanation": { "type": "string" }
      }
    }
  }
}
```

---

## 9. API Specification

Base URL: `http://localhost:8000/api/v1`. Full OpenAPI docs at `/docs`.

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/lessons` | Create lesson `{topic, level, language?, allow_tier2?}` → `{lesson_id, status}` |
| `GET` | `/lessons/{id}` | Full lesson JSON (partial while generating) |
| `GET` | `/lessons/{id}/stream` | SSE stream: `status`, `outline`, `section_ready`, `quiz_ready`, `complete`, `error` |
| `GET` | `/lessons` | List/search lessons (public + own) |
| `DELETE` | `/lessons/{id}` | Delete own lesson |
| `POST` | `/lessons/{id}/regenerate` | Regenerate a section `{position, instructions?}` |
| `POST` | `/lessons/{id}/chat` | SSE chat `{session_id?, message, active_section}` → tokens + citations + scene actions |
| `GET` | `/lessons/{id}/quiz` | Quiz questions |
| `POST` | `/lessons/{id}/quiz/submit` | Score answers |
| `PUT` | `/lessons/{id}/progress` | Save progress |
| `GET` | `/templates` | Scene template catalog + schemas |
| `GET` | `/health` | API, DB, Redis, LLM provider status |
| `POST` | `/auth/register`, `/auth/login` | Optional JWT auth |

**SSE event example**

```
event: section_ready
data: {"position":2,"title":"Self-Attention","scene":{"tier":1,"template":"neural_net_viz","params":{...}}}
```

**Chat tool calls** (the tutor can manipulate the scene):

```json
{"scene_actions":[{"op":"setParam","key":"speed","value":0.5},{"op":"highlight","target":"layer_3"}]}
```

---

## 10. LLM Layer and Model Routing

All model access goes through `apps/api/app/llm/router.py`.

```python
class LLMProvider(Protocol):
    async def chat(self, messages, *, model, json_schema=None, stream=False, **kw): ...
    async def embed(self, texts: list[str]) -> list[list[float]]: ...

# Providers: OpenAICompatProvider (Kaggle/vLLM, Ollama, LM Studio, HF Inference, OpenAI),
#            AnthropicProvider
```

### Routing table (`config/models.yaml`)

```yaml
routes:
  outline:   { primary: kaggle_qwen, fallback: [ollama_qwen, hosted] }
  theory:    { primary: kaggle_qwen, fallback: [ollama_qwen, hosted] }
  scene:     { primary: kaggle_qwen, fallback: [hosted] }
  codegen:   { primary: kaggle_coder, fallback: [hosted] }
  chat:      { primary: kaggle_qwen, fallback: [ollama_qwen, hosted] }
  vision:    { primary: kaggle_vl,  fallback: [] }
  embedding: { primary: local_bge,  fallback: [] }     # runs on CPU inside the API image

providers:
  kaggle_qwen:  { type: openai_compat, base_url: ${KAGGLE_LLM_URL}/v1, api_key: ${KAGGLE_API_KEY}, model: Qwen/Qwen2.5-7B-Instruct }
  kaggle_coder: { type: openai_compat, base_url: ${KAGGLE_LLM_URL}/v1, api_key: ${KAGGLE_API_KEY}, model: Qwen/Qwen2.5-Coder-7B-Instruct }
  kaggle_vl:    { type: openai_compat, base_url: ${KAGGLE_VL_URL}/v1,  api_key: ${KAGGLE_API_KEY}, model: Qwen/Qwen2-VL-7B-Instruct }
  ollama_qwen:  { type: openai_compat, base_url: http://host.docker.internal:11434/v1, api_key: ollama, model: qwen2.5:7b }
  hosted:       { type: anthropic, api_key: ${ANTHROPIC_API_KEY}, model: <your chosen Claude model> }
```

Features: per-route timeouts, retries with jitter, circuit breaker (skip a dead provider for 60s), health pings, token/latency logging to `llm_calls`, and structured-output enforcement (`guided_json` for vLLM, schema-in-prompt + Pydantic retry elsewhere).

**Embeddings stay local** (`sentence-transformers`, 384-dim `bge-small`) so the project works even when no GPU server is attached.

---

## 11. Kaggle GPU Model Server

Kaggle is the model host for development: the app never runs there, only the models.

### 11.1 One-time Kaggle setup

1. Verify phone, enable **Internet** and **GPU (T4 x2 or P100)** in notebook settings.
2. Add Kaggle Secrets: `HF_TOKEN`, `KAGGLE_API_KEY` (any random string; the app sends it as a bearer token), optional `CF_TUNNEL_TOKEN`.
3. (Optional, saves time) Create a Kaggle Dataset containing downloaded model weights and pip wheels; attach it to the notebook.

### 11.2 `services/kaggle/bootstrap.py`

One file, one "Run All" per session. It installs, serves and tunnels.

```python
# services/kaggle/bootstrap.py  (paste into a Kaggle cell or `!python bootstrap.py`)
import os, subprocess, time, re, sys, json
from kaggle_secrets import UserSecretsClient

s = UserSecretsClient()
os.environ["HF_TOKEN"] = s.get_secret("HF_TOKEN")
API_KEY = s.get_secret("KAGGLE_API_KEY")

MODEL = os.environ.get("MODEL", "Qwen/Qwen2.5-7B-Instruct")
PORT = 8000

subprocess.run([sys.executable, "-m", "pip", "install", "-q", "vllm"], check=True)
subprocess.run("wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -O cf && chmod +x cf",
               shell=True, check=True)

server = subprocess.Popen([
    sys.executable, "-m", "vllm.entrypoints.openai.api_server",
    "--model", MODEL, "--dtype", "half", "--max-model-len", "8192",
    "--gpu-memory-utilization", "0.90", "--port", str(PORT),
    "--api-key", API_KEY,
    # for 2x T4: add "--tensor-parallel-size", "2"
    # for 14B: use an AWQ model id and add "--quantization", "awq"
])

# wait for server health
import urllib.request
for _ in range(120):
    try:
        urllib.request.urlopen(f"http://localhost:{PORT}/health", timeout=2); break
    except Exception:
        time.sleep(5)

tunnel = subprocess.Popen(["./cf", "tunnel", "--url", f"http://localhost:{PORT}"],
                          stderr=subprocess.PIPE, text=True)
for line in tunnel.stderr:
    m = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", line)
    if m:
        print("\n=== PUT THIS IN .env ===")
        print(f"KAGGLE_LLM_URL={m.group(0)}")
        break
tunnel.wait()
```

### 11.3 Connecting the app

- Copy the printed `https://xxxx.trycloudflare.com` into `.env` as `KAGGLE_LLM_URL`.
- Optional automation: the bootstrap script can `POST` the URL to `http://<your-backend>/api/v1/admin/model-url` (protected by an admin token), so you never edit `.env`. For local-only use, a tiny `scripts/set_model_url.sh` updates `.env` and restarts the API.

### 11.4 Which models on which GPU

| Notebook GPU | Fits comfortably | Notes |
| --- | --- | --- |
| T4 x2 (2 x 16 GB) | 7B-8B fp16; 14B AWQ-4bit; 32B only with heavy quantization (slow) | Use `--tensor-parallel-size 2` |
| P100 (16 GB) | 7B fp16; 14B AWQ | No fast fp16 tensor cores, slower than T4 |

Run **one** big model per session (lesson + chat). Run the code model and VLM in a second session, or swap models on demand. Embeddings/reranker run on CPU locally, so the GPU stays free.

### 11.5 Kaggle constraints to design around

- Sessions are time-limited and weekly GPU quota is limited; the tunnel URL changes each session.
- Kaggle's terms discourage using notebooks as a public hosted service. Use it for development, demos and personal use. For real users, point `routes` at a hosted endpoint (see section 20).
- The router's fallback chain plus the `waiting_for_model` state make restarts painless.

### 11.6 No Kaggle? Alternatives (same code)

- **Ollama locally:** `ollama pull qwen2.5:7b` then use the `ollama_qwen` provider.
- **Hugging Face Inference Providers / dedicated Endpoints:** set `base_url` and token.
- **Google Colab, RunPod, Modal, vast.ai:** same `bootstrap.py` works.

---

## 12. Repository Structure

```
visualtutor/
├── README.md
├── LICENSE
├── .env.example
├── docker-compose.yml
├── docker-compose.gpu.yml            # optional: local vLLM/Ollama with NVIDIA GPU
├── Makefile                          # make dev | make migrate | make test | make seed
├── .github/
│   ├── copilot-instructions.md
│   └── workflows/ci.yml
├── apps/
│   ├── web/                          # Next.js frontend
│   │   ├── app/
│   │   │   ├── page.tsx              # topic input + recent lessons
│   │   │   ├── lesson/[id]/page.tsx  # split view
│   │   │   └── api/                  # thin proxies if needed
│   │   ├── components/
│   │   │   ├── SplitLesson.tsx
│   │   │   ├── TheoryPane.tsx        # markdown + KaTeX + citations popover
│   │   │   ├── ScenePane.tsx         # chooses template or sandbox
│   │   │   ├── TutorChat.tsx
│   │   │   ├── Quiz.tsx
│   │   │   └── scenes/               # one folder per template
│   │   │       ├── registry.ts
│   │   │       ├── OrbitSystem/
│   │   │       ├── MoleculeViewer/
│   │   │       ├── FunctionGrapher/
│   │   │       ├── PhysicsSandbox/
│   │   │       └── ...
│   │   ├── lib/ (api client, sse hook, store)
│   │   └── package.json
│   └── api/                          # FastAPI backend
│       ├── app/
│       │   ├── main.py
│       │   ├── config.py
│       │   ├── db/ (models.py, session.py, migrations/)
│       │   ├── routers/ (lessons.py, chat.py, quiz.py, auth.py, templates.py, health.py)
│       │   ├── pipeline/
│       │   │   ├── normalize.py
│       │   │   ├── outline.py
│       │   │   ├── research.py       # search, fetch, extract, chunk
│       │   │   ├── retrieve.py       # hybrid search + rerank
│       │   │   ├── theory.py
│       │   │   ├── scene.py
│       │   │   ├── images.py
│       │   │   ├── quiz.py
│       │   │   └── codegen/ (generate.py, static_check.py, headless_check.py)
│       │   ├── llm/ (router.py, providers/, prompts/)
│       │   ├── search/ (base.py, searxng.py, tavily.py, wikimedia.py)
│       │   ├── workers/ (arq_worker.py, tasks.py)
│       │   └── core/ (security.py, ratelimit.py, logging.py)
│       ├── tests/
│       ├── pyproject.toml
│       └── Dockerfile
├── packages/
│   └── schema/ (lesson.schema.json, templates/*.schema.json, generate scripts)
├── services/
│   ├── kaggle/ (bootstrap.py, README.md)
│   ├── searxng/settings.yml
│   └── sandbox-runner/               # Playwright headless validator
├── config/
│   └── models.yaml
├── infra/
│   ├── k8s/ (deployments, services, ingress, hpa)
│   └── terraform/                    # optional cloud IaC
├── scripts/ (seed_demo.py, set_model_url.sh, check_env.py)
└── docs/ (architecture.md, adding-a-template.md, prompts.md)
```

---

## 13. Local Setup

### Prerequisites

| Tool | Version |
| --- | --- |
| Git | any recent |
| Docker + Docker Compose | Docker 24+ |
| Node.js (only for dev outside Docker) | 20+ |
| Python (only for dev outside Docker) | 3.11+ |
| RAM | 8 GB minimum, 16 GB recommended |
| GPU | Not required locally (models run on Kaggle/Ollama/API) |

### Quick start (Docker, recommended)

```bash
git clone https://github.com/<you>/visualtutor.git
cd visualtutor
cp .env.example .env
# edit .env: set at least one LLM provider (see section 15)

docker compose up --build -d
docker compose exec api alembic upgrade head
docker compose exec api python scripts/seed_demo.py     # optional demo lesson

open http://localhost:3000       # web
open http://localhost:8000/docs  # API docs
```

### Connect the model (choose one)

**A. Kaggle GPU**

1. Open your Kaggle notebook, run `services/kaggle/bootstrap.py`.
2. Copy the printed URL into `.env` as `KAGGLE_LLM_URL`, and set `KAGGLE_API_KEY` to match your Kaggle Secret.
3. `docker compose restart api worker`

**B. Ollama (fully offline)**

```bash
ollama pull qwen2.5:7b
# .env: LLM_DEFAULT_PROVIDER=ollama_qwen
```

**C. Hosted API** Set `ANTHROPIC_API_KEY` (or an OpenAI-compatible key) and `LLM_DEFAULT_PROVIDER=hosted`.

### Dev mode without Docker for app code

```bash
# infra only
docker compose up -d postgres redis minio searxng

# backend
cd apps/api && python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
alembic upgrade head
uvicorn app.main:app --reload --port 8000
arq app.workers.arq_worker.WorkerSettings      # in a second terminal

# frontend
cd apps/web && npm install && npm run dev
```

### Verify

```bash
curl http://localhost:8000/api/v1/health
# {"api":"ok","db":"ok","redis":"ok","llm":{"kaggle_qwen":"ok"}}
```

---

## 14. Docker Compose

```yaml
# docker-compose.yml
services:
  postgres:
    image: pgvector/pgvector:pg16
    environment:
      POSTGRES_USER: tutor
      POSTGRES_PASSWORD: tutor
      POSTGRES_DB: tutor
    volumes: [pgdata:/var/lib/postgresql/data]
    ports: ["5432:5432"]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U tutor"]
      interval: 5s
      retries: 10

  redis:
    image: redis:7-alpine
    ports: ["6379:6379"]

  minio:
    image: minio/minio
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: minio
      MINIO_ROOT_PASSWORD: minio12345
    volumes: [miniodata:/data]
    ports: ["9000:9000", "9001:9001"]

  searxng:
    image: searxng/searxng:latest
    volumes: ["./services/searxng/settings.yml:/etc/searxng/settings.yml:ro"]
    ports: ["8080:8080"]

  api:
    build: ./apps/api
    env_file: .env
    depends_on:
      postgres: { condition: service_healthy }
      redis: { condition: service_started }
    ports: ["8000:8000"]
    extra_hosts: ["host.docker.internal:host-gateway"]
    volumes: ["./config:/app/config:ro"]

  worker:
    build: ./apps/api
    command: arq app.workers.arq_worker.WorkerSettings
    env_file: .env
    depends_on: [api]
    extra_hosts: ["host.docker.internal:host-gateway"]
    volumes: ["./config:/app/config:ro"]
    deploy: { replicas: 1 }

  sandbox-runner:
    build: ./services/sandbox-runner     # Playwright image for Tier 2 validation
    env_file: .env

  web:
    build: ./apps/web
    env_file: .env
    environment:
      NEXT_PUBLIC_API_URL: http://localhost:8000/api/v1
    depends_on: [api]
    ports: ["3000:3000"]

volumes:
  pgdata:
  miniodata:
```

The SearXNG `settings.yml` must enable the JSON format (`search.formats: [html, json]`).

---

## 15. Environment Variables

`.env.example`

```bash
# --- Core ---
APP_ENV=local
SECRET_KEY=change-me
DATABASE_URL=postgresql+asyncpg://tutor:tutor@postgres:5432/tutor
REDIS_URL=redis://redis:6379/0
CORS_ORIGINS=http://localhost:3000
AUTH_ENABLED=false                 # true for multi-user deployments

# --- LLM ---
LLM_DEFAULT_PROVIDER=kaggle_qwen
KAGGLE_LLM_URL=https://xxxx.trycloudflare.com
KAGGLE_VL_URL=
KAGGLE_API_KEY=choose-a-long-random-string
OLLAMA_URL=http://host.docker.internal:11434/v1
ANTHROPIC_API_KEY=
HF_TOKEN=

# --- Search ---
SEARCH_PROVIDER=searxng            # searxng | tavily | brave
SEARXNG_URL=http://searxng:8080
TAVILY_API_KEY=
BRAVE_API_KEY=
UNSPLASH_ACCESS_KEY=

# --- Storage ---
S3_ENDPOINT=http://minio:9000
S3_BUCKET=tutor-assets
S3_ACCESS_KEY=minio
S3_SECRET_KEY=minio12345

# --- Embeddings ---
EMBED_MODEL=BAAI/bge-small-en-v1.5
EMBED_DIM=384

# --- Features / limits ---
ENABLE_TIER2_CODEGEN=false
MAX_SECTIONS=8
RATE_LIMIT_PER_MIN=10
SENTRY_DSN=
```

---

## 16. Frontend Design

### Layout

```
┌───────────────────────────────────────────────────────────────┐
│ Topic bar    [ How do transformers work? ]  [Level ▾] [Generate]│
├───────────────────────────────┬───────────────────────────────┤
│  THEORY (scrolls)             │  SCENE (sticky)               │
│  ## 2. Self-Attention         │  ┌─────────────────────────┐  │
│  Each token is projected [S1] │  │  3D / 2D interactive    │  │
│  ... KaTeX formulas ...       │  │  canvas                 │  │
│  [image + attribution]        │  └─────────────────────────┘  │
│  ◀ step 2/5 ▶  narration      │  [sliders] [reset] [fullscr.] │
├───────────────────────────────┴───────────────────────────────┤
│ Sources [S1][S2]...   │  Quiz  │  💬 Tutor chat (drawer)       │
└───────────────────────────────────────────────────────────────┘
```

### Key behaviors

- **Scroll-sync:** an `IntersectionObserver` activates the section in view and swaps the scene (crossfade).
- **Narration steps:** "Next" buttons advance both text highlight and scene action (camera move, highlight, param change).
- **Citations:** `[[S3]]` renders as a superscript; hover shows title, domain, accessed date; click opens the source.
- **Progressive loading:** skeleton cards fill as `section_ready` events arrive.
- **Performance:** dynamic-import each scene template; `dpr` capped at 2; `frameloop="demand"` for static scenes; dispose geometries on unmount.
- **Accessibility:** keyboard controls for scenes, alt text for images, text alternative for each scene (`narration_steps`), reduced-motion mode.
- **Chat-driven scenes:** the tutor's `scene_actions` are applied through the shared Zustand scene store.

### Adding a new template (3 steps)

1. Create `scenes/MyScene/` with `Component.tsx` + `schema.json` + `examples.json`.
2. Register it in `scenes/registry.ts` and `packages/schema/templates/`.
3. Add 2-3 few-shot examples; run `make test-templates` (validates examples against the schema and renders headlessly).

---

## 17. Citations, Images and Licensing

- Every source stores: URL, title, author, publisher, publish date, **accessed date**, content hash.
- Citation style in the UI: `[1] Author. "Title." Publisher, Year. URL (accessed DD Mon YYYY)`. Export to BibTeX/APA from the sources panel.
- **Images:** only Public Domain, CC0, CC-BY, CC-BY-SA, Unsplash license, or explicit open licenses. The DB rejects an image row without `license` and `attribution`.
- Quotation policy: summarize in the lesson's own words; quotes limited and always cited. The prompt forbids copying passages.
- `robots.txt` respected; per-domain rate limit; identifiable `User-Agent`.
- Show an **"AI-generated, verify with sources"** notice on every lesson, and a **"unverified"** badge on any claim without a source.

---

## 18. Security

| Area | Measure |
| --- | --- |
| Generated code (Tier 2) | AST blocklist, sandboxed iframe (`sandbox="allow-scripts"`, no `allow-same-origin`), strict CSP, no network, `postMessage` allowlist |
| Prompt injection from web pages | Treat fetched text as data: wrap in delimiters, instruct the model to ignore instructions inside sources, strip scripts/hidden text, never give the pipeline LLM tool access to secrets |
| SSRF in fetcher | Block private IP ranges and `localhost`/metadata endpoints; resolve DNS and re-check; limit redirects |
| Tunnel exposure | Bearer API key on the model server; rotate each session |
| Auth | Optional JWT (argon2 password hashing), HttpOnly cookies, CSRF protection for cookie flows |
| Abuse | Redis rate limit per IP/user, topic length cap, content moderation pass on the topic (reject harmful topics), job concurrency caps |
| Secrets | `.env` never committed; `gitleaks` in CI |
| Supply chain | Dependabot, `pip-audit`, `npm audit`, pinned versions |
| Data | Parameterized queries via SQLAlchemy; least-privilege DB user; HTTPS in production |

---

## 19. Testing and Quality

| Level | What | Tools |
| --- | --- | --- |
| Unit | Chunker, schema validators, router fallback, citation mapper | pytest |
| Contract | Lesson/Scene JSON vs schema; API vs OpenAPI | schemathesis |
| Pipeline | Full run with a **mock LLM** (recorded fixtures) and mocked search | pytest + respx |
| Template | Each scene renders without errors, examples validate | Playwright + Vitest |
| Tier 2 | Static check corpus (malicious samples must be blocked) | pytest |
| E2E | Topic → lesson → scene visible → chat answer | Playwright |
| LLM quality | Golden set of 30 topics scored for: citation coverage, faithfulness (LLM-as-judge against sources), schema pass rate, template appropriateness | custom eval script, Langfuse |
| Load | 50 concurrent lesson requests | k6 / Locust |

CI (`.github/workflows/ci.yml`): lint (ruff, eslint), type-check (mypy, tsc), unit + contract tests, build Docker images, e2e on a mock LLM.

**Key metrics to track:** schema pass rate, % sentences cited, time-to-first-section, total generation time, scene error rate, tutor answer groundedness.

---

## 20. Deployment and Scaling

### Stage 0: Single PC (the default)

`docker compose up`. Models on Kaggle, Ollama or an API.

### Stage 1: Single VPS (small public demo)

- Hetzner/DigitalOcean 4 vCPU / 8 GB, Docker Compose behind **Caddy** (automatic HTTPS).
- Move inference to a hosted endpoint (HF Inference Endpoints, a hosted API, or a rented GPU on RunPod/Modal).
- Cloudflare R2 for images; managed Postgres optional.

### Stage 2: Scalable cloud

```mermaid
flowchart TB
    CDN[CDN / Cloudflare] --> LB[Load Balancer / Ingress]
    LB --> WEB[Next.js x N]
    LB --> API[FastAPI x N]
    API --> PG[(Managed Postgres + pgvector<br/>read replica)]
    API --> RD[(Managed Redis)]
    RD --> WK[Workers x N<br/>autoscaled on queue depth]
    WK --> INF[Inference Pool<br/>vLLM on GPU nodes / hosted API]
    WK --> OBJ[(S3 / R2)]
    WK --> SRCH[Search API]
```

- **Kubernetes** manifests in `infra/k8s/`: Deployments for web/api/worker, HPA on CPU (API) and on Redis queue length via KEDA (workers), PodDisruptionBudgets.
- **GPU inference:** vLLM on a dedicated node pool (or serverless GPU such as Modal/RunPod), behind the same OpenAI-compatible interface, so only `models.yaml` changes.
- **DB scaling:** pgBouncer, read replica for lesson reads, HNSW index tuning (`m`, `ef_construction`), partition `chunks` by lesson when it exceeds \~50M rows.
- **Cache strategy:** lessons are shareable and deterministic enough to cache. Popular topics served from DB/CDN with zero LLM cost; semantic topic matching avoids regenerating near-duplicates.
- **Cost control:** per-user daily lesson quota, smaller model for outline/quiz and larger for theory, response caching for identical prompts.

### Scaling bottlenecks, in order

1. LLM throughput (add GPU replicas, use batching in vLLM, route easy steps to small models).
2. Web fetching (more workers, per-domain concurrency limits, cache pages for 7 days).
3. Embedding (move to a GPU or a dedicated embedding service).
4. Database (index tuning, replicas).

---

## 21. Cost Estimate

| Phase | Monthly cost |
| --- | --- |
| Local dev with Kaggle + SearXNG + local embeddings | **$0** (plus optional $5-20 API fallback) |
| Dev with a hosted LLM as primary | $20-100 |
| Small public demo (VPS + hosted inference) | $40-150 |
| Production, moderate traffic | $300+ (dominated by GPU/LLM) |

---

## 22. VS Code + GitHub Copilot Workflow

### Setup

- Extensions: GitHub Copilot, Copilot Chat, Python, Pylance, Ruff, ESLint, Prettier, Docker, REST Client, Mermaid Preview.
- Use **Agent mode** for multi-file scaffolding, **Chat** for explanations, and **Inline** for small edits.

### `.github/copilot-instructions.md` (commit this)

```markdown
# Project: VisualTutor
- Monorepo: apps/web (Next.js 14, TS, R3F), apps/api (FastAPI, Pydantic v2, SQLAlchemy 2 async).
- All LLM calls go through app/llm/router.py. Never call a provider SDK directly in pipeline code.
- Every LLM output must be validated against a Pydantic model or JSON schema from packages/schema.
- Scenes: Tier 1 templates are components in apps/web/components/scenes/*; LLM only outputs JSON params.
- Never use an image without license + attribution fields.
- Write async Python, type hints everywhere, pytest tests for each pipeline step with a mock LLM.
- Frontend: functional components, Tailwind, Zustand for scene state, no localStorage for lesson data.
- Security: treat fetched web text as untrusted; block private IPs in fetcher.
```

### Suggested prompts, in order

1. "Scaffold the monorepo per docs/architecture.md section 12 with Docker Compose from section 14."
2. "Create SQLAlchemy models and an Alembic migration from the SQL in section 7."
3. "Generate Pydantic models from packages/schema/lesson.schema.json."
4. "Implement `llm/router.py` with OpenAI-compatible provider, retries, fallback and circuit breaker."
5. "Implement `pipeline/research.py` with SearXNG, SSRF-safe fetch, trafilatura, chunking and embeddings."
6. "Build the `SplitLesson` page with scroll-sync and SSE section streaming."
7. "Build the `OrbitSystem` template with schema.json and examples.json."
8. "Write the pipeline integration test using a mock LLM."

---

## 23. Roadmap

| Phase | Duration (solo + Copilot) | Deliverable |
| --- | --- | --- |
| **0. Foundations** | Week 1 | Monorepo, Docker Compose, DB migrations, lesson schema, health endpoint |
| **1. Vertical slice** | Weeks 1-2 | Hard-coded lesson rendered in split view with 2 templates (orbit, function grapher) |
| **2. LLM + outline/theory** | Week 3 | Router, Kaggle bootstrap, outline + theory generation with mock-first tests |
| **3. Research + RAG + citations** | Week 4 | SearXNG, extraction, pgvector, citation markers, sources panel |
| **4. Scene selection** | Week 5 | Scene chooser with schema validation; 6-8 templates |
| **5. Images + licenses** | Week 6 | Wikimedia/OpenStax pipeline, CLIP relevance, attribution UI |
| **6. Tutor chat + quiz** | Week 7 | RAG chat, scene actions, quiz and progress |
| **7. Hardening** | Week 8 | Rate limits, SSRF protection, evals, CI, docs, demo seed lessons |
| **8. Tier 2 codegen** (optional) | Weeks 9-10 | Sandboxed generated scenes with validation loop |
| **9. Scale-out** | Later | K8s, hosted inference, auth, public lesson library |

### Ideas for later

Voice tutor (Whisper + TTS), AR/VR mode (WebXR), teacher dashboards, spaced repetition, multilingual lessons, community template marketplace, lesson export to PDF/slides, offline PWA.

---

## 24. Risks and Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| LLM hallucination | Wrong science | RAG-only writing, mandatory citations, "unverified" badge, faithfulness eval, golden set |
| Small open models write poor scene code | Broken visuals | Template-first design; Tier 2 behind a flag with validation loop |
| Kaggle session restarts | Downtime | Fallback providers, `waiting_for_model` state, one-click `bootstrap.py` |
| Copyright/licensing | Legal exposure | Open-license images only, store attribution, paraphrase text |
| Prompt injection via web pages | Pipeline manipulation | Delimiting, sanitization, no tool access during research, output validation |
| Long generation time | Poor UX | SSE streaming per section, caching, smaller models for easy steps |
| Scope creep | Never ships | Fixed 5-8 subjects at launch, strict roadmap |
| Cost growth | Budget | Quotas, caching, model tiering |

---

### Definition of Done for v1

- `git clone` → `cp .env.example .env` → `docker compose up` → working app in under 10 minutes on a fresh PC.
- A topic from each of 5 subjects (physics, chemistry, biology, math, CS) generates a cited lesson with a working interactive scene.
- Every factual paragraph has a citation; every image has a license.
- Tutor chat answers with sources and can drive the scene.
- Tests and CI green; README with screenshots and a 2-minute demo GIF.

*Licensing suggestion for the repo: MIT or Apache-2.0 for code; keep a `THIRD_PARTY_LICENSES.md` for models, datasets and assets.*