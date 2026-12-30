// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getWebSocketUrl,
  normalizePaper,
  useReviewWebSocket,
} from "../src/hooks/useReviewWebSocket";

class MockWebSocket {
  static instances: MockWebSocket[] = [];
  url: string;
  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  close = vi.fn(() => {
    this.onclose?.();
  });

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }
}

describe("useReviewWebSocket", () => {
  afterEach(() => {
    MockWebSocket.instances = [];
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("builds WebSocket URLs and normalizes raw paper payloads", () => {
    expect(getWebSocketUrl("rev/1")).toContain("/ws/reviews/rev%2F1");

    const p1 = normalizePaper(
      {
        arxiv_id: "1706.03762",
        title: "Attention Is All You Need",
        authors: ["Vaswani", "Shazeer", "Parmar"],
        publication_date: "2017-06-12",
        relevance_score: 0.96,
        screening_rationale: "Core transformer paper",
      },
      0
    );
    expect(p1).toMatchObject({
      id: "1706.03762",
      authors: "Vaswani, et al.",
      year: "2017",
      relevanceScore: 96,
      url: "https://arxiv.org/abs/1706.03762",
      isSelected: true,
    });

    const p2 = normalizePaper(
      {
        doi: "10.1000/xyz",
        authors: ["Alice", "Bob"],
        published_year: 2024,
        score: 88,
        isSelected: false,
      },
      1
    );
    expect(p2).toMatchObject({
      id: "10.1000/xyz",
      title: "Research Paper 2",
      authors: "Alice, Bob",
      year: 2024,
      relevanceScore: 88,
      url: "https://doi.org/10.1000/xyz",
      isSelected: false,
    });
  });

  it("does not open a socket when reviewId is null", () => {
    vi.stubGlobal("WebSocket", MockWebSocket);
    const { result } = renderHook(() => useReviewWebSocket(null));
    expect(MockWebSocket.instances).toHaveLength(0);
    expect(result.current.reviewId).toBeNull();
    expect(result.current.isConnected).toBe(false);
  });

  it("processes stage updates, HITL interrupt, completion, and failure events", () => {
    vi.stubGlobal("WebSocket", MockWebSocket);
    const { result } = renderHook(() => useReviewWebSocket("rev-1"));
    const ws = MockWebSocket.instances[0]!;

    act(() => ws.onopen?.());
    expect(result.current.isConnected).toBe(true);
    expect(result.current.error).toBeNull();

    // Stage 0 running
    act(() =>
      ws.onmessage?.({
        data: JSON.stringify({
          stage: "query_expansion",
          status: "running",
          data: { sub_queries: ["q1", "q2"] },
        }),
      } as MessageEvent)
    );
    expect(result.current.status).toBe("QUERY_EXPANSION");
    expect(result.current.stages[0]?.message).toContain("Generating 2 academic sub-queries");

    // Stage 1 running with counts
    act(() =>
      ws.onmessage?.({
        data: JSON.stringify({
          stage: "paper_discovery",
          status: "running",
          data: { counts: { arxiv: 5, pubmed: 3 } },
        }),
      } as MessageEvent)
    );
    expect(result.current.status).toBe("PAPER_DISCOVERY");
    expect(result.current.stages[0]?.status).toBe("completed");
    expect(result.current.stages[1]?.message).toContain("arxiv: 5, pubmed: 3");

    // Stage 2 running with progress
    act(() =>
      ws.onmessage?.({
        data: JSON.stringify({
          stage: "relevance_screening",
          status: "running",
          data: { screened_count: 4, total: 8 },
        }),
      } as MessageEvent)
    );
    expect(result.current.status).toBe("SCREENING");
    expect(result.current.stages[2]?.progress).toBe(50);

    // HITL interrupt with screened_papers
    act(() =>
      ws.onmessage?.({
        data: JSON.stringify({
          stage: "AWAITING_USER_INPUT",
          data: {
            total_screened: 8,
            screened_papers: [{ id: "p1", title: "Paper One", relevance_score: 0.9 }],
          },
        }),
      } as MessageEvent)
    );
    expect(result.current.isPausedForInput).toBe(true);
    expect(result.current.status).toBe("AWAITING_USER_INPUT");
    expect(result.current.screenedPapers).toHaveLength(1);
    expect(result.current.stages.every((s) => s.status === "completed")).toBe(true);

    // Malformed JSON is ignored safely
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    act(() => ws.onmessage?.({ data: "{bad-json" } as MessageEvent));
    warnSpy.mockRestore();

    // Completed event
    act(() =>
      ws.onmessage?.({
        data: JSON.stringify({ stage: "COMPLETED" }),
      } as MessageEvent)
    );
    expect(result.current.status).toBe("COMPLETED");
  });

  it("handles WebSocket errors and exponential-backoff reconnection up to max attempts", () => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", MockWebSocket);
    const { result, unmount } = renderHook(() => useReviewWebSocket("rev-err"));

    const firstWs = MockWebSocket.instances[0]!;
    act(() => firstWs.onerror?.());
    expect(result.current.error).toBe("WebSocket connection encountered an error");

    // Simulate 5 unexpected closes -> 5 reconnect attempts, then 6th close hits max error
    for (let i = 0; i < 6; i++) {
      const current = MockWebSocket.instances[MockWebSocket.instances.length - 1]!;
      act(() => {
        current.onclose?.();
        vi.runOnlyPendingTimers();
      });
    }
    expect(result.current.error).toBe("WebSocket connection lost. Max reconnection attempts reached.");

    // Failed stage event
    const lastWs = MockWebSocket.instances[MockWebSocket.instances.length - 1]!;
    act(() =>
      lastWs.onmessage?.({
        data: JSON.stringify({ stage: "paper_discovery", status: "failed", message: "Search timeout" }),
      } as MessageEvent)
    );
    expect(result.current.status).toBe("FAILED");
    expect(result.current.error).toBe("Search timeout");

    unmount();
  });
});
