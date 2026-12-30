# Class Diagrams

This document contains class diagrams visualizing database ORM models, Pydantic schemas, LangGraph multi-agent memory states, core backend infrastructure services, and RAG chat, knowledge graph & PDF export services.

## 📌 Table of Contents
1. [1. Database Models & Entity-Relationship Architecture](#1-database-models--entity-relationship-architecture)
2. [2. Pydantic API Schemas & Synthesis DTOs](#2-pydantic-api-schemas--synthesis-dtos)
3. [3. LangGraph Multi-Agent Architecture & Memory State](#3-langgraph-multi-agent-architecture--memory-state)
4. [4. Core Infrastructure Services Architecture](#4-core-infrastructure-services-architecture)
5. [5. RAG Chat, Citation Graph & Report Export Services](#5-rag-chat-citation-graph--report-export-services)

---

## 1. Database Models & Entity-Relationship Architecture

Class diagram depicting SQLAlchemy ORM database models, table column structures, foreign key constraints, and 1-to-N relationships.

```mermaid
classDiagram
    class User {
        +int id
        +str email
        +str full_name
        +str hashed_password
        +str oauth_provider
        +str oauth_id
        +datetime created_at
        +List~LiteratureReview~ reviews
    }

    class LiteratureReview {
        +int id
        +str user_query
        +ReviewStatus status
        +dict synthesized_review
        +int user_id
        +datetime created_at
        +User user
        +List~Paper~ papers
        +List~ReviewLog~ logs
    }

    class Paper {
        +int id
        +str title
        +dict authors
        +str abstract
        +int published_year
        +str arxiv_id
        +str doi
        +str pubmed_id
        +str pdf_url
        +dict sections
        +str source
        +float relevance_score
        +bool is_approved
        +int review_id
        +LiteratureReview review
        +List~PaperChunk~ chunks
    }

    class PaperChunk {
        +int id
        +int paper_id
        +int chunk_index
        +str section_name
        +str content
        +Vector384 embedding
        +datetime created_at
        +Paper paper
    }

    class ExecutionLog {
        +int id
        +str agent_name
        +str message
        +datetime timestamp
    }

    User "0..1" -- "*" LiteratureReview : owns
    LiteratureReview "1" -- "*" Paper : contains
    Paper "1" -- "*" PaperChunk : chunks into
```

| Class | Responsibility | Code reference (file path) |
|---|---|---|
| `User` | User account ORM model for authentication & ownership | [backend/app/models/user.py](../../backend/app/models/user.py#L19) |
| `LiteratureReview` | Session model storing research query & synthesis state | [backend/app/models/review.py](../../backend/app/models/review.py#L20) |
| `Paper` | Academic paper metadata & approval status | [backend/app/models/paper.py](../../backend/app/models/paper.py#L22) |
| `PaperChunk` | Text passage chunk & 384D pgvector embedding | [backend/app/models/chunk.py](../../backend/app/models/chunk.py#L16) |
| `ExecutionLog` | Agent execution audit trail & log model | [backend/app/models/log.py](../../backend/app/models/log.py#L15) |

---

## 2. Pydantic API Schemas & Synthesis DTOs

Class diagram depicting Pydantic data transfer objects (DTOs) used for API request validation, response serialization, and structured Gemini JSON synthesis.

```mermaid
classDiagram
    class ReviewCreateRequest {
        +str query
        +int max_papers
    }

    class PaperResponse {
        +str title
        +List~str~ authors
        +str abstract
        +str arxiv_id
        +float relevance_score
        +bool is_approved
    }

    class ReviewStatusResponse {
        +int id
        +str status
        +str user_query
        +SynthesizedReviewSchema synthesized_review
        +List~PaperResponse~ papers
    }

    class SynthesizedReviewSchema {
        +str executive_summary
        +List~ThematicCluster~ thematic_clusters
        +List~dict~ methodology_matrix
        +List~str~ research_gaps
        +List~dict~ verified_references
    }

    class ThematicCluster {
        +str cluster_name
        +List~str~ paper_ids
        +str synthesis_text
    }

    class ChatRequest {
        +str message
    }

    class ChatResponse {
        +str answer
        +List~dict~ sources
    }

    ReviewStatusResponse "1" -- "1" SynthesizedReviewSchema : contains
    SynthesizedReviewSchema "1" -- "*" ThematicCluster : groups
    ReviewStatusResponse "1" -- "*" PaperResponse : includes
```

| Class | Responsibility | Code reference (file path) |
|---|---|---|
| `ReviewCreateRequest` | Payload schema for initiating review tasks | [backend/app/schemas/review.py](../../backend/app/schemas/review.py) |
| `PaperResponse` | DTO schema for paper details & screening scores | [backend/app/schemas/paper.py](../../backend/app/schemas/paper.py) |
| `ReviewStatusResponse` | DTO schema for review session & synthesis status | [backend/app/api/v1/reviews.py](../../backend/app/api/v1/reviews.py) |
| `SynthesizedReviewSchema` | Pydantic JSON structure for Gemini synthesis report | [backend/app/agents/nodes/synthesis_node.py](../../backend/app/agents/nodes/synthesis_node.py) |
| `ThematicCluster` | Nested cluster schema grouping research themes | [backend/app/agents/nodes/synthesis_node.py](../../backend/app/agents/nodes/synthesis_node.py) |
| `ChatRequest` / `ChatResponse` | Request & grounded response DTOs for RAG chat | [backend/app/schemas/chat.py](../../backend/app/schemas/chat.py) |

---

## 3. LangGraph Multi-Agent Architecture & Memory State

Class diagram showing the 9 specialized AI agent nodes and their shared `AgentState` TypedDict graph memory structure.

```mermaid
classDiagram
    class AgentState {
        +str user_query
        +List~str~ target_domains
        +List~str~ search_queries
        +List~dict~ discovered_papers
        +List~dict~ screened_papers
        +str user_decision
        +List~dict~ approved_papers
        +dict extracted_pdf_contents
        +List~dict~ chunks
        +List~dict~ methodology_matrix
        +List~str~ research_gaps
        +List~dict~ verified_references
        +dict synthesized_review
    }

    class Agent1_QueryExpansion {
        +execute(state) dict
    }
    class Agent2_MultiSearch {
        +execute(state) dict
    }
    class Agent3_ScreeningFilter {
        +execute(state) dict
    }
    class Agent4_HumanInterrupt {
        +execute(state) dict
    }
    class Agent5_PDFExtractor {
        +execute(state) dict
    }
    class Agent6_VectorRAG {
        +execute(state) dict
    }
    class Agent7_GapAnalysis {
        +execute(state) dict
    }
    class Agent8_CitationVerifier {
        +execute(state) dict
    }
    class Agent9_SynthesisReport {
        +execute(state) dict
    }

    Agent1_QueryExpansion ..> AgentState : updates
    Agent2_MultiSearch ..> AgentState : updates
    Agent3_ScreeningFilter ..> AgentState : updates
    Agent4_HumanInterrupt ..> AgentState : updates
    Agent5_PDFExtractor ..> AgentState : updates
    Agent6_VectorRAG ..> AgentState : updates
    Agent7_GapAnalysis ..> AgentState : updates
    Agent8_CitationVerifier ..> AgentState : updates
    Agent9_SynthesisReport ..> AgentState : updates
```

| Class | Responsibility | Code reference (file path) |
|---|---|---|
| `AgentState` | Shared TypedDict memory passed across all graph nodes | [backend/app/agents/state.py](../../backend/app/agents/state.py#L7) |
| `Agent1_QueryExpansion` | Deconstructs topic query into sub-queries & classifies domain | [backend/app/agents/orchestrator.py](../../backend/app/agents/orchestrator.py) |
| `Agent2_MultiSearch` | Queries ArXiv, PubMed, OpenAlex & deduplicates papers | [backend/app/agents/nodes/search_node.py](../../backend/app/agents/nodes/search_node.py) |
| `Agent3_ScreeningFilter` | Scores paper abstract relevance via Gemini LLM (>= 0.6) | [backend/app/agents/nodes/screening_node.py](../../backend/app/agents/nodes/screening_node.py) |
| `Agent4_HumanInterrupt` | Pauses pipeline for human paper approval / find-more loop | [backend/app/agents/orchestrator.py](../../backend/app/agents/orchestrator.py) |
| `Agent5_PDFExtractor` | Downloads open-access PDFs & parses sections via PyPDF | [backend/app/services/pdf_service.py](../../backend/app/services/pdf_service.py#L185) |
| `Agent6_VectorRAG` | Chunks text (500 tokens) & generates 384D embeddings | [backend/app/services/vector_service.py](../../backend/app/services/vector_service.py#L140) |
| `Agent7_GapAnalysis` | Semantic search for experimental paradigms & gaps | [backend/app/agents/orchestrator.py](../../backend/app/agents/orchestrator.py) |
| `Agent8_CitationVerifier` | Cross-checks DOIs/PMIDs against OpenAlex & Crossref | [backend/app/agents/nodes/synthesis_node.py](../../backend/app/agents/nodes/synthesis_node.py) |
| `Agent9_SynthesisReport` | Synthesizes structured JSON literature review report | [backend/app/agents/nodes/synthesis_node.py](../../backend/app/agents/nodes/synthesis_node.py) |

---

## 4. Core Infrastructure Services Architecture

Class diagram illustrating backend infrastructure services including search clients, PDF parsing, pgvector storage, Redis Pub/Sub, WebSocket connection management, and JWT auth.

```mermaid
classDiagram
    class SearchService {
        +search_academic_papers(query, sources, max_results) List~dict~
        +_search_arxiv(client, query, limit) List~dict~
        +_search_pubmed(client, query, limit) List~dict~
        +_search_openalex(client, query, limit) List~dict~
        +_search_crossref(client, query, limit) List~dict~
        +_search_biorxiv(client, query, limit) List~dict~
    }

    class PDFService {
        +download_and_extract_pdf(pdf_url, cache_key) dict
        +get_pdf_from_s3(cache_key) Optional~bytes~
        +cache_pdf_to_s3(pdf_bytes, cache_key) Optional~str~
        +resolve_pmc_pdf_url(pmid) Optional~str~
        +resolve_unpaywall_pdf_url(doi) Optional~str~
        +resolve_biorxiv_pdf_url(doi) Optional~str~
        +_extract_pdf_text(pdf_bytes) str
        +_extract_html_text(html_str) str
        +_extract_sections(text) dict
    }

    class VectorService {
        +store_paper_chunks(paper_id, text) list
        +generate_embedding(text) List~float~
        +similarity_search(query_vec, limit) list
    }

    class RedisService {
        +ping() bool
        +publish_event(channel, payload) None
    }

    class RateLimiter {
        +check_rate_limit(key, max_requests, window_seconds) bool
    }

    class AuthService {
        +hash_password(password) str
        +verify_password(plain, hashed) bool
        +create_access_token(user_id) str
        +decode_access_token(token) dict
    }

    class OAuthService {
        +exchange_google_code(code) dict
        +exchange_github_code(code) dict
    }

    WebSocketManager ..> RedisService : subscribes to
    RateLimiter ..> RedisService : atomic Lua script
```

| Class | Responsibility | Code reference (file path) |
|---|---|---|
| `SearchService` | Multi-repository API search aggregator (ArXiv, PubMed, OpenAlex, Crossref, bioRxiv) | [backend/app/services/search_service.py](../../backend/app/services/search_service.py) |
| `PDFService` | Async PDF downloader, S3 cache & regex section extractor | [backend/app/services/pdf_service.py](../../backend/app/services/pdf_service.py) |
| `VectorService` | 500-token chunker & 384D sentence-transformer embedder | [backend/app/services/vector_service.py](../../backend/app/services/vector_service.py) |
| `RedisService` | Redis Pub/Sub event publisher & query cache client | [backend/app/services/redis_service.py](../../backend/app/services/redis_service.py) |
| `WebSocketManager` | Real-time WebSocket stream endpoint (`/api/v1/ws/reviews/{id}`) | [backend/app/api/v1/ws.py](../../backend/app/api/v1/ws.py) |
| `RateLimiter` | Atomic Redis Lua sliding-window rate limiter | [backend/app/core/rate_limit.py](../../backend/app/core/rate_limit.py) |
| `AuthService` / `OAuthService` | Bcrypt + JWT auth & Google/GitHub OAuth 2.0 exchange | [backend/app/services/auth_service.py](../../backend/app/services/auth_service.py) |

---

## 5. RAG Chat, Citation Graph & Report Export Services

Class diagram depicting the post-synthesis backend services for grounded RAG chat, D3 knowledge graph construction, ReportLab S3 PDF export, and agent audit logging.

```mermaid
classDiagram
    class ChatService {
        +answer_review_question(review_id, question, db) dict
    }

    class CitationGraphService {
        +build_graph(review_id, db) dict
    }

    class ExportService {
        +export_review_pdf(review_id, db) str
        +compile_pdf_bytes(review, papers) bytes
    }

    class AuditService {
        +record_review_event(review_id, step, message, db) None
        +get_review_audit_timeline(review_id, db) List~dict~
    }

    ChatService ..> VectorService : queries pgvector
    ExportService ..> PDFService : caches PDF in S3
```

| Class | Responsibility | Code reference (file path) |
|---|---|---|
| `ChatService` | Retrieves `pgvector` chunks & generates grounded RAG answers | [backend/app/services/chat_service.py](../../backend/app/services/chat_service.py) |
| `CitationGraphService` | Builds `thematic_similarity` & `co_authorship` graph payload (max 70 nodes) | [backend/app/services/graph_service.py](../../backend/app/services/graph_service.py) |
| `ExportService` | Generates ReportLab PDFs & serves presigned S3 URLs | [backend/app/services/export_service.py](../../backend/app/services/export_service.py) |
| `AuditService` | Records & queries bounded 9-agent transition timeline | [backend/app/services/audit_service.py](../../backend/app/services/audit_service.py) |

---
