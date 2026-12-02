"""Tests for the academic paper search service."""

import httpx
import pytest
from app.services.search_service import (
    _reconstruct_openalex_abstract,
    _request_with_retries,
    _search_arxiv,
    search_academic_papers,
)


@pytest.mark.asyncio
async def test_search_empty_query():
    """Empty queries should return an empty list."""
    result = await search_academic_papers("")

    assert result == []


@pytest.mark.asyncio
async def test_search_uses_cached_results(monkeypatch):
    """Cached results should be returned without calling external APIs."""

    cached_results = [
        {
            "title": "Cached Paper",
            "authors": ["Test Author"],
            "abstract": "Cached abstract",
            "publication_date": "2026-01-01",
            "arxiv_id": "1234.5678",
            "doi": None,
            "pdf_url": "https://arxiv.org/pdf/1234.5678",
            "source": "arxiv",
        }
    ]

    async def fake_get_cached_query(key, as_json=False):
        return cached_results

    monkeypatch.setattr(
        "app.services.search_service.get_cached_query",
        fake_get_cached_query,
    )

    result = await search_academic_papers("machine learning")

    assert result == cached_results


@pytest.mark.asyncio
async def test_search_invalid_source():
    """Unknown sources should return an empty list."""

    result = await search_academic_papers(
        "machine learning",
        sources=["unknown"],
    )

    assert result == []


@pytest.mark.asyncio
async def test_request_with_retries_on_rate_limit(monkeypatch):
    """HTTP 429 should be retried before succeeding."""

    class FakeResponse:
        def __init__(self, status_code):
            self.status_code = status_code

        def raise_for_status(self):
            if self.status_code >= 400:
                raise httpx.HTTPStatusError(
                    "HTTP error",
                    request=httpx.Request(
                        "GET",
                        "https://example.com",
                    ),
                    response=httpx.Response(
                        self.status_code,
                    ),
                )

    responses = [
        FakeResponse(429),
        FakeResponse(200),
    ]

    async def fake_get(url, params=None):
        return responses.pop(0)

    async def fake_sleep(delay):
        pass

    class FakeClient:
        async def get(self, url, params=None):
            return await fake_get(url, params)

    monkeypatch.setattr(
        "app.services.search_service.asyncio.sleep",
        fake_sleep,
    )

    client = FakeClient()

    response = await _request_with_retries(
        client,
        "https://example.com",
        params={},
    )

    assert response.status_code == 200
    assert len(responses) == 0


def test_reconstruct_openalex_abstract():
    """OpenAlex inverted-index abstracts should reconstruct in word-position order."""
    inverted = {"Deep": [0], "learning": [1], "works": [2], "well.": [3]}
    assert _reconstruct_openalex_abstract(inverted) == "Deep learning works well."
    assert _reconstruct_openalex_abstract({}) == ""
    assert _reconstruct_openalex_abstract(None) == ""


@pytest.mark.asyncio
async def test_search_arxiv_falls_back_to_openalex_on_403(monkeypatch):
    """When export.arxiv.org returns 403, _search_arxiv should fall back to OpenAlex."""
    called_urls: list[str] = []

    class FakeClient:
        async def get(self, url, params=None, headers=None):
            called_urls.append(url)
            if "export.arxiv.org" in url:
                return httpx.Response(
                    403,
                    request=httpx.Request("GET", url),
                )
            return httpx.Response(
                200,
                request=httpx.Request("GET", url),
                json={
                    "results": [
                        {
                            "title": "Attention Is All You Need",
                            "publication_date": "2017-06-12",
                            "doi": "https://doi.org/10.48550/arXiv.1706.03762",
                            "ids": {"arxiv": "https://arxiv.org/abs/1706.03762"},
                            "primary_location": {"pdf_url": "https://arxiv.org/pdf/1706.03762"},
                            "abstract_inverted_index": {"The": [0], "dominant": [1], "model.": [2]},
                            "authorships": [{"author": {"display_name": "Ashish Vaswani"}}],
                        }
                    ]
                },
            )

    monkeypatch.setattr("app.services.search_service._last_arxiv_time", 0.0)
    results = await _search_arxiv(FakeClient(), "attention transformer", 5)

    assert len(called_urls) == 2
    assert "export.arxiv.org" in called_urls[0]
    assert "api.openalex.org" in called_urls[1]
    assert len(results) == 1
    assert results[0]["title"] == "Attention Is All You Need"
    assert results[0]["arxiv_id"] == "1706.03762"
    assert results[0]["doi"] == "10.48550/arXiv.1706.03762"
    assert results[0]["pdf_url"] == "https://arxiv.org/pdf/1706.03762"
    assert results[0]["abstract"] == "The dominant model."
    assert results[0]["authors"] == ["Ashish Vaswani"]
    assert results[0]["source"] == "arxiv"


@pytest.mark.asyncio
async def test_search_arxiv_raises_on_non_403_http_error(monkeypatch):
    """Non-403 HTTP errors (e.g. 500) should still raise rather than silently falling back."""

    async def fake_sleep(delay):
        pass

    class FakeClient:
        async def get(self, url, params=None, headers=None):
            return httpx.Response(500, request=httpx.Request("GET", url))

    monkeypatch.setattr("app.services.search_service.asyncio.sleep", fake_sleep)
    monkeypatch.setattr("app.services.search_service._last_arxiv_time", 0.0)

    with pytest.raises(httpx.HTTPStatusError):
        await _search_arxiv(FakeClient(), "deep learning", 5)
