# 11. Unimplemented Requirements & Future Scope

## Table of Contents
1. [Overview](#1-overview)
2. [Unimplemented Requirements](#2-unimplemented-requirements)

---

## 1. Overview

This document lists planned requirements and optimizations from early architectural blueprints that were **not implemented** in the current release, along with what is currently implemented instead.

---

## 2. Unimplemented Requirements

| ID | Planned Feature | Current Status | Implemented Alternative / Future Work |
| :--- | :--- | :--- | :--- |
| **UNIMP-01** | **Multi-Style Citation Formatter (APA, IEEE, MLA, Harvard, Chicago), BibTeX (`.bib`) Export & Standalone Citation Endpoint** | Not Implemented | Early blueprints proposed formatting references across 5 academic citation styles (APA, IEEE, MLA, Harvard, Chicago), exporting `.bib` BibTeX files, and exposing a standalone `GET /api/v1/reviews/{id}/citations?style=...` endpoint. Currently, the system exports formatted **PDF** reports via `GET /api/v1/reviews/{id}/export` (ReportLab + S3) and **Markdown** via the frontend `SynthesisReportViewer` (`formatReportAsMarkdown`), with references included inside the synthesized report. Adding multi-style citation formatting and `.bib` serialization remains future work. |
| **UNIMP-02** | **Side-by-Side In-App PDF Reader with Inline Citation Highlighting** | Not Implemented | Early Sprint 3 plans included an interactive split-screen PDF viewer that highlights the exact source passage when clicking an inline citation. Currently, PDFs are downloaded/cached in AWS S3, parsed into structured sections (`sections` JSON + `paper_chunks`), and verified by Agent 8, while users can open external paper/PDF links directly. An embedded PDF.js viewer with chunk-offset highlighting remains future work. |
| **UNIMP-03** | **Top-Level Query Expansion Caching in Redis** | Partially Implemented | Currently, Redis caches academic search results per **expanded sub-query** (`academic_search:v2:{sub_query}:{max_results}:{sources}` in `search_service.py`). However, Agent 1 (`query_expansion_node.py`) invokes Gemini without `temperature=0` and without caching `user_query -> sub_queries` in Redis. As a result, submitting the exact same top-level prompt twice can generate slightly different sub-queries and miss the Redis search cache. Caching Agent 1's expansion (bypassed on `find_more`) or setting `temperature=0` is planned future optimization. |
