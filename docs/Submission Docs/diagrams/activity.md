# Activity Diagrams

This document contains end-to-end activity diagrams visualizing control flow across the 9-agent research pipeline, human-in-the-loop paper approval, vector RAG indexing, citation verification, authentication/OAuth, and PDF export, RAG chat & citation graph workflows.

## 📌 Table of Contents
1. [1. End-to-End 9-Agent Pipeline Overview](#1-end-to-end-9-agent-pipeline-overview)
2. [2. Search Discovery & Abstract Screening Activity](#2-search-discovery--abstract-screening-activity)
3. [3. Human Approval & "Find More" Loop Activity](#3-human-approval--find-more-loop-activity)
4. [4. PDF Extraction & Vector RAG Indexing Activity](#4-pdf-extraction--vector-rag-indexing-activity)
5. [5. Citation Verification & Structured Report Synthesis Activity](#5-citation-verification--structured-report-synthesis-activity)
6. [6. User Authentication & OAuth 2.0 Session Security Activity](#6-user-authentication--oauth-20-session-security-activity)
7. [7. PDF Export, RAG Chat, Citation Graph & Retry Activity](#7-pdf-export-rag-chat-citation-graph--retry-activity)

---

## 1. End-to-End 9-Agent Pipeline Overview

High-level activity flowchart outlining the complete 9-agent execution graph from prompt submission to structured literature review dashboard rendering.

```mermaid
flowchart TD
    classDef startEnd fill:#2563eb,color:#fff,stroke:#1d4ed8,stroke-width:2px;
    classDef agentNode fill:#0284c7,color:#fff,stroke:#0369a1,stroke-width:2px;
    classDef humanNode fill:#d97706,color:#fff,stroke:#b45309,stroke-width:2px;
    classDef decisionNode fill:#4f46e5,color:#fff,stroke:#4338ca,stroke-width:2px;
    classDef dbNode fill:#059669,color:#fff,stroke:#047857,stroke-width:2px;

    Start([User Submits Query<br/>on /dashboard]):::startEnd --> InitState["0. Initialize AgentState<br/>Memory"]:::dbNode

    subgraph Stage1 ["Stage 1: Search & Screen"]
        InitState --> A1["1. Query Expansion &<br/>Domain Classifier"]:::agentNode
        A1 --> A2["2. Domain-Routed<br/>Search & Discovery"]:::agentNode
        A2 --> A3["3. Screening &<br/>Relevance Filter"]:::agentNode
    end

    A3 --> HumanPause

    subgraph Stage2 ["Stage 2: Human Approval"]
        HumanPause["4. Human-in-the-Loop<br/>Interrupt Node"]:::humanNode --> UserDecision{"User UI<br/>Action?"}:::decisionNode
    end

    UserDecision -->|Clicks 'Find More'| RouteMore["Set user_decision<br/>= 'find_more'"]:::dbNode
    RouteMore --> A1

    UserDecision -->|Clicks 'Approve & Continue'| RouteApprove["Set decision='continue'<br/>& approved_papers"]:::dbNode
    RouteApprove --> Redirect["POST /reviews/id/approve<br/>-> Go to /review/id"]:::startEnd

    subgraph Stage3 ["Stage 3: RAG & Synthesis"]
        Redirect --> A5["5. Full-Text PDF<br/>Downloader & Parser"]:::agentNode
        A5 --> A6["6. Vector Chunking &<br/>pgvector Embedding"]:::agentNode
        A6 --> A7["7. Methodology Matrix<br/>& Gap Analysis"]:::agentNode
        A7 --> A8["8. Anti-Hallucination<br/>Citation Verifier"]:::agentNode
        A8 --> A9["9. Synthesis & JSON<br/>Report Agent"]:::agentNode
    end

    A9 --> Finish([Render Review Dashboard<br/>on /review/id]):::startEnd
```

| Element | Meaning | Code Reference |
| :--- | :--- | :--- |
| `AgentState` | Shared TypedDict memory state | [backend/app/agents/state.py](../../backend/app/agents/state.py#L7) |
| `build_literature_review_graph()` | LangGraph graph builder | [backend/app/agents/orchestrator.py](../../backend/app/agents/orchestrator.py#L4) |
| `POST /api/v1/reviews/{id}/approve` | Approval transition endpoint | [backend/app/api/v1/reviews.py](../../backend/app/api/v1/reviews.py#L53) |

---

## 2. Search Discovery & Abstract Screening Activity

Detailed activity flowchart for Agents 1, 2, and 3 covering sub-query generation, multi-repository API search, deduplication, and LLM relevance filtering.

```mermaid
flowchart TD
    classDef process fill:#0284c7,color:#fff,stroke:#0369a1,stroke-width:2px;
    classDef decision fill:#4f46e5,color:#fff,stroke:#4338ca,stroke-width:2px;
    classDef store fill:#059669,color:#fff,stroke:#047857,stroke-width:2px;

    Start([Agent 1 Activated]) --> Deconstruct["Deconstruct topic into<br/>3-5 sub-queries"]:::process
    Deconstruct --> Classify["Classify domain:<br/>CS / Bio / General"]:::process
    Classify --> RouteDomain{"Query Domain<br/>Target?"}:::decision

    RouteDomain -->|CS / AI / Physics| SearchCS["Query ArXiv,<br/>OpenAlex & IEEE"]:::process
    RouteDomain -->|Bio / Medicine| SearchBio["Query PubMed,<br/>bioRxiv & Europe PMC"]:::process
    RouteDomain -->|Interdisciplinary| SearchGeneral["Query OpenAlex<br/>& Crossref"]:::process

    SearchCS --> Deduplicate["Deduplicate by DOI,<br/>ArXiv ID, or PMID"]:::process
    SearchBio --> Deduplicate
    SearchGeneral --> Deduplicate

    Deduplicate --> SaveDiscovered["Store candidates in<br/>discovered_papers"]:::store
    SaveDiscovered --> LLMScore["Score abstract relevance<br/>with Gemini LLM"]:::process

    LLMScore --> ScoreCheck{"Relevance Score<br/>>= 0.6?"}:::decision
    ScoreCheck -->|Yes| FullTextCheck{"Full-Text Open?<br/>arXiv / PMC /<br/>bioRxiv / Unpaywall"}:::decision
    ScoreCheck -->|No| Discard["Filter out<br/>off-topic paper"]:::process

    FullTextCheck -->|Yes: Open PDF/HTML| Retain["Mark has_full_text = true<br/>& retain paper"]:::process
    FullTextCheck -->|No: Paywalled| DiscardPaywalled["Skip paywalled abstract<br/>(Full-text required)"]:::process

    Retain --> SortScreened["Sort screened_papers<br/>by relevance"]:::store
    Discard --> CheckDone{"All candidates<br/>scored & checked?"}:::decision
    DiscardPaywalled --> CheckDone
    SortScreened --> CheckDone

    CheckDone -->|No| LLMScore
    CheckDone -->|Yes| PauseNode["Emit Checkpoint 3 &<br/>Pause at Checkpoint 4"]:::store
```

| Element | Meaning | Code Reference |
| :--- | :--- | :--- |
| `search_academic_papers()` | Multi-source API search wrapper | [backend/app/services/search_service.py](../../backend/app/services/search_service.py#L356) |
| `screening_node.py` | Gemini LLM abstract relevance scorer | [backend/app/agents/nodes/screening_node.py](../../backend/app/agents/nodes/screening_node.py) |
| `screened_papers` | Relevance-filtered paper array | [backend/app/agents/state.py](../../backend/app/agents/state.py#L14) |

---

## 3. Human Approval & "Find More" Loop Activity

Control flow activity diagram for Agent 4 human-in-the-loop interaction on the frontend `/research` page.

```mermaid
flowchart TD
    classDef ui fill:#d97706,color:#fff,stroke:#b45309,stroke-width:2px;
    classDef decision fill:#4f46e5,color:#fff,stroke:#4338ca,stroke-width:2px;
    classDef api fill:#0284c7,color:#fff,stroke:#0369a1,stroke-width:2px;
    classDef store fill:#059669,color:#fff,stroke:#047857,stroke-width:2px;

    Pause["Graph Paused at<br/>Checkpoint 4"] --> RenderUI["Render Paper Grid<br/>on /dashboard"]:::ui
    RenderUI --> UserInspects["User inspects cards &<br/>toggles checkboxes"]:::ui
    UserInspects --> ActionChoice{"User Button<br/>Click?"}:::decision

    ActionChoice -->|Find More Papers| SetFindMore["Set user_decision<br/>= 'find_more'"]:::store
    SetFindMore --> CallApproveAPI1["POST /reviews/id/approve"]:::api
    CallApproveAPI1 --> LoopBack["Resume Graph -> Loop<br/>Back to Agent 1"]:::api

    ActionChoice -->|Approve & Continue| CheckSelected{"Selected papers<br/>count > 0?"}:::decision
    CheckSelected -->|No| DisplayError["Show validation alert:<br/>Select at least 1 paper"]:::ui
    DisplayError --> UserInspects

    CheckSelected -->|Yes| SetContinue["Set decision='continue'<br/>& approved_paper_ids"]:::store
    SetContinue --> CallApproveAPI2["POST /reviews/id/approve"]:::api
    CallApproveAPI2 --> UpdateDB["UPDATE papers<br/>SET is_approved = true"]:::store
    UpdateDB --> Redirect["Redirect user browser<br/>to /review/id"]:::ui
    Redirect --> ResumeAgent5["Resume Graph -> Proceed<br/>to Agent 5"]:::api
```

| Element | Meaning | Code Reference |
| :--- | :--- | :--- |
| `PaperGrid` | Interactive paper selection grid | [frontend/src/components/dashboard/paper-grid.tsx](../../frontend/src/components/dashboard/paper-grid.tsx) |
| `submitHumanDecision()` | Frontend decision API submitter | [frontend/src/lib/api.ts](../../frontend/src/lib/api.ts#L34) |
| `approve_papers()` | Backend approval route handler | [backend/app/api/v1/reviews.py](../../backend/app/api/v1/reviews.py#L53) |

---

## 4. PDF Extraction & Vector RAG Indexing Activity

Activity diagram covering Agent 5 (multi-source PDF resolution, S3 caching & section extraction), Agent 6 (500-token chunking & 384D embedding generation into `pgvector`), and Agent 7 (Gap Analysis).

```mermaid
flowchart TD
    classDef process fill:#0284c7,color:#fff,stroke:#0369a1,stroke-width:2px;
    classDef decision fill:#4f46e5,color:#fff,stroke:#4338ca,stroke-width:2px;
    classDef db fill:#059669,color:#fff,stroke:#047857,stroke-width:2px;

    Start([Agent 5 Started]) --> FetchApproved["Fetch approved papers<br/>(semaphore = 5)"]:::db
    FetchApproved --> CheckS3{"Check AWS S3 Cache<br/>for paper key?"}:::decision

    CheckS3 -->|Hit: Valid Cached PDF| ExtractText["Extract text pages<br/>via PyPDF"]:::process
    CheckS3 -->|Miss / Uncached| MultiSourceResolver{"Resolve Paper Source &<br/>Open Access URL"}:::decision

    MultiSourceResolver -->|arXiv / bioRxiv| DirectStream["Build preprint stream<br/>arxiv.org / biorxiv.org"]:::process
    MultiSourceResolver -->|PubMed PMID| PMCResolver["PMID -> PMCID converter<br/>Fetch PMC PDF stream"]:::process
    MultiSourceResolver -->|Crossref / S2 DOI| UnpaywallResolver["Query Unpaywall API<br/>Locate open PDF URL"]:::process

    DirectStream --> DownloadPDF["Download via httpx<br/>(SSRF Protected)"]:::process
    PMCResolver --> DownloadPDF
    UnpaywallResolver --> DownloadPDF

    DownloadPDF --> ValidateHeader{"Valid PDF magic<br/>bytes header?"}:::decision
    ValidateHeader -->|Yes: Valid PDF stream| ExtractText
    ValidateHeader -->|No: Publisher HTML| HTMLExtractor["Parse HTML body via<br/>Trafilatura / BS4"]:::process

    ExtractText --> ExtractSections["Regex match sections:<br/>Intro, Methods, Results"]:::process
    HTMLExtractor --> ExtractSections

    ExtractSections --> CheckValidExtraction{"Extraction<br/>non-empty?"}:::decision
    CheckValidExtraction -->|Yes| CacheS3["Upload PDF stream<br/>to AWS S3 Cache"]:::db
    CheckValidExtraction -->|No: Parse failure| AbstractFallback["Safe fallback<br/>to abstract"]:::process

    CacheS3 --> SaveSections["Save sections in<br/>paper.sections & state"]:::db
    AbstractFallback --> SaveSections

    SaveSections --> Agent6(["Agent 6: Vector RAG"]):::process
    Agent6 --> ChunkText["Chunk text into<br/>500-token passages"]:::process
    ChunkText --> GenEmbeddings["Generate 384D vectors<br/>(sentence-transformers)"]:::process
    GenEmbeddings --> InsertVector["INSERT PaperChunk (384D)<br/>into pgvector"]:::db

    InsertVector --> Agent7(["Agent 7: Gap Analysis"]):::process
    Agent7 --> VectorSearch["pgvector cosine search<br/>for paradigms"]:::process
    VectorSearch --> MapMatrix["Construct Methodology<br/>Comparison Matrix"]:::process
    MapMatrix --> ExtractGaps["Isolate research gaps<br/>and limitations"]:::process
    ExtractGaps --> SaveGaps["Update methodology_matrix<br/>& research_gaps"]:::db
```

| Element | Meaning | Code Reference |
| :--- | :--- | :--- |
| `download_and_extract_pdf()` | Async PDF downloader & section parser | [backend/app/services/pdf_service.py](../../backend/app/services/pdf_service.py#L185) |
| `store_paper_chunks()` | Passage chunker & 384D embedding generator | [backend/app/services/vector_service.py](../../backend/app/services/vector_service.py#L140) |
| `PaperChunk` | `pgvector` database ORM model | [backend/app/models/chunk.py](../../backend/app/models/chunk.py#L28) |

---

## 5. Citation Verification & Structured Report Synthesis Activity

Activity diagram for Agent 8 anti-hallucination citation cross-referencing and Agent 9 structured Pydantic JSON synthesis.

```mermaid
flowchart TD
    classDef process fill:#0284c7,color:#fff,stroke:#0369a1,stroke-width:2px;
    classDef decision fill:#4f46e5,color:#fff,stroke:#4338ca,stroke-width:2px;
    classDef db fill:#059669,color:#fff,stroke:#047857,stroke-width:2px;

    Start([Agent 8 Activated]) --> CollectRefs["Collect DOIs, PMIDs &<br/>ArXiv IDs from draft"]:::process
    CollectRefs --> VerifyExternal["Cross-check IDs via<br/>OpenAlex & Crossref"]:::process
    VerifyExternal --> RefValid{"Citation valid &<br/>ground-truth confirmed?"}:::decision

    RefValid -->|Yes| AttachKey["Attach canonical URL &<br/>reference string"]:::process
    RefValid -->|No| CorrectRef["Flag ungrounded claim or<br/>fix reference metadata"]:::process

    AttachKey --> SaveRefs["Update state:<br/>verified_references"]:::db
    CorrectRef --> SaveRefs

    SaveRefs --> Agent9(["Agent 9: Synthesis Agent"]):::process
    Agent9 --> PreparePrompt["Assemble verified data,<br/>RAG & Pydantic schema"]:::process
    PreparePrompt --> CallGemini["Execute Gemini LLM with<br/>Pydantic JSON Mode"]:::process
    CallGemini --> ValidateJSON{"JSON matches required<br/>Pydantic schema?"}:::decision

    ValidateJSON -->|No| RetryLLM["Retry Gemini call with<br/>correction prompt"]:::process
    RetryLLM --> CallGemini

    ValidateJSON -->|Yes| SaveReview["UPDATE literature_reviews<br/>SET status='completed'"]:::db
    SaveReview --> PublishComplete["Publish final event:<br/>status='completed'"]:::db
    PublishComplete --> Finish([Render Review Dashboard<br/>on /review/id]):::process
```

| Element | Meaning | Code Reference |
| :--- | :--- | :--- |
| `synthesis_node.py` | Pydantic JSON literature review synthesizer | [backend/app/agents/nodes/synthesis_node.py](../../backend/app/agents/nodes/synthesis_node.py) |
| `literature_reviews` | Review storage database table | [backend/app/models/review.py](../../backend/app/models/review.py) |
| `redis_service.py` | Real-time event publisher | [backend/app/services/redis_service.py](../../backend/app/services/redis_service.py) |

---

## 6. User Authentication & OAuth 2.0 Session Security Activity

Control flow activity diagram detailing JWT registration/login, Google & GitHub OAuth 2.0 exchange, and protected API route authorization.

```mermaid
flowchart TD
    classDef ui fill:#d97706,color:#fff,stroke:#b45309,stroke-width:2px;
    classDef process fill:#0284c7,color:#fff,stroke:#0369a1,stroke-width:2px;
    classDef decision fill:#4f46e5,color:#fff,stroke:#4338ca,stroke-width:2px;
    classDef db fill:#059669,color:#fff,stroke:#047857,stroke-width:2px;

    Start([User Visits App]) --> AuthCheck{"JWT token in<br/>localStorage?"}:::decision

    AuthCheck -->|No| AuthMethod{"Auth<br/>Method?"}:::decision
    AuthCheck -->|Yes| ValidToken{"GET /api/v1/auth/me<br/>valid?"}:::decision

    ValidToken -->|No: 401| ClearSession["Clear invalid token &<br/>redirect to /login"]:::ui
    ValidToken -->|Yes: 200| ActiveUser["Attach Bearer token<br/>to API requests"]:::process

    AuthMethod -->|Email / Password| UserSignup["Submit /signup or<br/>/login form"]:::ui
    UserSignup --> AuthRoute["POST /auth/register<br/>or /login (bcrypt+JWT)"]:::process
    AuthMethod -->|Google / GitHub OAuth| OAuthCallback["OAuth redirect to<br/>/auth/callback?code=..."]:::ui
    OAuthCallback --> OAuthRoute["POST /api/v1/auth/google<br/>or /github"]:::process

    AuthRoute --> UpsertUser["Query / INSERT user<br/>in users table"]:::db
    OAuthRoute --> UpsertUser
    UpsertUser --> StoreLocal["Save JWT in storage &<br/>enter /dashboard"]:::ui

    ActiveUser --> AccessRoute["Access protected route<br/>GET /api/v1/reviews/"]:::process
    AccessRoute --> MiddlewareCheck["Decode JWT & verify<br/>user_id ownership (IDOR)"]:::process
    MiddlewareCheck --> DBQuery["Execute SQL query<br/>scoped to user_id"]:::db
    DBQuery --> RenderDashboard["Render user's personal<br/>reviews & workspace"]:::ui
```

| Element | Meaning | Code Reference |
| :--- | :--- | :--- |
| `users` | User authentication database model | [backend/app/models/user.py](../../backend/app/models/user.py) |
| `auth.py` | JWT & Google/GitHub OAuth endpoints | [backend/app/api/v1/auth.py](../../backend/app/api/v1/auth.py) |
| `AuthContext.tsx` | Frontend session & token provider | [frontend/src/context/AuthContext.tsx](../../frontend/src/context/AuthContext.tsx) |

---

## 7. PDF Export, RAG Chat, Citation Graph & Retry Activity

Activity diagram illustrating post-synthesis actions on `/review/:reviewId` and `/dashboard`: ReportLab S3-cached PDF export, `pgvector` RAG chat, D3.js knowledge graph, and mid-pipeline checkpoint retry.

```mermaid
flowchart TD
    classDef ui fill:#d97706,color:#fff,stroke:#b45309,stroke-width:2px;
    classDef process fill:#0284c7,color:#fff,stroke:#0369a1,stroke-width:2px;
    classDef decision fill:#4f46e5,color:#fff,stroke:#4338ca,stroke-width:2px;
    classDef db fill:#059669,color:#fff,stroke:#047857,stroke-width:2px;

    Start([User on /review/:reviewId<br/>or /dashboard]) --> ActionChoice{"Selected<br/>Action?"}:::decision

    ActionChoice -->|Export PDF| ExportAPI["GET /reviews/id/export"]:::process
    ExportAPI --> CheckS3{"PDF cached<br/>in AWS S3?"}:::decision
    CheckS3 -->|Yes| PresignedURL["Return S3 presigned<br/>download redirect"]:::db
    CheckS3 -->|No| BuildPDF["Compile ReportLab PDF &<br/>upload to S3"]:::process
    BuildPDF --> PresignedURL

    ActionChoice -->|Ask RAG Chat| ChatAPI["POST /reviews/id/chat"]:::process
    ChatAPI --> VectorSearch["Similarity search in<br/>pgvector paper_chunks"]:::db
    VectorSearch --> GenAnswer["Generate grounded answer<br/>(Gemini + Groq fallback)"]:::process
    GenAnswer --> RenderChat["Render Markdown/KaTeX<br/>answer + source chips"]:::ui

    ActionChoice -->|View Knowledge Graph| GraphAPI["GET /reviews/id/graph"]:::process
    GraphAPI --> BuildGraph["Compute similarity &<br/>co_authorship edges"]:::process
    BuildGraph --> RenderD3["Render interactive D3.js<br/>CitationKnowledgeGraph"]:::ui

    ActionChoice -->|Retry Failed Stage| RetryAPI["POST /reviews/id/retry"]:::process
    RetryAPI --> ResumeCP["Resume LangGraph from<br/>Postgres checkpoint"]:::db
```

| Element | Meaning | Code Reference |
| :--- | :--- | :--- |
| `export_service.py` | ReportLab PDF builder & S3 cache | [backend/app/services/export_service.py](../../backend/app/services/export_service.py) |
| `chat_service.py` | `pgvector` RAG chat service | [backend/app/services/chat_service.py](../../backend/app/services/chat_service.py) |
| `graph_service.py` | Citation Knowledge Graph builder | [backend/app/services/graph_service.py](../../backend/app/services/graph_service.py) |
