// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ReviewChat from "../src/components/chat/ReviewChat";
import { fetchPastReviews, getReviewStatus, sendReviewChatMessage } from "../src/lib/api";

vi.mock("../src/lib/api", () => ({
  fetchPastReviews: vi.fn(),
  getReviewStatus: vi.fn(),
  sendReviewChatMessage: vi.fn(),
}));

describe("ReviewChat", () => {
  beforeEach(() => {
    sessionStorage.clear();
    Element.prototype.scrollTo = vi.fn();
    vi.mocked(fetchPastReviews).mockResolvedValue([
      { id: "r1", query: "Transformer Interpretability", created_at: "2026-01-01", paper_count: 5 },
      { id: "r2", query: "Federated Learning Privacy", created_at: "2026-01-02", paper_count: 3 },
    ]);
    vi.mocked(getReviewStatus).mockResolvedValue({ user_query: "Transformer Interpretability" });
  });

  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it("loads sidebar sessions, filters via search, and collapses/reopens sidebar", async () => {
    render(<ReviewChat reviewId="r1" topic="Transformer Interpretability" />);

    expect(await screen.findByText("Transformer Interpretability")).toBeTruthy();
    expect(screen.getByText("Federated Learning Privacy")).toBeTruthy();
    expect(screen.getByText("Ask questions about this research")).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText("Search chats"), { target: { value: "Federated" } });
    expect(screen.queryByText("Transformer Interpretability")).toBeNull();
    expect(screen.getByText("Federated Learning Privacy")).toBeTruthy();

    fireEvent.click(screen.getByTitle("Collapse sidebar"));
    expect(screen.queryByPlaceholderText("Search chats")).toBeNull();

    fireEvent.click(screen.getByTitle("Open chats sidebar"));
    expect(screen.getByPlaceholderText("Search chats")).toBeTruthy();
  });

  it("disables send while loading, renders Markdown + citation popover, and handles 429 errors", async () => {
    let resolveChat!: (v: { answer: string; citations: any[] }) => void;
    vi.mocked(sendReviewChatMessage).mockImplementationOnce(
      () => new Promise((res) => { resolveChat = res; })
    );

    render(<ReviewChat reviewId="r1" topic="Transformer Interpretability" />);

    const input = screen.getByPlaceholderText("Ask a follow-up about your selected papers...");
    const sendBtn = screen.getByRole("button", { name: "Send message" }) as HTMLButtonElement;
    expect(sendBtn.disabled).toBe(true);

    fireEvent.change(input, { target: { value: "What are the main findings?" } });
    expect(sendBtn.disabled).toBe(false);

    fireEvent.click(sendBtn);
    expect(screen.getByText("What are the main findings?")).toBeTruthy();
    expect(sendBtn.disabled).toBe(true);

    await act(async () => {
      resolveChat({
        answer: "Transformers use **self-attention** [1].",
        citations: [
          {
            paper_id: 10,
            title: "Attention Is All You Need",
            section_name: "Abstract",
            snippet: "We propose the Transformer.",
          },
        ],
      });
    });

    await waitFor(() => expect(screen.getByText("self-attention")).toBeTruthy());
    const chips = screen.getAllByRole("button", { name: "Inspect citation [1]: Attention Is All You Need" });
    fireEvent.click(chips[0]!);
    expect(screen.getByText("Attention Is All You Need")).toBeTruthy();
    expect(screen.getByText(/We propose the Transformer\./)).toBeTruthy();

    // Error branch (429 / 500) re-enables input and displays error message
    vi.mocked(sendReviewChatMessage).mockRejectedValueOnce(new Error("Rate limit exceeded (429)"));
    fireEvent.change(input, { target: { value: "Follow-up?" } });
    await act(async () => {
      fireEvent.click(sendBtn);
    });
    expect(await screen.findByText("Rate limit exceeded (429)")).toBeTruthy();
    expect((input as HTMLInputElement).disabled).toBe(false);
  });

  it("restores persisted chat history and exports Markdown", async () => {
    sessionStorage.setItem(
      "scholaris_chat_r1",
      JSON.stringify([
        { id: "u1", turnId: "t1", role: "user", content: "Saved question", timestamp: "10:00" },
        { id: "a1", turnId: "t1", role: "assistant", content: "Saved answer", citations: [], timestamp: "10:01" },
      ])
    );
    const createUrlMock = vi.fn().mockReturnValue("blob:chat");
    const revokeUrlMock = vi.fn();
    vi.stubGlobal("URL", { createObjectURL: createUrlMock, revokeObjectURL: revokeUrlMock });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    render(<ReviewChat reviewId="r1" topic="Transformer Interpretability" />);
    expect(await screen.findByText("Saved question")).toBeTruthy();
    expect(screen.getByText("Saved answer")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Export/i }));
    expect(createUrlMock).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeUrlMock).toHaveBeenCalledWith("blob:chat");

    vi.unstubAllGlobals();
  });
});
