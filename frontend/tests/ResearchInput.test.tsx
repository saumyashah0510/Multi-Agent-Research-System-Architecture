// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ResearchInput from "../src/components/ResearchInput";
import PaperGrid from "../src/components/dashboard/paper-grid";
import SynthesisReportViewer, {
  formatReportAsMarkdown,
} from "../src/components/dashboard/SynthesisReportViewer";
import type { PaperSummary } from "../src/components/PaperSummaryCard";
import type { SynthesizedReview } from "../src/types";

const samplePapers: PaperSummary[] = [
  {
    id: "p-low",
    title: "Lower Relevance Paper",
    authors: "Bob",
    year: 2022,
    venue: "Workshop",
    abstract: "Abstract B",
    relevanceScore: 72,
    url: "https://arxiv.org/abs/2201.00001",
  },
  {
    id: "p-high",
    title: "Higher Relevance Paper",
    authors: "Alice",
    year: 2024,
    venue: "NeurIPS",
    abstract: "Abstract A",
    relevanceScore: 95,
    url: "https://arxiv.org/abs/2401.00002",
  },
];

const sampleReport: SynthesizedReview = {
  title: "Multi-Agent Synthesis",
  executive_summary: "Executive overview of multi-agent literature.",
  thematic_clusters: [
    {
      theme: "Orchestration",
      summary: "Graph-based state machines improve reliability.",
      citations: ["Alice 2024"],
    },
  ],
  methodology_matrix: [
    {
      method_name: "LangGraph",
      papers_used: ["Alice 2024"],
      strengths: ["Deterministic checkpoints"],
      limitations: ["Setup overhead"],
    },
  ],
  research_gaps: ["Cross-domain generalization remains limited."],
  conclusion: "Future work should benchmark latency.",
  references: [
    {
      title: "Higher Relevance Paper",
      authors: ["Alice"],
      year: 2024,
      url: "https://arxiv.org/abs/2401.00002",
      matched_passage: "State graphs reduce errors.",
    },
  ],
};

describe("ResearchInput, PaperGrid & SynthesisReportViewer", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("ResearchInput disables submit when empty or loading and submits trimmed query", () => {
    const onSearch = vi.fn();
    const { rerender } = render(<ResearchInput onSearch={onSearch} isLoading={false} />);

    const textarea = screen.getByLabelText("What do you want to research?");
    const submitBtn = screen.getByRole("button", { name: "Start Research" }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    fireEvent.change(textarea, { target: { value: "  Graph RAG  " } });
    expect(submitBtn.disabled).toBe(false);

    // Shift+Enter does not submit
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });
    expect(onSearch).not.toHaveBeenCalled();

    // Enter submits trimmed query
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: false });
    expect(onSearch).toHaveBeenCalledWith({
      query: "Graph RAG",
      max_papers: 10,
      citation_format: "APA",
    });

    // Disabled while loading
    rerender(<ResearchInput onSearch={onSearch} isLoading={true} initialQuery="Graph RAG" />);
    expect((screen.getByRole("button", { name: "Start Research" }) as HTMLButtonElement).disabled).toBe(true);

    // Active search renders query bubble
    rerender(<ResearchInput onSearch={onSearch} isSearchingActive={true} initialQuery="Graph RAG" />);
    expect(screen.getByText("Graph RAG")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start Research" })).toBeNull();
  });

  it("PaperGrid sorts by relevance, renders empty/error/success states, and handles actions", () => {
    const onToggleSelect = vi.fn();
    const onProceed = vi.fn();
    const onFindMore = vi.fn();

    const { rerender } = render(
      <PaperGrid
        papers={[]}
        selectedPaperIds={[]}
        onToggleSelect={onToggleSelect}
        onProceed={onProceed}
        onFindMore={onFindMore}
      />
    );
    expect(screen.getByText("No candidate papers found")).toBeTruthy();

    rerender(
      <PaperGrid
        papers={samplePapers}
        selectedPaperIds={["p-high"]}
        onToggleSelect={onToggleSelect}
        onProceed={onProceed}
        onFindMore={onFindMore}
        errorMessage="Rate limit hit (429)"
        successMessage="Loaded additional papers"
        topic="AI Safety"
      />
    );

    expect(screen.getByText("Approval Error")).toBeTruthy();
    expect(screen.getByText("Rate limit hit (429)")).toBeTruthy();
    expect(screen.getByText("Loaded additional papers")).toBeTruthy();

    // Higher relevance paper is sorted first
    const headings = screen.getAllByRole("heading", { level: 3 });
    expect(headings[0]?.textContent).toBe("Higher Relevance Paper");
    expect(headings[1]?.textContent).toBe("Lower Relevance Paper");

    fireEvent.click(screen.getByRole("checkbox", { name: "Select Lower Relevance Paper" }));
    expect(onToggleSelect).toHaveBeenCalledWith("p-low");

    fireEvent.click(screen.getByRole("button", { name: "Find More Papers" }));
    expect(onFindMore).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /Proceed with Selected Papers \(1\)/ }));
    expect(onProceed).toHaveBeenCalledTimes(1);

    // Disables action buttons while proceeding
    rerender(
      <PaperGrid
        papers={samplePapers}
        selectedPaperIds={["p-high"]}
        onToggleSelect={onToggleSelect}
        onProceed={onProceed}
        onFindMore={onFindMore}
        isProceeding={true}
      />
    );
    expect((screen.getByRole("button", { name: /Submitting Approval/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Find More Papers" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("SynthesisReportViewer renders stats, sections, jump navigation, and formats Markdown", () => {
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    render(<SynthesisReportViewer report={sampleReport} />);

    expect(screen.getByText("Papers analyzed")).toBeTruthy();
    expect(screen.getByText("Methodologies")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Research gaps" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Thematic clusters" })).toBeTruthy();
    expect(screen.getByText("Executive overview of multi-agent literature.")).toBeTruthy();
    expect(screen.getByText("1. Orchestration")).toBeTruthy();
    expect(screen.getByText("Cross-domain generalization remains limited.")).toBeTruthy();
    expect(screen.getByText("Future work should benchmark latency.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Gaps" }));
    expect(scrollIntoViewMock).toHaveBeenCalled();

    const md = formatReportAsMarkdown(sampleReport);
    expect(md).toContain("# Multi-Agent Synthesis");
    expect(md).toContain("| **LangGraph** | Alice 2024 | Deterministic checkpoints | Setup overhead |");
    expect(md).toContain("## References & Bibliography");
  });
});
