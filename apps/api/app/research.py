from dataclasses import dataclass
from urllib.parse import quote, urlsplit

import httpx


class ResearchError(Exception):
    pass


@dataclass(frozen=True)
class ResearchSource:
    marker: str
    title: str
    url: str
    excerpt: str


class WikipediaSearch:
    endpoint = "https://en.wikipedia.org/w/api.php"

    async def search(self, topic: str) -> list[ResearchSource]:
        headers = {"User-Agent": "VisualTutor/0.1 (local educational research app)"}
        timeout = httpx.Timeout(15.0, connect=5.0)

        try:
            async with httpx.AsyncClient(
                headers=headers,
                timeout=timeout,
                follow_redirects=False,
                http2=True,
            ) as client:
                search_response = await client.get(
                    self.endpoint,
                    params={
                        "action": "query",
                        "list": "search",
                        "srsearch": topic,
                        "srlimit": 4,
                        "format": "json",
                        "utf8": 1,
                    },
                )
                search_response.raise_for_status()
                results = search_response.json()["query"]["search"]
                if not results:
                    raise ResearchError(
                        "Wikipedia found no sources for this topic. Try a more "
                        "specific or differently worded topic."
                    )

                page_ids = "|".join(str(result["pageid"]) for result in results)
                extract_response = await client.get(
                    self.endpoint,
                    params={
                        "action": "query",
                        "pageids": page_ids,
                        "prop": "extracts",
                        "explaintext": 1,
                        "exchars": 4200,
                        "format": "json",
                        "utf8": 1,
                    },
                )
                extract_response.raise_for_status()
                pages = extract_response.json()["query"]["pages"]
        except ResearchError:
            raise
        except httpx.HTTPStatusError as error:
            raise ResearchError(
                f"Wikipedia returned HTTP status {error.response.status_code}. "
                "Try again later."
            ) from error
        except httpx.RequestError as error:
            raise ResearchError(
                "Wikipedia research could not connect. Check your internet "
                "connection and try again."
            ) from error
        except (KeyError, TypeError, ValueError) as error:
            raise ResearchError(
                "Wikipedia returned an unexpected response. Try again later."
            ) from error

        sources: list[ResearchSource] = []
        for result in results:
            page = pages.get(str(result["pageid"]), {})
            excerpt = page.get("extract", "").strip()
            if not excerpt:
                continue
            title = result["title"]
            url = "https://en.wikipedia.org/wiki/" + quote(
                title.replace(" ", "_"), safe="()"
            )
            sources.append(
                ResearchSource(
                    marker=f"S{len(sources) + 1}",
                    title=title,
                    url=url,
                    excerpt=excerpt[:4200],
                )
            )

        if not sources:
            raise ResearchError(
                "Wikipedia returned search results but no readable source text."
            )
        return sources


class TavilySearch:
    endpoint = "https://api.tavily.com/search"

    def __init__(self, api_key: str) -> None:
        self.api_key = api_key

    async def search(self, topic: str) -> list[ResearchSource]:
        timeout = httpx.Timeout(20.0, connect=5.0)
        try:
            async with httpx.AsyncClient(timeout=timeout, http2=True) as client:
                response = await client.post(
                    self.endpoint,
                    json={
                        "api_key": self.api_key,
                        "query": topic,
                        "search_depth": "basic",
                        "max_results": 4,
                        "include_answer": False,
                        "include_raw_content": False,
                    },
                )
                if response.status_code in (401, 403):
                    raise ResearchError(
                        "Tavily authentication failed. Check TAVILY_API_KEY in .env."
                    )
                if response.status_code == 429:
                    raise ResearchError(
                        "Tavily search rate limit reached. Try again later."
                    )
                response.raise_for_status()
                payload = response.json()
        except ResearchError:
            raise
        except httpx.HTTPStatusError as error:
            raise ResearchError(
                f"Tavily search failed with HTTP status "
                f"{error.response.status_code}."
            ) from error
        except (httpx.HTTPError, ValueError) as error:
            raise ResearchError(
                "Tavily search request failed. Check your internet connection."
            ) from error

        if not isinstance(payload, dict) or not isinstance(
            payload.get("results"), list
        ):
            raise ResearchError("Tavily returned an unexpected search response.")

        sources: list[ResearchSource] = []
        for result in payload["results"]:
            if not isinstance(result, dict):
                continue
            title = result.get("title")
            url = result.get("url")
            excerpt = result.get("content")
            if (
                not isinstance(title, str)
                or not isinstance(url, str)
                or not isinstance(excerpt, str)
            ):
                continue
            title = title.strip()
            url = url.strip()
            excerpt = excerpt.strip()
            if not title or not url or not excerpt:
                continue
            try:
                parsed_url = urlsplit(url)
            except ValueError:
                continue
            if (
                parsed_url.scheme not in {"http", "https"}
                or not parsed_url.hostname
                or parsed_url.username
                or parsed_url.password
            ):
                continue
            sources.append(
                ResearchSource(
                    marker=f"S{len(sources) + 1}",
                    title=title[:300],
                    url=url,
                    excerpt=excerpt[:4200],
                )
            )

        if not sources:
            raise ResearchError(
                "Tavily found no readable sources for this topic. Try a more "
                "specific or differently worded topic."
            )
        return sources


def retrieve_relevant_sources(
    topic: str, sources: list[ResearchSource], limit: int = 4
) -> list[ResearchSource]:
    stop_words = {
        "about",
        "after",
        "also",
        "and",
        "are",
        "for",
        "from",
        "how",
        "into",
        "that",
        "the",
        "this",
        "what",
        "when",
        "where",
        "with",
    }
    query_terms = {
        term.lower()
        for term in topic.replace("-", " ").split()
        if len(term) > 2 and term.lower() not in stop_words
    }
    if not query_terms:
        return sources[:limit]

    ranked = sorted(
        sources,
        key=lambda source: (
            len(query_terms.intersection(source.title.lower().split())),
            sum(
                source.excerpt.lower().count(term)
                for term in query_terms
            ),
        ),
        reverse=True,
    )
    return ranked[:limit]
