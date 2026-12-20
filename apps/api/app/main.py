from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware

from app.config import Settings
from app.model_client import ModelUnavailableError, OpenAICompatibleClient
from app.pipeline import (
    LessonGenerationError,
    ModelClient,
    ResearchProvider,
    generate_lesson,
)
from app.research import ResearchError, TavilySearch, WikipediaSearch
from app.schemas import Lesson, LessonRequest
from app.storage import LessonStore


def create_app(
    *,
    settings: Settings | None = None,
    model_client: ModelClient | None = None,
    research_provider: ResearchProvider | None = None,
    database_path: Path | None = None,
) -> FastAPI:
    app_settings = settings or Settings()
    app = FastAPI(title="AI Tutoring Agent API", version="0.1.0")
    app.state.settings = app_settings
    app.state.model_client = model_client or OpenAICompatibleClient(app_settings)
    tavily_api_key = app_settings.tavily_api_key.get_secret_value().strip()
    app.state.research_provider = research_provider or (
        TavilySearch(tavily_api_key) if tavily_api_key else WikipediaSearch()
    )
    app.state.search_provider = (
        "custom"
        if research_provider is not None
        else "tavily"
        if tavily_api_key
        else "wikipedia"
    )
    app.state.lesson_store = LessonStore(
        database_path or app_settings.visualtutor_database_path
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )

    @app.get("/api/v1/health")
    async def health(request: Request) -> dict[str, object]:
        configured = bool(
            request.app.state.settings.kaggle_llm_url.strip()
            and request.app.state.settings.kaggle_api_key.get_secret_value()
        )
        return {
            "api": "ok",
            "database": "ok",
            "model_configured": configured,
            "model": request.app.state.settings.kaggle_model,
            "search_provider": request.app.state.search_provider,
        }

    @app.get("/api/v1/lessons")
    async def list_lessons(
        request: Request,
        limit: Annotated[int, Query(ge=1, le=50)] = 10,
    ) -> list[dict[str, str]]:
        return request.app.state.lesson_store.list_recent(limit)

    @app.get("/api/v1/lessons/{lesson_id}", response_model=Lesson)
    async def get_lesson(lesson_id: str, request: Request) -> Lesson:
        lesson = request.app.state.lesson_store.get(lesson_id)
        if lesson is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Lesson not found.",
            )
        return lesson

    @app.post(
        "/api/v1/lessons",
        response_model=Lesson,
        status_code=status.HTTP_201_CREATED,
    )
    async def create_lesson(payload: LessonRequest, request: Request) -> Lesson:
        try:
            lesson = await generate_lesson(
                payload,
                request.app.state.research_provider,
                request.app.state.model_client,
            )
        except ModelUnavailableError as error:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=str(error),
            ) from error
        except ResearchError as error:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=str(error),
            ) from error
        except LessonGenerationError as error:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=str(error),
            ) from error

        request.app.state.lesson_store.save(lesson)
        return lesson

    return app


app = create_app()
