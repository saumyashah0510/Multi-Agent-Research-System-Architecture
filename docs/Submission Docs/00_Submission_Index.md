# 00. Final Submission Documentation Index

## Table of Contents
1. [Project Overview](#1-project-overview)
2. [Submission Document Structure](#2-submission-document-structure)
3. [Technology Stack Summary](#3-technology-stack-summary)

---

## 1. Project Overview

**Scholaris** is an autonomous, human-in-the-loop multi-agent AI platform that automates deep academic literature reviews. It combines **LangGraph** (9-agent pipeline), **FastAPI**, **Neon PostgreSQL (`pgvector` + persistent LangGraph checkpointing)**, **Upstash Redis (caching, Pub/Sub streaming, Lua sliding-window rate limiting)**, **AWS S3**, and a **React / Vite** frontend with interactive **D3.js** Knowledge Graph visualization and **RAG Chat**.

---

## 2. Submission Document Structure

| Document | Title | Contents |
| :--- | :--- | :--- |
| **01** | [Requirements Specification, Use Cases & User Stories](01_Requirements_and_User_Stories.md) | `FR-01`–`FR-15`, `NFR-01`–`NFR-08`, Use Case Diagram, `UC-01`–`UC-08`, Sprint 1–3 User Stories (`US-01`–`US-13`), Traceability Matrix |
| **02** | [Sprint Details (Sprints 1, 2 & 3)](02_Sprint_Details.md) | Sprint-by-sprint deliverables with dedicated **Sequence Diagram** and **Class Diagram** for each of Sprints 1, 2, and 3 |
| **03** | [System Design (Combined Architecture)](03_System_Design.md) | Combined multi-tier architecture, REST & WebSocket API catalog, Neon ER diagram, AWS S3 layout, caching/rate-limiting/checkpointing/fallback mechanisms, Docker/Terraform/CI-CD |
| **04** | [Object Design](04_Object_Design.md) | ORM models, `AgentState`, `LazyPostgresSaver`, backend service/core classes, Pydantic DTOs, frontend context/hooks/components, and design patterns |
| **05** | [Unit Testing, White-Box Testing & Code Coverage](05_Unit_and_Whitebox_Testing.md) | Backend (`Pytest` + `pytest-cov`) and Frontend (`Vitest` + V8) unit, white-box, and code coverage reports |
| **06** | [System Testing (Black-Box & Acceptance)](06_System_Testing.md) | Playwright E2E acceptance journeys (`11/11`) and backend black-box equivalence, boundary, IDOR, SSRF & prompt-injection cases |
| **07** | [GUI Testing (Responsive & Accessibility)](07_GUI_Testing.md) | Playwright cross-viewport layout (`41/41` passed, `18` screenshots) and `@axe-core/playwright` WCAG 2.2 AA scans (`0` violations) |
| **08** | [Mutation Testing](08_Mutation_Testing.md) | Frontend `StrykerJS` (`67.76%` total / `70.39%` covered) and Backend `Cosmic Ray` (`98/98` jobs, `71.43%` killed) mutation reports |
| **09** | [Non-Functional Testing (Load, Performance & Security)](09_Non_Functional_Testing.md) | `Locust` load testing (`726` reqs, `0%` fail), `Google Lighthouse` performance (`88` Perf, `100` A11y), `OWASP ZAP`, `Bandit` SAST, `pip-audit` & `npm audit` |
| **10** | [Design Document (UML Diagrams)](10_Design_Diagrams.md) | Combined Class Diagram, End-to-End Sequence Diagram, Activity Diagram, and `ReviewStatus` State Machine Diagram |
| **11** | [Unimplemented Requirements & Future Scope](11_Unimplemented_Requirements.md) | Scope not implemented in this release (`UNIMP-01`–`UNIMP-03`: 5-style/BibTeX citation formatter, inline PDF citation highlighter, top-level query expansion caching) |

---

## 3. Technology Stack Summary

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 6, TypeScript, Tailwind CSS 4, D3.js, React Markdown + KaTeX |
| **Backend** | Python 3.11, FastAPI, Uvicorn, SQLAlchemy (AsyncPG), PyPDF, DefusedXML, ReportLab |
| **AI & RAG** | LangGraph, Google Gemini (`gemini-3.1-flash-lite`, `gemini-2.5-flash`), Groq Cloud fallback, `sentence-transformers` (`all-MiniLM-L6-v2` 384D) |
| **Database & Cache** | Neon PostgreSQL (`pgvector`, `langgraph-checkpoint-postgres` + `psycopg3`), Upstash Redis |
| **Cloud & DevOps** | AWS EC2, AWS S3, Terraform, Docker Compose, Nginx, GitHub Actions (`ruff`, `black`, `bandit`, `pytest`) |
