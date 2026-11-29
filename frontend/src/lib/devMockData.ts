/**
 * TEMPORARY DEVELOPMENT-ONLY LOCAL ACCESS & MOCK DATA
 *
 * Strictly gated behind `import.meta.env.DEV && import.meta.env.VITE_DEV_AUTH_BYPASS === "true"`.
 * In production builds (`vite build`), `import.meta.env.DEV` is statically `false`,
 * ensuring this bypass can never be activated outside local development.
 */

import type { PaperSummary } from "../components/PaperSummaryCard";
import type { ReviewHistoryItem, UserProfile } from "../types";

export function isDevAuthBypassEnabled(): boolean {
  return Boolean(import.meta.env.DEV && import.meta.env.VITE_DEV_AUTH_BYPASS === "true");
}

export const DEV_MOCK_USER: UserProfile = {
  id: 0,
  email: "reviewer@scholaris.local",
  name: "Local Reviewer",
  auth_provider: "local",
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
};

export const DEV_MOCK_REVIEWS: ReviewHistoryItem[] = [
  {
    id: "dev-preview-papers",
    query: "Autonomous Multi-Agent Orchestration for Systematic Literature Reviews",
    status: "awaiting_approval",
    paper_count: 4,
    created_at: new Date().toISOString(),
  },
  {
    id: "dev-preview-completed",
    query: "Retrieval-Augmented Generation with Verifiable Academic Citations",
    status: "completed",
    paper_count: 8,
    created_at: new Date(Date.now() - 86400000).toISOString(),
  },
];

export const DEV_MOCK_PAPERS: PaperSummary[] = [
  {
    id: "dev-paper-1",
    title: "Attention Is All You Need",
    authors: "Ashish Vaswani, Noam Shazeer, Niki Parmar et al.",
    year: 2017,
    venue: "NeurIPS",
    relevanceScore: 98,
    isSelected: true,
    url: "https://arxiv.org/abs/1706.03762",
    abstract:
      "The dominant sequence transduction models are based on complex recurrent or convolutional neural networks that include an encoder and a decoder. We propose a new simple network architecture, the Transformer, based solely on attention mechanisms.",
    screeningRationale:
      "Foundational transformer architecture directly underpinning modern multi-agent reasoning, cross-document retrieval, and long-context literature synthesis pipelines.",
  },
  {
    id: "dev-paper-2",
    title:
      "A Comprehensive Empirical Evaluation of Hierarchical Multi-Agent Orchestration Frameworks for Automated Cross-Disciplinary Systematic Literature Synthesis and Citation Verification",
    authors: "Elena Rostova, Marcus Chen, Priya Subramanian et al.",
    year: 2025,
    venue: "Journal of Autonomous Scientific Discovery & Knowledge Engineering",
    relevanceScore: 94,
    isSelected: true,
    url: "https://arxiv.org/abs/2401.00001",
    abstract:
      "We benchmark hierarchical multi-agent workflows across 1,200 peer-reviewed corpora, measuring recall in query expansion, hallucination reduction via human-in-the-loop checkpoints, and citation grounding accuracy.",
    screeningRationale:
      "Directly evaluates human-in-the-loop screening checkpoints, multi-agent coordination overhead, and citation verification metrics across large academic repositories.",
  },
  {
    id: "dev-paper-3",
    title: "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks",
    authors: "Patrick Lewis, Ethan Perez, Aleksandra Piktus et al.",
    year: 2020,
    venue: "NeurIPS",
    relevanceScore: 89,
    isSelected: false,
    url: "https://arxiv.org/abs/2005.11401",
    abstract:
      "We explore a general-purpose fine-tuning recipe for retrieval-augmented generation (RAG) combining pre-trained parametric and non-parametric memory for language generation.",
    screeningRationale:
      "Establishes the hybrid dense-vector retrieval and grounded generation paradigm used for verifiable evidence extraction in research synthesis.",
  },
  {
    id: "dev-paper-4",
    title:
      "Benchmarking Domain-Adaptive Vector Embeddings and Contradiction Detection Mechanisms in Dense Biomedical and Computer Science Literature Graphs",
    authors: "David Okafor, Hannah Lindqvist, Kenji Takahashi",
    year: 2024,
    venue: "Transactions on Computational Linguistics & Scientometrics",
    relevanceScore: 84,
    isSelected: false,
    url: "https://arxiv.org/abs/2311.00002",
    abstract:
      "This study investigates how dense embedding models handle conflicting empirical claims across multi-year longitudinal studies and citation networks.",
    screeningRationale:
      "Provides empirical evidence on contradiction detection and semantic clustering quality in automated literature reviews.",
  },
];
