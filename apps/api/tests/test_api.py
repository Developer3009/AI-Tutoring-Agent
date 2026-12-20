import json

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.research import ResearchSource, TavilySearch, WikipediaSearch


def draft_json(
    citation: str = "[[S1]]", first_scene_template: str = "wave_sim"
) -> str:
    return json.dumps(
        {
            "summary": "A concise, source-grounded lesson.",
            "sections": [
                {
                    "position": 1,
                    "title": "Start with the idea",
                    "objective": "Understand the basic concept.",
                    "content_md": f"This is a supported explanation. {citation}",
                    "scene": {
                        "template": first_scene_template,
                        "params": {
                            "amplitude": 1.0,
                            "frequency": 1.5,
                            "phase": 0.0,
                            "label": "Example wave",
                        },
                    },
                    "narration_steps": [],
                },
                {
                    "position": 2,
                    "title": "Build on it",
                    "objective": "Connect the concept to evidence.",
                    "content_md": f"Here is another sourced explanation. {citation}",
                    "scene": {
                        "template": "concept_graph",
                        "params": {
                            "nodes": [
                                {"id": "idea", "label": "Main idea"},
                                {"id": "evidence", "label": "Evidence"},
                            ],
                            "edges": [
                                {
                                    "source": "idea",
                                    "target": "evidence",
                                    "label": "supported by",
                                }
                            ],
                        },
                    },
                    "narration_steps": [],
                },
            ],
        }
    )


class FakeResearch:
    async def search(self, topic: str) -> list[ResearchSource]:
        return [
            ResearchSource(
                marker="S1",
                title=f"Reliable source about {topic}",
                url="https://en.wikipedia.org/wiki/Example",
                excerpt="A source excerpt for testing citations.",
            )
        ]


class FakeModel:
    def __init__(self, responses: list[str] | None = None) -> None:
        self.responses = responses or [draft_json()]
        self.calls = 0

    async def complete_json(self, system_prompt: str, user_prompt: str) -> str:
        response = self.responses[min(self.calls, len(self.responses) - 1)]
        self.calls += 1
        return response


def make_client(tmp_path, model: FakeModel | None = None) -> TestClient:
    app = create_app(
        settings=Settings(
            kaggle_llm_url="https://example.trycloudflare.com",
            kaggle_api_key="not-a-real-secret",
        ),
        model_client=model or FakeModel(),
        research_provider=FakeResearch(),
        database_path=tmp_path / "lessons.sqlite3",
    )
    return TestClient(app)


def test_generation_persists_and_returns_validated_scene(tmp_path) -> None:
    with make_client(tmp_path) as client:
        response = client.post(
            "/api/v1/lessons",
            json={"topic": "Wave motion", "level": "school"},
        )

        assert response.status_code == 201
        lesson = response.json()
        assert lesson["sections"][0]["scene"]["template"] == "wave_sim"
        assert lesson["sources"][0]["marker"] == "S1"
        assert client.get(f"/api/v1/lessons/{lesson['id']}").json() == lesson
        assert client.get("/api/v1/lessons").json()[0]["id"] == lesson["id"]


def test_invalid_citation_is_retried_before_saving(tmp_path) -> None:
    model = FakeModel([draft_json("[[S99]]"), draft_json()])
    with make_client(tmp_path, model) as client:
        response = client.post(
            "/api/v1/lessons",
            json={"topic": "Wave motion", "level": "school"},
        )

        assert response.status_code == 201
        assert model.calls == 2
        assert len(client.get("/api/v1/lessons").json()) == 1


def test_single_bracket_citations_are_normalized_before_saving(tmp_path) -> None:
    with make_client(tmp_path, FakeModel([draft_json("[S1]")])) as client:
        response = client.post(
            "/api/v1/lessons",
            json={"topic": "Wave motion", "level": "school"},
        )

    assert response.status_code == 201
    assert (
        response.json()["sections"][0]["content_md"]
        == "This is a supported explanation. [[S1]]"
    )


def test_unsupported_scene_template_is_retried(tmp_path) -> None:
    model = FakeModel([draft_json(first_scene_template="run_custom_code"), draft_json()])
    with make_client(tmp_path, model) as client:
        response = client.post(
            "/api/v1/lessons",
            json={"topic": "Wave motion", "level": "school"},
        )

        assert response.status_code == 201
        assert model.calls == 2
        assert response.json()["sections"][0]["scene"]["template"] == "wave_sim"


def test_model_key_is_not_exposed_in_health_response(tmp_path) -> None:
    with make_client(tmp_path) as client:
        response = client.get("/api/v1/health")

        assert response.status_code == 200
        assert response.json()["model_configured"] is True
        assert "not-a-real-secret" not in response.text


def test_tavily_is_selected_when_api_key_is_configured(tmp_path) -> None:
    app = create_app(
        settings=Settings(
            kaggle_llm_url="https://example.trycloudflare.com",
            kaggle_api_key="not-a-real-secret",
            tavily_api_key="not-a-real-search-secret",
        ),
        model_client=FakeModel(),
        database_path=tmp_path / "lessons.sqlite3",
    )

    with TestClient(app) as client:
        response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json()["search_provider"] == "tavily"
    assert "not-a-real-search-secret" not in response.text
    assert isinstance(app.state.research_provider, TavilySearch)


def test_wikipedia_is_default_when_tavily_key_is_missing(tmp_path) -> None:
    app = create_app(
        settings=Settings(
            kaggle_llm_url="https://example.trycloudflare.com",
            kaggle_api_key="not-a-real-secret",
            tavily_api_key="",
        ),
        model_client=FakeModel(),
        database_path=tmp_path / "lessons.sqlite3",
    )

    assert app.state.search_provider == "wikipedia"
    assert isinstance(app.state.research_provider, WikipediaSearch)


def test_missing_model_configuration_returns_actionable_error(tmp_path) -> None:
    app = create_app(
        settings=Settings(kaggle_llm_url="", kaggle_api_key=""),
        research_provider=FakeResearch(),
        database_path=tmp_path / "lessons.sqlite3",
    )
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/lessons",
            json={"topic": "Wave motion", "level": "school"},
        )

        assert response.status_code == 503
        assert "KAGGLE_LLM_URL" in response.json()["detail"]


def test_unknown_lesson_returns_404(tmp_path) -> None:
    with make_client(tmp_path) as client:
        response = client.get("/api/v1/lessons/missing")

        assert response.status_code == 404

