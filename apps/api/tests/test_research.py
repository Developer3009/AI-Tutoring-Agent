import asyncio
import json

import httpx
import pytest

import app.research as research
from app.research import ResearchError, TavilySearch


def _mock_tavily_client(monkeypatch, status_code: int, payload: dict):
    requests = []
    transport = httpx.MockTransport(
        lambda request: (
            requests.append(request)
            or httpx.Response(status_code, json=payload)
        )
    )
    async_client = httpx.AsyncClient
    monkeypatch.setattr(
        research.httpx,
        "AsyncClient",
        lambda **kwargs: async_client(transport=transport, **kwargs),
    )
    return requests


def test_tavily_search_returns_web_results_and_sends_query(monkeypatch) -> None:
    requests = _mock_tavily_client(
        monkeypatch,
        200,
        {
            "results": [
                {
                    "title": "A useful source",
                    "url": "https://example.org/article",
                    "content": "Relevant source text.",
                },
                {
                    "title": "Unsafe link",
                    "url": "javascript:alert(1)",
                    "content": "Do not cite this.",
                },
            ]
        },
    )

    sources = asyncio.run(TavilySearch("test-key").search("wave motion"))

    assert len(requests) == 1
    body = json.loads(requests[0].content)
    assert body["api_key"] == "test-key"
    assert body["query"] == "wave motion"
    assert body["max_results"] == 4
    assert sources == [
        research.ResearchSource(
            marker="S1",
            title="A useful source",
            url="https://example.org/article",
            excerpt="Relevant source text.",
        )
    ]


def test_tavily_search_reports_invalid_api_key(monkeypatch) -> None:
    _mock_tavily_client(monkeypatch, 401, {"detail": "unauthorized"})

    with pytest.raises(ResearchError, match="TAVILY_API_KEY"):
        asyncio.run(TavilySearch("invalid-key").search("wave motion"))
