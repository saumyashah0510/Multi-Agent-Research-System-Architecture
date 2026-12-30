import type {
  ChatResponse,
  CitationGraphResponse,
  ReviewHistoryItem,
  UserProfile,
} from "../types";

export const LOCAL_PREVIEW_SESSION_TOKEN = "local-preview-dev-session";

/**
 * Local-only development preview guard.
 * Activates ONLY when:
 * 1. Vite is running in development mode (import.meta.env.DEV === true; stripped in production builds)
 * 2. VITE_LOCAL_PREVIEW_MODE === "true"
 * 3. Browser hostname is strictly localhost or 127.0.0.1
 */
export function isLocalPreviewEnabled(): boolean {
  if (!import.meta.env.DEV) {
    return false;
  }
  if (import.meta.env.VITE_LOCAL_PREVIEW_MODE !== "true") {
    return false;
  }
  if (typeof window === "undefined" || !window.location) {
    return false;
  }
  const host = window.location.hostname;
  return host === "localhost" || host === "127.0.0.1";
}

export const LOCAL_PREVIEW_USER: UserProfile = {
  id: 0,
  email: "preview@localhost.local",
  name: "Local Preview Researcher",
  avatar_url: null,
  auth_provider: "local_preview",
  is_active: true,
  created_at: "2026-12-01T00:00:00Z",
};

export function getLocalPreviewPastReviews(): ReviewHistoryItem[] {
  return [
    {
      id: "42",
      query: "[Local Preview] Graph Neural Networks and Transformer Architectures in Citation Analysis",
      status: "completed",
      paper_count: 8,
      created_at: "2026-12-01T10:00:00Z",
    },
    {
      id: "41",
      query: "[Local Preview] Retrieval-Augmented Generation for Scientific Literature Reviews",
      status: "awaiting_approval",
      paper_count: 5,
      created_at: "2026-11-28T14:30:00Z",
    },
  ];
}

export function getLocalPreviewReviewStatus(reviewId: string) {
  if (String(reviewId) === "41") {
    return {
      review_id: 41,
      id: 41,
      user_query: "[Local Preview] Retrieval-Augmented Generation for Scientific Literature Reviews",
      status: "awaiting_user_input",
      current_step: "awaiting_user_input",
      created_at: "2026-11-28T14:30:00Z",
      synthesized_review: null,
      screened_papers: [
        {
          id: "101",
          paper_id: 101,
          title: "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks",
          authors: ["Patrick Lewis", "Ethan Perez", "Douwe Kiela"],
          published_year: 2020,
          year: 2020,
          abstract:
            "Large pre-trained language models have been shown to store factual knowledge in their parameters, but accessing and precisely manipulating knowledge remains limited. We explore a general-purpose fine-tuning recipe for retrieval-augmented generation (RAG).",
          relevance_score: 0.96,
          is_approved: true,
          arxiv_id: "2005.11401",
          url: "https://arxiv.org/abs/2005.11401",
          source: "arxiv",
        },
        {
          id: "102",
          paper_id: 102,
          title: "Dense Passage Retrieval for Open-Domain Question Answering",
          authors: ["Vladimir Karpukhin", "Barlas Oguz", "Sewon Min"],
          published_year: 2020,
          year: 2020,
          abstract:
            "Open-domain question answering relies on efficient passage retrieval to select candidate contexts. We show that retrieval can be practically implemented using dense representations alone.",
          relevance_score: 0.91,
          is_approved: true,
          arxiv_id: "2004.04906",
          url: "https://arxiv.org/abs/2004.04906",
          source: "arxiv",
        },
      ],
      papers: [],
    };
  }

  return {
    review_id: Number(reviewId) || 42,
    id: Number(reviewId) || 42,
    user_query: "[Local Preview] Graph Neural Networks and Transformer Architectures in Citation Analysis",
    status: "completed",
    current_step: "completed",
    created_at: "2026-12-01T10:00:00Z",
    synthesized_review: {
      title: "[Local Preview Mock Data] Literature Synthesis: Graph & Transformer Models",
      executive_summary:
        "This is local development preview data rendered because the backend API is unavailable or unauthenticated in local preview mode. Connect the FastAPI backend to inspect live review data.",
      thematic_clusters: [
        {
          theme: "Transformers & Self-Attention",
          description: "Foundational attention architectures and bidirectional pre-training.",
          citations: [
            "Attention Is All You Need",
            "BERT: Pre-training of Deep Bidirectional Transformers",
            "RoBERTa: A Robustly Optimized BERT Pretraining Approach",
          ],
        },
        {
          theme: "Graph Representation Learning",
          description: "Message passing and attention over citation networks.",
          citations: [
            "Graph Attention Networks",
            "Semi-Supervised Classification with Graph Convolutional Networks",
            "Inductive Representation Learning on Large Graphs",
          ],
        },
        {
          theme: "Retrieval-Augmented Synthesis",
          description: "Dense passage retrieval and grounded scientific generation.",
          citations: [
            "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks",
          ],
        },
      ],
      methodology_matrix: [
        {
          paper_title: "Attention Is All You Need",
          methodology: "Multi-head scaled dot-product self-attention encoder-decoder.",
          findings: "Eliminates recurrence while improving parallelization and translation BLEU.",
          limitations: ["Quadratic memory complexity with sequence length."],
        },
        {
          paper_title: "Graph Attention Networks",
          methodology: "Masked self-attentional layers over graph neighborhoods.",
          findings: "Assigns learnable importance weights to citing/cited neighbors.",
          limitations: ["Transductive memory overhead on dense graphs."],
        },
      ],
      research_gaps: [
        "[Local Preview] Limited cross-domain evaluation combining citation directionality with semantic retrieval.",
      ],
      conclusion:
        "Local preview session active. All UI routes, Citation Knowledge Graph, and Inspector interactions are available.",
      references: [
        {
          title: "Attention Is All You Need",
          authors: ["Ashish Vaswani", "Noam Shazeer"],
          year: 2017,
          url: "https://arxiv.org/abs/1706.03762",
        },
        {
          title: "Graph Attention Networks",
          authors: ["Petar Velickovic", "Guillem Cucurull"],
          year: 2018,
          url: "https://arxiv.org/abs/1710.10903",
        },
      ],
    },
    screened_papers: [
      {
        id: "1",
        paper_id: 1,
        title: "Attention Is All You Need",
        authors: ["Ashish Vaswani", "Noam Shazeer", "Niki Parmar"],
        published_year: 2017,
        year: 2017,
        abstract:
          "The dominant sequence transduction models are based on complex recurrent or convolutional neural networks. We propose a new simple network architecture, the Transformer, based solely on attention mechanisms.",
        relevance_score: 0.98,
        is_approved: true,
        arxiv_id: "1706.03762",
        url: "https://arxiv.org/abs/1706.03762",
        source: "arxiv",
      },
      {
        id: "2",
        paper_id: 2,
        title: "BERT: Pre-training of Deep Bidirectional Transformers",
        authors: ["Jacob Devlin", "Ming-Wei Chang", "Ashish Vaswani"],
        published_year: 2018,
        year: 2018,
        abstract:
          "We introduce a new language representation model called BERT, which stands for Bidirectional Encoder Representations from Transformers.",
        relevance_score: 0.95,
        is_approved: true,
        arxiv_id: "1810.04805",
        url: "https://arxiv.org/abs/1810.04805",
        source: "arxiv",
      },
      {
        id: "3",
        paper_id: 3,
        title: "RoBERTa: A Robustly Optimized BERT Pretraining Approach",
        authors: ["Yinhan Liu", "Myle Ott", "Naman Goyal"],
        published_year: 2019,
        year: 2019,
        abstract:
          "Language model pretraining has led to significant performance gains, but careful comparison between different approaches is challenging.",
        relevance_score: 0.91,
        is_approved: true,
        arxiv_id: "1907.11692",
        url: "https://arxiv.org/abs/1907.11692",
        source: "arxiv",
      },
      {
        id: "4",
        paper_id: 4,
        title: "Graph Attention Networks",
        authors: ["Petar Velickovic", "Guillem Cucurull", "Yoshua Bengio"],
        published_year: 2018,
        year: 2018,
        abstract:
          "We present graph attention networks (GATs), novel neural network architectures that operate on graph-structured data, leveraging masked self-attentional layers.",
        relevance_score: 0.94,
        is_approved: true,
        arxiv_id: "1710.10903",
        url: "https://arxiv.org/abs/1710.10903",
        source: "arxiv",
      },
      {
        id: "5",
        paper_id: 5,
        title: "Semi-Supervised Classification with Graph Convolutional Networks",
        authors: ["Thomas N. Kipf", "Max Welling"],
        published_year: 2017,
        year: 2017,
        abstract:
          "We present a scalable approach for semi-supervised learning on graph-structured data that is based on an efficient variant of convolutional neural networks.",
        relevance_score: 0.92,
        is_approved: true,
        arxiv_id: "1609.02907",
        url: "https://arxiv.org/abs/1609.02907",
        source: "arxiv",
      },
    ],
    papers: [
      {
        id: 1,
        title: "Attention Is All You Need",
        authors: ["Ashish Vaswani", "Noam Shazeer", "Niki Parmar"],
        published_year: 2017,
        relevance_score: 0.98,
        is_approved: true,
        arxiv_id: "1706.03762",
      },
      {
        id: 2,
        title: "BERT: Pre-training of Deep Bidirectional Transformers",
        authors: ["Jacob Devlin", "Ming-Wei Chang", "Ashish Vaswani"],
        published_year: 2018,
        relevance_score: 0.95,
        is_approved: true,
        arxiv_id: "1810.04805",
      },
    ],
  };
}

export function getLocalPreviewReviewGraph(reviewId: string): CitationGraphResponse {
  return {
    review_id: Number(reviewId) || 42,
    total_nodes: 8,
    total_links: 9,
    nodes: [
      {
        id: "paper_1",
        label: "Attention Is All You Need",
        type: "paper",
        year: 2017,
        authors: ["Ashish Vaswani", "Noam Shazeer", "Niki Parmar"],
        relevance_score: 0.98,
        cluster: "Transformers & Self-Attention",
        url: "https://arxiv.org/abs/1706.03762",
        citation_count: 95000,
      },
      {
        id: "paper_2",
        label: "BERT: Pre-training of Deep Bidirectional Transformers",
        type: "paper",
        year: 2018,
        authors: ["Jacob Devlin", "Ming-Wei Chang", "Ashish Vaswani"],
        relevance_score: 0.95,
        cluster: "Transformers & Self-Attention",
        url: "https://arxiv.org/abs/1810.04805",
        citation_count: 72000,
      },
      {
        id: "paper_3",
        label: "RoBERTa: A Robustly Optimized BERT Pretraining Approach",
        type: "paper",
        year: 2019,
        authors: ["Yinhan Liu", "Myle Ott", "Naman Goyal"],
        relevance_score: 0.91,
        cluster: "Transformers & Self-Attention",
        url: "https://arxiv.org/abs/1907.11692",
        citation_count: 25000,
      },
      {
        id: "paper_4",
        label: "Graph Attention Networks",
        type: "paper",
        year: 2018,
        authors: ["Petar Velickovic", "Guillem Cucurull", "Yoshua Bengio"],
        relevance_score: 0.94,
        cluster: "Graph Representation Learning",
        url: "https://arxiv.org/abs/1710.10903",
        citation_count: 28000,
      },
      {
        id: "paper_5",
        label: "Semi-Supervised Classification with Graph Convolutional Networks",
        type: "paper",
        year: 2017,
        authors: ["Thomas N. Kipf", "Max Welling"],
        relevance_score: 0.92,
        cluster: "Graph Representation Learning",
        url: "https://arxiv.org/abs/1609.02907",
        citation_count: 42000,
      },
      {
        id: "paper_6",
        label: "Inductive Representation Learning on Large Graphs",
        type: "paper",
        year: 2017,
        authors: ["William L. Hamilton", "Rex Ying", "Jure Leskovec"],
        relevance_score: 0.89,
        cluster: "Graph Representation Learning",
        url: "https://arxiv.org/abs/1706.02216",
        citation_count: 21000,
      },
      {
        id: "paper_7",
        label: "Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks",
        type: "paper",
        year: 2020,
        authors: ["Patrick Lewis", "Ethan Perez", "Douwe Kiela"],
        relevance_score: 0.93,
        cluster: "Retrieval-Augmented Synthesis",
        url: "https://arxiv.org/abs/2005.11401",
        citation_count: 14000,
      },
      {
        id: "paper_8",
        label: "Deep Residual Learning for Image Recognition",
        type: "paper",
        year: 2015,
        authors: ["Kaiming He", "Xiangyu Zhang", "Shaoqing Ren"],
        relevance_score: 0.78,
        cluster: "Computer Vision Baselines",
        url: "https://arxiv.org/abs/1512.03385",
        citation_count: 180000,
      },
    ],
    links: [
      { source: "paper_1", target: "paper_2", type: "thematic_similarity", weight: 0.85 },
      { source: "paper_1", target: "paper_2", type: "co_authorship", weight: 0.9 },
      { source: "paper_2", target: "paper_1", type: "direct_citation", weight: 1.0 },
      { source: "paper_3", target: "paper_2", type: "direct_citation", weight: 1.0 },
      { source: "paper_2", target: "paper_3", type: "thematic_similarity", weight: 0.85 },
      { source: "paper_4", target: "paper_5", type: "direct_citation", weight: 1.0 },
      { source: "paper_4", target: "paper_5", type: "thematic_similarity", weight: 0.85 },
      { source: "paper_5", target: "paper_6", type: "thematic_similarity", weight: 0.85 },
      { source: "paper_7", target: "paper_2", type: "direct_citation", weight: 1.0 },
    ],
  };
}

export function getLocalPreviewChatResponse(question: string): ChatResponse {
  return {
    answer: `[Local Preview Mock Data] You asked: "${question}". Connect the backend API to query live pgvector embeddings. In preview mode, grounded answers cite Attention Is All You Need (2017) and Graph Attention Networks (2018).`,
    citations: [
      {
        paper_id: 1,
        title: "Attention Is All You Need",
        section_name: "methods",
        chunk_index: 0,
        snippet: "Scaled dot-product attention computes weights over value vectors without recurrence.",
      },
    ],
  };
}
