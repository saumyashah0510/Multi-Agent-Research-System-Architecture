"""Tests for the academic paper search service."""

import httpx
import pytest
from app.services.search_service import (
    _reconstruct_openalex_abstract,
    _request_with_retries,
    _search_arxiv,
    _search_crossref,
    _search_pubmed,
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


@pytest.mark.asyncio
async def test_search_arxiv_successful_xml_parsing(monkeypatch):
    """A successful Arxiv response should be parsed into paper dictionaries."""

    xml = b"""
    <feed xmlns="http://www.w3.org/2005/Atom"
          xmlns:arxiv="http://arxiv.org/schemas/atom">
        <entry>
            <id>https://arxiv.org/abs/2401.12345</id>
            <title>  A Great Research Paper  </title>
            <summary>This is a useful abstract.</summary>
            <published>2024-01-15T12:00:00Z</published>
            <author>
                <name>Researcher One</name>
            </author>
            <author>
                <name>Researcher Two</name>
            </author>
            <link title="pdf"
                  href="https://arxiv.org/pdf/2401.12345"/>
            <arxiv:doi>10.1234/example.doi</arxiv:doi>
        </entry>
    </feed>
    """

    async def fake_sleep(delay):
        pass

    class FakeClient:
        async def get(self, url, params=None, headers=None):
            return httpx.Response(
                200,
                content=xml,
                request=httpx.Request("GET", url),
            )

    monkeypatch.setattr(
        "app.services.search_service.asyncio.sleep",
        fake_sleep,
    )
    monkeypatch.setattr(
        "app.services.search_service._last_arxiv_time",
        0.0,
    )

    results = await _search_arxiv(
        FakeClient(),
        "research paper",
        5,
    )

    assert len(results) == 1
    paper = results[0]

    assert paper["title"] == "A Great Research Paper"
    assert paper["abstract"] == "This is a useful abstract."
    assert paper["publication_date"] == "2024-01-15T12:00:00Z"
    assert paper["arxiv_id"] == "2401.12345"
    assert paper["doi"] == "10.1234/example.doi"
    assert paper["pdf_url"] == "https://arxiv.org/pdf/2401.12345"
    assert paper["authors"] == ["Researcher One", "Researcher Two"]
    assert paper["source"] == "arxiv"


@pytest.mark.asyncio
async def test_search_pubmed_parses_search_and_article_results():
    """PubMed should search for IDs and parse fetched article metadata."""

    search_xml = b"""
    <eSearchResult>
        <IdList>
            <Id>123456</Id>
        </IdList>
    </eSearchResult>
    """

    fetch_xml = b"""
    <PubmedArticleSet>
        <PubmedArticle>
            <MedlineCitation>
                <PMID>123456</PMID>
                <Article>
                    <ArticleTitle>PubMed Research Paper</ArticleTitle>
                    <Abstract>
                        <AbstractText Label="BACKGROUND">
                            Background information.
                        </AbstractText>
                        <AbstractText>
                            Main research findings.
                        </AbstractText>
                    </Abstract>
                    <AuthorList>
                        <Author>
                            <ForeName>Alice</ForeName>
                            <LastName>Smith</LastName>
                        </Author>
                    </AuthorList>
                    <Journal>
                        <JournalIssue>
                            <PubDate>
                                <Year>2025</Year>
                                <Month>Jan</Month>
                                <Day>10</Day>
                            </PubDate>
                        </JournalIssue>
                    </Journal>
                </Article>
            </MedlineCitation>
            <PubmedData>
                <ArticleIdList>
                    <ArticleId IdType="doi">10.5555/pubmed.test</ArticleId>
                </ArticleIdList>
            </PubmedData>
        </PubmedArticle>
    </PubmedArticleSet>
    """

    class FakeClient:
        def __init__(self):
            self.calls = []

        async def get(self, url, params=None, headers=None):
            self.calls.append(url)

            if "esearch.fcgi" in url:
                return httpx.Response(
                    200,
                    content=search_xml,
                    request=httpx.Request("GET", url),
                )

            if "efetch.fcgi" in url:
                return httpx.Response(
                    200,
                    content=fetch_xml,
                    request=httpx.Request("GET", url),
                )

            raise AssertionError(f"Unexpected URL: {url}")

    client = FakeClient()

    results = await _search_pubmed(
        client,
        "machine learning",
        5,
    )

    assert len(client.calls) == 2
    assert len(results) == 1

    paper = results[0]
    assert paper["title"] == "PubMed Research Paper"
    assert "Background information." in paper["abstract"]
    assert "Main research findings." in paper["abstract"]
    assert paper["authors"] == ["Alice Smith"]
    assert paper["doi"] == "10.5555/pubmed.test"
    assert paper["source"] == "pubmed"
    assert paper["publication_date"].startswith("2025")


@pytest.mark.asyncio
async def test_search_pubmed_returns_empty_when_no_ids():
    """PubMed should not fetch articles if the search returns no IDs."""

    class FakeClient:
        def __init__(self):
            self.calls = 0

        async def get(self, url, params=None, headers=None):
            self.calls += 1
            return httpx.Response(
                200,
                content=b"<eSearchResult><IdList /></eSearchResult>",
                request=httpx.Request("GET", url),
            )

    client = FakeClient()

    results = await _search_pubmed(
        client,
        "no matching papers",
        5,
    )

    assert results == []
    assert client.calls == 1


@pytest.mark.asyncio
async def test_search_crossref_parses_paper_metadata():
    """Crossref should parse title, authors, DOI, date, and PDF link."""

    class FakeClient:
        async def get(self, url, params=None, headers=None):
            return httpx.Response(
                200,
                json={
                    "message": {
                        "items": [
                            {
                                "title": ["Crossref Research Paper"],
                                "author": [
                                    {
                                        "given": "Bob",
                                        "family": "Jones",
                                    }
                                ],
                                "DOI": "10.7777/crossref.test",
                                "published-online": {"date-parts": [[2024, 5, 20]]},
                                "link": [
                                    {
                                        "URL": "https://example.com/paper.pdf",
                                        "content-type": "application/pdf",
                                    }
                                ],
                                "abstract": "<jats:p>Crossref abstract.</jats:p>",
                            }
                        ]
                    }
                },
                request=httpx.Request("GET", url),
            )

    results = await _search_crossref(
        FakeClient(),
        "research paper",
        5,
    )

    assert len(results) == 1

    paper = results[0]
    assert paper["title"] == "Crossref Research Paper"
    assert paper["authors"] == ["Bob Jones"]
    assert paper["doi"] == "10.7777/crossref.test"
    assert paper["publication_date"] == "2024"
    assert paper["pdf_url"] == "https://example.com/paper.pdf"
    assert "Crossref abstract." in paper["abstract"]
    assert paper["source"] == "crossref"
