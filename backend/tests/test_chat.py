"""Unit and integration tests for RAG Chat API endpoint."""

import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from app.db.session import get_db
from app.main import app
from app.services import chat_service
from fastapi.testclient import TestClient


@pytest.fixture
def mock_db_session():
    """Provide a mocked asynchronous database session."""
    return AsyncMock()


@pytest.fixture
def client(mock_db_session, mock_rate_limiters):
    """Provide a test client with database and rate limiters overridden."""

    async def override_get_db():
        yield mock_db_session

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.pop(get_db, None)


def make_context():
    """Create a sample RAG context."""
    return {
        "paper_id": 1,
        "section_name": "Methodology",
        "chunk_index": 0,
        "content": "The study uses a randomized controlled trial.",
    }


def mock_gemini(monkeypatch, responses, models=None, api_key="test-key"):
    """Mock the Gemini client and its async generate_content method."""

    mock_generate = AsyncMock(side_effect=responses)

    mock_client = SimpleNamespace(
        aio=SimpleNamespace(
            models=SimpleNamespace(
                generate_content=mock_generate,
            )
        )
    )

    monkeypatch.setattr(
        chat_service,
        "settings",
        SimpleNamespace(
            GEMINI_API_KEY=api_key,
            gemini_model_candidates=models or ["model-1"],
        ),
    )

    monkeypatch.setattr(
        chat_service.genai,
        "Client",
        lambda **kwargs: mock_client,
    )

    return mock_generate


def test_chat_invalid_review_returns_404(client, mock_db_session):
    """Verify chat returns 404 when the review does not exist."""

    mock_result = MagicMock()
    mock_result.scalar_one_or_none.return_value = None
    mock_db_session.execute.return_value = mock_result

    response = client.post(
        "/api/v1/reviews/999999/chat",
        json={"question": "What are the main findings?"},
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "Literature review not found"


def test_chat_empty_question_returns_422(client):
    """Verify an empty question is rejected by request validation."""

    response = client.post(
        "/api/v1/reviews/1/chat",
        json={"question": ""},
    )

    assert response.status_code == 422


def test_chat_valid_question_returns_answer_and_citations(
    client,
    mock_db_session,
    monkeypatch,
):
    """Verify a valid question returns a grounded answer and citations."""

    mock_result = MagicMock()
    mock_result.scalar_one_or_none.return_value = object()
    mock_db_session.execute.return_value = mock_result

    mock_chunks = [
        {
            "paper_id": 1,
            "section_name": "Methodology",
            "chunk_index": 0,
            "content": "The study uses a randomized controlled trial.",
            "similarity": 0.92,
            "distance": 0.08,
        }
    ]

    mock_similarity_search = AsyncMock(return_value=mock_chunks)

    mock_chat_service = AsyncMock(
        return_value={
            "answer": "The study uses a randomized controlled trial.",
            "citations": [
                {
                    "paper_id": 1,
                    "section_name": "Methodology",
                    "chunk_index": 0,
                    "snippet": "The study uses a randomized controlled trial.",
                }
            ],
        }
    )

    monkeypatch.setattr(
        "app.api.v1.reviews.similarity_search",
        mock_similarity_search,
    )

    monkeypatch.setattr(
        "app.api.v1.reviews.generate_rag_chat_response",
        mock_chat_service,
    )

    response = client.post(
        "/api/v1/reviews/1/chat",
        json={
            "question": "What methodology was used?",
            "history": [],
        },
    )

    assert response.status_code == 200

    data = response.json()

    assert data["answer"] == "The study uses a randomized controlled trial."
    assert len(data["citations"]) == 1
    assert data["citations"][0]["paper_id"] == 1
    assert data["citations"][0]["section_name"] == "Methodology"

    mock_similarity_search.assert_awaited_once_with(
        mock_db_session,
        query_text="What methodology was used?",
        review_id=1,
        top_k=4,
    )

    mock_chat_service.assert_awaited_once_with(
        "What methodology was used?",
        mock_chunks,
        [],
    )


@pytest.mark.asyncio
async def test_chat_service_empty_context(monkeypatch):
    """Empty retrieval should return without calling Gemini."""

    def fake_client(**kwargs):
        raise AssertionError("Gemini should not be called")

    monkeypatch.setattr(
        chat_service.genai,
        "Client",
        fake_client,
    )

    result = await chat_service.generate_rag_chat_response(
        question="What methodology was used?",
        contexts=[],
        history=[],
    )

    assert result["citations"] == []
    assert "No relevant information" in result["answer"]


@pytest.mark.asyncio
async def test_chat_service_missing_api_key(monkeypatch):
    """Missing Gemini API key should raise RuntimeError."""

    monkeypatch.setattr(
        chat_service,
        "settings",
        SimpleNamespace(
            GEMINI_API_KEY="",
            gemini_model_candidates=["model-1"],
        ),
    )

    with pytest.raises(RuntimeError, match="GEMINI_API_KEY"):
        await chat_service.generate_rag_chat_response(
            question="What methodology was used?",
            contexts=[make_context()],
            history=[],
        )


@pytest.mark.asyncio
async def test_chat_service_success(monkeypatch):
    """Valid Gemini response should return answer and citations."""

    response = SimpleNamespace(
        text=json.dumps(
            {
                "answer": "The study uses a randomized controlled trial.",
                "citation_indices": [1],
            }
        )
    )

    mock_generate = mock_gemini(
        monkeypatch,
        responses=[response],
    )

    result = await chat_service.generate_rag_chat_response(
        question="What methodology was used?",
        contexts=[make_context()],
        history=[],
    )

    assert result["answer"] == ("The study uses a randomized controlled trial.")

    assert result["citations"] == [
        {
            "paper_id": 1,
            "section_name": "Methodology",
            "chunk_index": 0,
            "snippet": "The study uses a randomized controlled trial.",
        }
    ]

    mock_generate.assert_awaited_once()


@pytest.mark.parametrize(
    "bad_response",
    [
        "",
        "not valid json",
        "[]",
    ],
)
@pytest.mark.asyncio
async def test_chat_service_invalid_response_fallback(
    monkeypatch,
    bad_response,
):
    """Invalid response from one model should fall back to another model."""

    bad = SimpleNamespace(text=bad_response)

    good = SimpleNamespace(
        text=json.dumps(
            {
                "answer": "A grounded answer.",
                "citation_indices": [1],
            }
        )
    )

    mock_generate = mock_gemini(
        monkeypatch,
        responses=[bad, good],
        models=["model-1", "model-2"],
    )

    result = await chat_service.generate_rag_chat_response(
        question="What methodology was used?",
        contexts=[make_context()],
        history=[],
    )

    assert result["answer"] == "A grounded answer."
    assert mock_generate.await_count == 2


@pytest.mark.asyncio
async def test_chat_service_all_models_fail(monkeypatch):
    """All Gemini models failing should raise RuntimeError."""

    mock_generate = mock_gemini(
        monkeypatch,
        responses=[
            RuntimeError("429 rate limit"),
            TimeoutError("Request timed out"),
        ],
        models=["model-1", "model-2"],
    )

    with pytest.raises(
        RuntimeError,
        match="All Gemini models failed",
    ):
        await chat_service.generate_rag_chat_response(
            question="What methodology was used?",
            contexts=[make_context()],
            history=[],
        )

    assert mock_generate.await_count == 2


@pytest.mark.parametrize(
    "answer",
    [
        None,
        "",
        "   ",
        123,
    ],
)
@pytest.mark.asyncio
async def test_chat_service_invalid_answer(
    monkeypatch,
    answer,
):
    """Invalid or empty answer should raise ValueError."""

    response = SimpleNamespace(
        text=json.dumps(
            {
                "answer": answer,
                "citation_indices": [],
            }
        )
    )

    mock_gemini(
        monkeypatch,
        responses=[response],
    )

    with pytest.raises(
        ValueError,
        match="Gemini returned an invalid answer",
    ):
        await chat_service.generate_rag_chat_response(
            question="What methodology was used?",
            contexts=[make_context()],
            history=[],
        )


@pytest.mark.asyncio
async def test_chat_service_filters_invalid_citations(monkeypatch):
    """Invalid and duplicate citation indices should be filtered."""

    response = SimpleNamespace(
        text=json.dumps(
            {
                "answer": "The study uses a randomized controlled trial.",
                "citation_indices": [
                    1,
                    1,
                    0,
                    99,
                    True,
                    "1",
                ],
            }
        )
    )

    mock_gemini(
        monkeypatch,
        responses=[response],
    )

    result = await chat_service.generate_rag_chat_response(
        question="What methodology was used?",
        contexts=[make_context()],
        history=[],
    )

    assert len(result["citations"]) == 1
    assert result["citations"][0]["paper_id"] == 1
