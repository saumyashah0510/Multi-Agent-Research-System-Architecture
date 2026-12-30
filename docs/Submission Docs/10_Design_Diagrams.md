# 10. Design Document (UML Diagrams)

## Table of Contents
1. [Combined Class Diagram](#1-combined-class-diagram)
2. [End-to-End Sequence Diagram](#2-end-to-end-sequence-diagram)
3. [End-to-End Activity Diagram](#3-end-to-end-activity-diagram)
4. [Review Lifecycle State Diagram](#4-review-lifecycle-state-diagram)

---

## 1. Combined Class Diagram

Unified object relationships across domain models, LangGraph state/checkpointer, security/rate-limiting, and backend services:

```mermaid
classDiagram
    class User {
        +int id
        +str email
        +str hashed_password
        +str oauth_provider
        +bool is_active
    }

    class LiteratureReview {
        +int id
        +int user_id
        +str user_query
        +str status
        +dict synthesized_review
    }

    class Paper {
        +int id
        +int review_id
        +str title
        +str arxiv_id
        +str doi
        +dict sections
        +float relevance_score
        +bool is_approved
    }

    class PaperChunk {
        +int id
        +int paper_id
        +str section_name
        +str content
        +Vector embedding
    }

    class ReviewLog {
        +int id
        +int review_id
        +str agent_name
        +str status
        +str message
    }

    class AgentState {
        +str user_query
        +list search_queries
        +list discovered_papers
        +list screened_papers
        +list approved_papers
        +str user_decision
        +dict extracted_pdf_contents
        +dict synthesized_review
    }

    class PipelineOrchestrator {
        +build_literature_review_graph(checkpointer)
        +route_after_human_interval(state)
    }

    class LazyPostgresSaver {
        +aget_tuple(config)
        +aput(config, checkpoint, metadata, new_versions)
        +aput_writes(config, writes, task_id, task_path)
    }

    class AuthService {
        +register_user(db, payload)
        +authenticate_user(db, email, password)
    }

    class OAuthService {
        +exchange_google_code(code, redirect_uri)
        +exchange_github_code(code)
    }

    class RateLimiter {
        +int times
        +int seconds
        +__call__(request, response)
    }

    class SearchService {
        +search_academic_papers(query, max_results)
        -_search_arxiv_via_openalex(client, query)
    }

    class PDFService {
        +download_and_extract_pdf(paper)
        +cache_pdf_to_s3(key, data)
    }

    class VectorService {
        +store_paper_chunks(db, paper_id, sections)
        +similarity_search(db, review_id, query)
    }

    class AuditService {
        +record_review_event(db, review_id, agent_name, status)
        +get_review_audit_timeline(db, review_id)
    }

    class CitationGraphService {
        +build_citation_graph(db, review_id)
    }

    class ChatService {
        +answer_review_question(db, review, question)
    }

    class ExportService {
        +get_or_create_export_url(review)
    }

    User "1" --> "*" LiteratureReview : owns
    LiteratureReview "1" --> "*" Paper : contains
    LiteratureReview "1" --> "*" ReviewLog : logs
    Paper "1" --> "*" PaperChunk : chunks

    AuthService ..> User : manages
    OAuthService ..> User : links
    RateLimiter ..> PipelineOrchestrator : guards
    PipelineOrchestrator --> AgentState : mutates
    PipelineOrchestrator --> LazyPostgresSaver : checkpoints
    PipelineOrchestrator ..> SearchService : Agent 2
    PipelineOrchestrator ..> PDFService : Agent 5
    PipelineOrchestrator ..> VectorService : Agent 6
    AuditService ..> ReviewLog : writes
    CitationGraphService ..> Paper : builds graph
    ChatService ..> PaperChunk : queries RAG
    ExportService ..> LiteratureReview : exports PDF
```

---

## 2. End-to-End Sequence Diagram

Complete interaction across authentication, rate limiting, 9-agent execution, human approval, WebSocket streaming, Neon checkpoint retry, Knowledge Graph, RAG Chat, and PDF export:

```mermaid
sequenceDiagram
    autonumber
    actor User as Researcher
    participant UI as React UI
    participant API as FastAPI
    participant RL as RateLimiter
    participant Graph as LangGraph
    participant CP as Neon Checkpointer
    participant Redis as Upstash Redis
    participant S3 as AWS S3
    participant DB as Neon PostgreSQL

    User->>UI: Sign in (Email / Google / GitHub)
    UI->>API: POST /api/v1/auth/login or OAuth
    API-->>UI: JWT access_token

    User->>UI: Submit research query
    UI->>API: POST /api/v1/reviews/
    API->>RL: Check Lua sliding window
    API->>DB: Create LiteratureReview
    API->>Graph: Run Agents 1-3
    Graph->>Redis: Cache search & publish events
    Graph->>CP: Save state to checkpoints
    Graph-->>UI: WebSocket awaiting_user_input

    alt User clicks Find More
        User->>UI: Click Find More
        UI->>API: POST /reviews/id/approve
        API->>Graph: Resume decision=find_more
    else User approves papers
        User->>UI: Select papers & Continue
        UI->>API: POST /reviews/id/approve
        API->>Graph: Resume decision=continue
        Graph->>S3: Cache & extract PDFs
        Graph->>DB: Store 384D PaperChunk vectors
        Graph->>Graph: Gap, Verify & Synthesize
        Graph->>CP: Save final checkpoint
        Graph->>DB: Save synthesized_review
        Redis-->>UI: WebSocket completed
    end

    opt Pipeline Failed Mid-Run
        User->>UI: Click Retry on RetryBanner
        UI->>API: POST /reviews/id/retry
        API->>CP: aget_state(thread_id)
        API->>Graph: Resume from pending node
    end

    User->>UI: Explore Graph / Chat / Export
    UI->>API: GET /graph, POST /chat, GET /export
    API-->>UI: D3 Graph, RAG Answer, S3 PDF Redirect
```

---

## 3. End-to-End Activity Diagram

Workflow of the 9-agent pipeline, guardrails, fallbacks, and human-in-the-loop branching:

```mermaid
flowchart TD
    Start(["Submit Research Query"]) --> Guard["Enforce Input Guardrails"]
    Guard --> A1["Agent 1: Query Expansion"]
    A1 --> CacheCheck{"Redis Cache Hit?"}
    CacheCheck -->|Yes| A3["Agent 3: LLM Screening"]
    CacheCheck -->|No| A2["Agent 2: Search ArXiv/PubMed/Crossref"]
    A2 -->|ArXiv 403| OpenAlex["OpenAlex ArXiv Fallback"]
    OpenAlex --> A3
    A2 -->|Success| A3
    A3 --> A4["Agent 4: Human Interrupt"]
    A4 --> Decision{"User Decision"}
    Decision -->|find_more| A1
    Decision -->|continue| A5["Agent 5: PDF + S3 Cache"]
    A5 --> A6["Agent 6: 384D Vector RAG"]
    A6 --> A7["Agent 7: Gap Analysis"]
    A7 --> A8["Agent 8: Citation Verify"]
    A8 --> A9["Agent 9: Report Synthesis"]
    A9 --> Done(["Completed Review & Exports"])
```

---

## 4. Review Lifecycle State Diagram

State machine governing `ReviewStatus` transitions in `LiteratureReview`, including the `find_more` loop and checkpoint-backed `/retry` recovery:

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> query_expansion
    query_expansion --> paper_discovery
    paper_discovery --> screening
    screening --> awaiting_user_input

    awaiting_user_input --> query_expansion : find_more
    awaiting_user_input --> pdf_extraction : continue

    pdf_extraction --> vector_embedding
    vector_embedding --> gap_analysis
    gap_analysis --> citation_verification
    citation_verification --> report_synthesis
    report_synthesis --> completed
    completed --> [*]

    query_expansion --> failed : error
    paper_discovery --> failed : error
    screening --> failed : error
    pdf_extraction --> failed : error
    vector_embedding --> failed : error
    gap_analysis --> failed : error
    citation_verification --> failed : error
    report_synthesis --> failed : error

    failed --> awaiting_user_input : retry at human_interrupt
    failed --> pdf_extraction : retry from checkpoint
    failed --> vector_embedding : retry from checkpoint
    failed --> gap_analysis : retry from checkpoint
    failed --> citation_verification : retry from checkpoint
    failed --> report_synthesis : retry from checkpoint
```
