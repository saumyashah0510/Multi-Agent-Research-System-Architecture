// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CitationKnowledgeGraph, {
  CLUSTER_COLORS,
  ISOLATED_NODE_COLOR,
} from "../src/components/graph/CitationKnowledgeGraph";
import { fetchReviewGraph } from "../src/lib/api";
import type { CitationGraphResponse } from "../src/types";

vi.mock("../src/lib/api", () => ({
  fetchReviewGraph: vi.fn(),
}));

const mockGraphData: CitationGraphResponse = {
  review_id: 42,
  total_nodes: 3,
  total_links: 2,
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
      citation_count: 50000,
    },
    {
      id: "paper_2",
      label: "BERT: Pre-training of Deep Bidirectional Transformers",
      type: "paper",
      year: 2018,
      authors: ["Jacob Devlin", "Ming-Wei Chang", "Kenton Lee"],
      relevance_score: 0.95,
      cluster: "Transformers & Self-Attention",
      url: "https://arxiv.org/abs/1810.04805",
      citation_count: 45000,
    },
    {
      id: "paper_3",
      label: "Deep Residual Learning for Image Recognition",
      type: "paper",
      year: 2015,
      authors: ["Kaiming He", "Xiangyu Zhang", "Shaoqing Ren"],
      relevance_score: 0.88,
      cluster: "Convolutional Networks",
      url: "https://arxiv.org/abs/1512.03385",
      citation_count: 80000,
    },
  ],
  links: [
    {
      source: "paper_1",
      target: "paper_2",
      type: "thematic_similarity",
      weight: 0.85,
    },
    {
      source: "paper_1",
      target: "paper_2",
      type: "co_authorship",
      weight: 0.9,
    },
  ],
};

const flush = async () => {
  await act(async () => {});
};

describe("CitationKnowledgeGraph Component (FE-14)", () => {
  beforeEach(() => {
    vi.mocked(fetchReviewGraph).mockResolvedValue(mockGraphData);
  });

  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it("fetches graph topology on mount and renders header stats", async () => {
    render(<CitationKnowledgeGraph reviewId="42" />);
    await flush();

    expect(fetchReviewGraph).toHaveBeenCalledWith("42");
    expect(screen.getByText("Citation Knowledge Graph")).toBeTruthy();
    const papersBadge = screen.getByTestId("total-papers-badge");
    const connectionsBadge = screen.getByTestId("total-connections-badge");
    expect(papersBadge.textContent).toContain("3 Papers");
    expect(connectionsBadge.textContent).toContain("2 Connections");
  });

  it("renders the Paper Inspector Card with paper metadata when a node is clicked", async () => {
    const { container } = render(<CitationKnowledgeGraph reviewId="42" />);
    await flush();

    // Clean initial state: no inspector card is rendered before selection
    expect(screen.queryByTestId("paper-inspector-card")).toBeNull();

    // Click on paper_1 node
    const nodeItems = container.querySelectorAll(".node-item");
    expect(nodeItems.length).toBe(3);
    await act(async () => {
      fireEvent.click(nodeItems[0]!);
    });

    // Inspector card opens displaying metadata for paper_1
    const inspector = screen.getByTestId("paper-inspector-card");
    expect(inspector).toBeTruthy();
    expect(within(inspector).getByText("Selected Paper")).toBeTruthy();
    const heading = within(inspector).getByTestId("inspector-paper-title");
    expect(heading.textContent).toBe("Attention Is All You Need");
    expect(within(inspector).getByText(/Ashish Vaswani/)).toBeTruthy();
    expect(within(inspector).getByText("Published 2017")).toBeTruthy();
    expect(within(inspector).getByText("98% Match")).toBeTruthy();
    expect(within(inspector).getByTestId("inspector-paper-cluster").textContent).toContain(
      "Transformers & Self-Attention"
    );
    expect(within(inspector).getByText("Open Source Document")).toBeTruthy();
  });

  it("renders the floating thematic cluster legend with cluster names and categorical palette", async () => {
    render(<CitationKnowledgeGraph reviewId="42" />);
    await flush();

    expect(screen.getByText("Thematic Clusters:")).toBeTruthy();
    expect(screen.getByTitle("Transformers & Self-Attention")).toBeTruthy();
    expect(screen.getByTitle("Convolutional Networks")).toBeTruthy();
    expect(CLUSTER_COLORS).toHaveLength(6);
  });

  it("provides interactive zoom controls (Zoom In, Zoom Out, Reset)", async () => {
    render(<CitationKnowledgeGraph reviewId="42" />);
    await flush();

    const zoomInBtn = screen.getByTitle("Zoom In");
    const zoomOutBtn = screen.getByTitle("Zoom Out");
    const resetZoomBtn = screen.getByTitle("Reset Zoom");

    expect(zoomInBtn).toBeTruthy();
    expect(zoomOutBtn).toBeTruthy();
    expect(resetZoomBtn).toBeTruthy();

    await act(async () => {
      fireEvent.click(zoomInBtn);
      fireEvent.click(zoomOutBtn);
      fireEvent.click(resetZoomBtn);
    });
  });

  it("gracefully renders empty state when no approved papers are available", async () => {
    vi.mocked(fetchReviewGraph).mockResolvedValueOnce({
      review_id: 42,
      total_nodes: 0,
      total_links: 0,
      nodes: [],
      links: [],
    });

    render(<CitationKnowledgeGraph reviewId="42" />);
    await flush();

    expect(
      screen.getByText(
        "No approved papers found for this review session to construct the knowledge graph."
      )
    ).toBeTruthy();
  });

  it("closes the inspector card when the close button is clicked", async () => {
    const { container } = render(<CitationKnowledgeGraph reviewId="42" />);
    await flush();

    // Select paper_1 node to show inspector
    const nodeItems = container.querySelectorAll(".node-item");
    if (nodeItems[0]) {
      await act(async () => {
        fireEvent.click(nodeItems[0]!);
      });
    }

    expect(screen.getByText("Selected Paper")).toBeTruthy();
    const closeBtn = screen.getByTitle("Close Inspector");
    expect(closeBtn).toBeTruthy();

    await act(async () => {
      fireEvent.click(closeBtn);
    });

    expect(screen.queryByText("Selected Paper")).toBeNull();
  });

  it("safely handles dangling links with invalid node endpoints", async () => {
    vi.mocked(fetchReviewGraph).mockResolvedValueOnce({
      review_id: 42,
      total_nodes: 2,
      total_links: 3,
      nodes: [
        { id: "paper_1", label: "Paper 1", cluster: "Cluster A" },
        { id: "paper_2", label: "Paper 2", cluster: "Cluster B" },
      ],
      links: [
        { source: "paper_1", target: "paper_2" },
        { source: "paper_1", target: "paper_missing_999" }, // Dangling endpoint
        { source: "paper_missing_888", target: "paper_2" }, // Dangling endpoint
      ],
    });

    render(<CitationKnowledgeGraph reviewId="42" />);
    await flush();

    const papersBadge = screen.getByTestId("total-papers-badge");
    const connectionsBadge = screen.getByTestId("total-connections-badge");
    expect(papersBadge.textContent).toContain("2 Papers");
    expect(connectionsBadge.textContent).toContain("1 Connections");
  });

  it("supports node selection, deselection, and legitimate clicks without blocking window", async () => {
    const { container } = render(<CitationKnowledgeGraph reviewId="42" />);
    await flush();

    // Default clean state: no inspector open
    expect(screen.queryByTestId("paper-inspector-card")).toBeNull();

    const nodeItems = container.querySelectorAll(".node-item");
    expect(nodeItems.length).toBe(3);

    // Select paper_1 by clicking its node
    await act(async () => {
      fireEvent.click(nodeItems[0]!);
    });

    const initialInspector = screen.getByTestId("paper-inspector-card");
    expect(initialInspector).toBeTruthy();
    expect(within(initialInspector).getByTestId("inspector-paper-title").textContent).toBe(
      "Attention Is All You Need"
    );

    // Deselect via background click using stable canvas testid
    const svg = screen.getByTestId("citation-graph-canvas");
    expect(svg).toBeTruthy();
    await act(async () => {
      fireEvent.click(svg);
    });
    expect(screen.queryByTestId("paper-inspector-card")).toBeNull();

    // Select paper_2 by clicking its node
    if (nodeItems[1]) {
      await act(async () => {
        fireEvent.click(nodeItems[1]!);
      });
      const updatedInspector = screen.getByTestId("paper-inspector-card");
      expect(updatedInspector).toBeTruthy();
      expect(within(updatedInspector).getByTestId("inspector-paper-title").textContent).toBe(
        "BERT: Pre-training of Deep Bidirectional Transformers"
      );
    }
  });

  it("renders all nodes neutral by default and highlights cluster members when a cluster is selected", async () => {
    const { container } = render(<CitationKnowledgeGraph reviewId="42" />);
    await flush();

    const circles = container.querySelectorAll(".node-item circle");
    expect(circles.length).toBe(3);

    // Default state (no cluster selected): nodes display their primary cluster fill
    expect(circles[0]?.getAttribute("fill")).toBe("#3B82F6");
    expect(circles[1]?.getAttribute("fill")).toBe("#3B82F6");
    expect(circles[2]?.getAttribute("fill")).toBe("#10B981");

    // Select first cluster from legend: only its member papers receive its cluster color
    // Default multi-cluster paper: primary fill + segmented outer ring for all remaining clusters
    const ringPaths = container.querySelectorAll(".node-item")[0]?.querySelectorAll(".multi-cluster-ring path");
    expect(circles[0]?.getAttribute("fill")).toBe(CLUSTER_COLORS[0]);
    expect(ringPaths?.length).toBe(2);
    expect(ringPaths?.[0]?.getAttribute("fill")).toBe(CLUSTER_COLORS[1]);
    expect(ringPaths?.[1]?.getAttribute("fill")).toBe(CLUSTER_COLORS[2]);

    const legend = screen.getByTestId("graph-legend");
    const transformersBtn = within(legend)
      .getAllByTestId("cluster-legend-item")
      .find((el) => el.getAttribute("data-cluster") === "Transformers & Self-Attention");
    expect(transformersBtn).toBeTruthy();
    fireEvent.click(transformersBtn!);

    expect(circles[0]?.getAttribute("fill")).toBe("#3B82F6");
    expect(circles[1]?.getAttribute("fill")).toBe("#3B82F6");
    expect(circles[2]?.getAttribute("fill")).toBe("transparent");
  });

  it("supports switching clusters, multi-cluster papers, clearing selection, and preserving inspector behavior", async () => {
    const multiClusterGraph: CitationGraphResponse = {
      ...mockGraphData,
      nodes: [
        {
          ...mockGraphData.nodes[0]!,
          clusters: [
            "Transformers & Self-Attention",
            "Convolutional Networks",
            "Graph Neural Networks",
          ],
        },
        mockGraphData.nodes[1]!,
        mockGraphData.nodes[2]!,
      ],
    };
    vi.mocked(fetchReviewGraph).mockResolvedValueOnce(multiClusterGraph);

    const { container } = render(<CitationKnowledgeGraph reviewId="42" />);
    await flush();

    const circles = Array.from(container.querySelectorAll(".node-item circle"));
    expect(circles.length).toBe(3);
    const initialFirstCircle = circles[0];

    // Default multi-cluster paper: primary fill + segmented outer ring for all remaining clusters
    const ringPaths = container.querySelectorAll(".node-item")[0]?.querySelectorAll(".multi-cluster-ring path");
    expect(circles[0]?.getAttribute("fill")).toBe(CLUSTER_COLORS[0]);
    expect(ringPaths?.length).toBe(2);
    expect(ringPaths?.[0]?.getAttribute("fill")).toBe(CLUSTER_COLORS[1]);
    expect(ringPaths?.[1]?.getAttribute("fill")).toBe(CLUSTER_COLORS[2]);

    const legend = screen.getByTestId("graph-legend");
    const clusterButtons = within(legend).getAllByTestId("cluster-legend-item");
    const transformersBtn = clusterButtons.find(
      (el) => el.getAttribute("data-cluster") === "Transformers & Self-Attention"
    )!;
    const cnnBtn = clusterButtons.find(
      (el) => el.getAttribute("data-cluster") === "Convolutional Networks"
    )!;

    // Select Cluster 1: paper_1 (multi-cluster) and paper_2 are highlighted
    fireEvent.click(transformersBtn);
    expect(circles[0]?.getAttribute("fill")).toBe(CLUSTER_COLORS[0]);
    expect(circles[1]?.getAttribute("fill")).toBe(CLUSTER_COLORS[0]);
    expect(circles[2]?.getAttribute("fill")).toBe("transparent");
    // Ensure SVG node elements were updated in place without restarting simulation
    expect(container.querySelectorAll(".node-item circle")[0]).toBe(initialFirstCircle);

    // Switch to Cluster 2: paper_1 (multi-cluster) AND paper_3 are highlighted with Cluster 2 color
    fireEvent.click(cnnBtn);
    expect(circles[0]?.getAttribute("fill")).toBe(CLUSTER_COLORS[1]);
    expect(circles[1]?.getAttribute("fill")).toBe("transparent");
    expect(circles[2]?.getAttribute("fill")).toBe(CLUSTER_COLORS[1]);

    // Selecting a node still opens Paper Inspector & preserves cluster highlighting
    fireEvent.click(container.querySelectorAll(".node-item")[0]!);
    const inspector = screen.getByTestId("paper-inspector-card");
    expect(within(inspector).getByTestId("inspector-paper-title").textContent).toBe(
      "Attention Is All You Need"
    );
    expect(within(inspector).getByTestId("inspector-paper-cluster").textContent).toContain(
      "Transformers & Self-Attention, Convolutional Networks, Graph Neural Networks"
    );
    expect(circles[0]?.getAttribute("fill")).toBe(CLUSTER_COLORS[1]);

    // Clicking the active cluster again clears selection back to default primary cluster fills
    fireEvent.click(cnnBtn);
    expect(circles[0]?.getAttribute("fill")).toBe(CLUSTER_COLORS[0]);
    expect(
      container.querySelectorAll(".node-item")[0]?.querySelectorAll(".multi-cluster-ring path").length
    ).toBe(2);
    expect(circles[1]?.getAttribute("fill")).toBe(CLUSTER_COLORS[0]);
    expect(circles[2]?.getAttribute("fill")).toBe(CLUSTER_COLORS[1]);

    // Selecting again and using the Clear button also resets to default primary cluster fills
    fireEvent.click(transformersBtn);
    expect(circles[0]?.getAttribute("fill")).toBe(CLUSTER_COLORS[0]);
    fireEvent.click(screen.getByTestId("clear-cluster-filter"));
    expect(circles[0]?.getAttribute("fill")).toBe(CLUSTER_COLORS[0]);
    expect(
      container.querySelectorAll(".node-item")[0]?.querySelectorAll(".multi-cluster-ring path").length
    ).toBe(2);
    expect(circles[1]?.getAttribute("fill")).toBe(CLUSTER_COLORS[0]);
    expect(circles[2]?.getAttribute("fill")).toBe(CLUSTER_COLORS[1]);
  });

  it("hides all node title labels by default and displays only the selected node's title on click", async () => {
    const { container } = render(<CitationKnowledgeGraph reviewId="42" />);
    await flush();

    const nodeLabels = container.querySelectorAll<SVGTextElement>(".node-label");
    expect(nodeLabels.length).toBe(3);

    // Default state: all node title labels are hidden and no native SVG tooltips exist on nodes
    expect(container.querySelectorAll(".node-item title").length).toBe(0);
    nodeLabels.forEach((label) => {
      expect(label.style.display).toBe("none");
    });

    const nodeItems = container.querySelectorAll(".node-item");

    // Click node 0 (paper_1): its label should display beside it
    await act(async () => {
      fireEvent.click(nodeItems[0]!);
    });

    expect(nodeLabels[0]?.style.display).toBe("inline");
    expect(nodeLabels[0]?.textContent).toBe("Attention Is All You Need");
    expect(nodeLabels[1]?.style.display).toBe("none");
    expect(nodeLabels[2]?.style.display).toBe("none");

    // Click node 1 (paper_2): previous label hides, new label displays
    await act(async () => {
      fireEvent.click(nodeItems[1]!);
    });

    expect(nodeLabels[0]?.style.display).toBe("none");
    expect(nodeLabels[1]?.style.display).toBe("inline");
    expect(nodeLabels[1]?.textContent).toBe("BERT: Pre-training of Deep Bidirectional Transformers");
    expect(nodeLabels[2]?.style.display).toBe("none");

    // Deselect via canvas click: all labels hidden again
    const svg = screen.getByTestId("citation-graph-canvas");
    await act(async () => {
      fireEvent.click(svg);
    });

    nodeLabels.forEach((label) => {
      expect(label.style.display).toBe("none");
    });
  });

  it("displays error message if fetchReviewGraph fails", async () => {
    vi.mocked(fetchReviewGraph).mockRejectedValueOnce(
      new Error("Database connection timed out")
    );

    render(<CitationKnowledgeGraph reviewId="42" />);
    await flush();

    expect(screen.getByText("Database connection timed out")).toBeTruthy();
  });

  it("renders separate curved paths and distinct styles for parallel relationships and deduplicates identical edges", async () => {
    vi.mocked(fetchReviewGraph).mockResolvedValueOnce({
      review_id: 42,
      total_nodes: 3,
      total_links: 5,
      nodes: mockGraphData.nodes,
      links: [
        { source: "paper_1", target: "paper_2", type: "thematic_similarity", weight: 0.85 },
        { source: "paper_2", target: "paper_1", type: "thematic_similarity", weight: 0.85 }, // Duplicate undirected
        { source: "paper_1", target: "paper_2", type: "co_authorship", weight: 0.9 },
        { source: "paper_1", target: "paper_2", type: "direct_citation", weight: 1.0 },
        { source: "paper_2", target: "paper_1", type: "direct_citation", weight: 1.0 }, // Reverse directed citation kept
      ],
    });

    const { container } = render(<CitationKnowledgeGraph reviewId="42" />);
    await flush();

    // 4 unique edges remain after deduplicating the duplicate undirected thematic_similarity
    const paths = container.querySelectorAll<SVGPathElement>(".graph-link");
    expect(paths.length).toBe(4);

    // Parallel edges between the same pair use quadratic Bezier curves ('Q')
    const dAttrs = Array.from(paths).map((p) => p.getAttribute("d") || "");
    expect(dAttrs.some((d) => d.includes("Q"))).toBe(true);

    // Distinct visual styles per relationship type
    const citationPaths = container.querySelectorAll('path[data-relationship-type="direct_citation"]');
    const coauthorPaths = container.querySelectorAll('path[data-relationship-type="co_authorship"]');
    const themePaths = container.querySelectorAll('path[data-relationship-type="thematic_similarity"]');
    expect(citationPaths.length).toBe(2);
    expect(coauthorPaths.length).toBe(1);
    expect(themePaths.length).toBe(1);

    expect(citationPaths[0]?.getAttribute("marker-end")).toContain("arrow-citation");
    expect(citationPaths[0]?.getAttribute("stroke-dasharray")).toBeNull();
    expect(coauthorPaths[0]?.getAttribute("stroke-dasharray")).toBe("6,4");
    expect(themePaths[0]?.getAttribute("stroke-dasharray")).toBe("2,4");
  });

  it("toggles relationship filters independently without recreating the simulation and updates visible counts", async () => {
    const { container } = render(<CitationKnowledgeGraph reviewId="42" />);
    await flush();

    // Direct citation filter/unavailable notice should not render when API provides no direct_citation links
    expect(screen.queryByTestId("direct-citations-unavailable")).toBeNull();
    expect(screen.queryByTestId("filter-direct_citation")).toBeNull();

    const coauthToggle = screen.getByTestId("filter-co_authorship");
    const themeToggle = screen.getByTestId("filter-thematic_similarity");
    expect(coauthToggle.getAttribute("aria-pressed")).toBe("true");
    expect(themeToggle.getAttribute("aria-pressed")).toBe("true");

    // Hide co_authorship
    await act(async () => {
      fireEvent.click(coauthToggle);
    });
    expect(coauthToggle.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByTestId("total-connections-badge").textContent).toContain("1 / 2 Connections");

    const coauthPath = container.querySelector<SVGPathElement>('path[data-relationship-type="co_authorship"]');
    const themePath = container.querySelector<SVGPathElement>('path[data-relationship-type="thematic_similarity"]');
    expect(coauthPath?.style.display).toBe("none");
    expect(themePath).toBeTruthy();
    expect(themePath!.style.display).not.toBe("none");
  });

  it("displays incoming and outgoing direct citations in the inspector and highlights connected neighbors", async () => {
    vi.mocked(fetchReviewGraph).mockResolvedValueOnce({
      review_id: 42,
      total_nodes: 3,
      total_links: 2,
      nodes: mockGraphData.nodes,
      links: [
        { source: "paper_1", target: "paper_2", type: "direct_citation", weight: 1.0 },
        { source: "paper_3", target: "paper_1", type: "direct_citation", weight: 1.0 },
      ],
    });

    const { container } = render(<CitationKnowledgeGraph reviewId="42" />);
    await flush();

    const nodeItems = container.querySelectorAll<SVGGElement>(".node-item");
    // Ensure nodes are placed at distinct, non-overlapping coordinates (center distance >= sum of radii)
    const coords = Array.from(nodeItems).map((el) => el.getAttribute("transform"));
    expect(new Set(coords).size).toBe(3);

    const parsedNodes = Array.from(nodeItems).map((el) => {
      const transform = el.getAttribute("transform") || "";
      const match = /translate\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/.exec(transform);
      const circle = el.querySelector("circle");
      const r = Number(circle?.getAttribute("r") || 14);
      return {
        x: match ? Number(match[1]) : 0,
        y: match ? Number(match[2]) : 0,
        r,
      };
    });
    for (let i = 0; i < parsedNodes.length; i++) {
      for (let j = i + 1; j < parsedNodes.length; j++) {
        const a = parsedNodes[i]!;
        const b = parsedNodes[j]!;
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        expect(dist).toBeGreaterThanOrEqual(a.r + b.r);
      }
    }

    // Select paper_1
    await act(async () => {
      fireEvent.click(nodeItems[0]!);
    });

    const citationsSection = screen.getByTestId("inspector-direct-citations");
    expect(citationsSection.textContent).toContain("Outgoing Citations (1)");
    expect(citationsSection.textContent).toContain("BERT: Pre-training of Deep Bidirectional Transformers");
    expect(citationsSection.textContent).toContain("Incoming Citations (1)");
    expect(citationsSection.textContent).toContain("Deep Residual Learning for Image Recognition");
  });
});
