# AI Tutoring Agent

The project is beginning as a local-first learning app. The first working slice
connects a local web interface and FastAPI service to a model endpoint you run
in a Kaggle notebook. Lessons are researched from Wikipedia or, when configured,
Tavily web search; they are generated as validated JSON and stored locally in
SQLite. Visuals use application-owned templates; the model cannot return
executable scene code.

The design documents under [`AI Tutor/`](./AI%20Tutor/) describe the wider
planned product. Desktop installers, multi-provider routing, vector search,
streaming lessons, chat, quizzes, and the full scene catalog are not implemented
yet.

## Run locally

Requirements: Python 3.11+, Node.js 20+, and npm.

1. Copy `.env.example` to `.env`. Add the Kaggle endpoint and API key after
   starting the notebook described in [`services/kaggle/README.md`](./services/kaggle/README.md).
2. Start the API:

   ```bash
   cd apps/api
   python -m venv .venv
   source .venv/bin/activate       # Windows: .venv\Scripts\activate
   pip install -e ".[dev]"
   uvicorn app.main:app --reload --port 8000
   ```

3. In a second terminal, start the web app:

   ```bash
   cd apps/web
   npm install
   npm run dev
   ```

4. Open http://localhost:3000. API health and interactive docs are at
   http://localhost:8000/api/v1/health and http://localhost:8000/docs.

The API refuses lesson generation until a model endpoint is configured. Model
credentials stay in the local `.env` file and are never sent to the browser.
Topics and retrieved source excerpts are sent to the Kaggle model you configure;
completed lessons are stored locally in the SQLite database. Wikipedia search
works by default. To use broader web search, create a Tavily API key and set
`TAVILY_API_KEY` in the repository-root `.env`, then restart the API. The
[Tavily Search API](https://docs.tavily.com/documentation/api-reference/endpoint/search)
is selected automatically, and `/api/v1/health` reports the active provider.
Search provider credentials stay server-side, and retrieved source text is
treated as untrusted input.

## Validate

```bash
cd apps/api && pytest
cd ../web && npm run lint && npm run build
```
