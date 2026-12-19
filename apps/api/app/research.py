from dataclasses import dataclass
from urllib.parse import quote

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
        except (httpx.HTTPError, KeyError, TypeError, ValueError) as error:
            raise ResearchError(
                "Wikipedia research failed. Check your internet connection and "
                "try again."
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
