// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  authWithGitHub,
  authWithGoogle,
  clearAuthToken,
  createReviewTask,
  fetchCurrentUser,
  fetchHealthStatus,
  fetchPastReviews,
  fetchReviewGraph,
  getApiBaseUrl,
  getAuthHeaders,
  getAuthToken,
  getReviewPdfDownloadUrl,
  getReviewStatus,
  loginUser,
  registerUser,
  retryReviewPipeline,
  sendReviewChatMessage,
  setAuthToken,
  submitHumanDecision,
} from "../src/lib/api";

function mockResponse(status: number, body: unknown, statusText = "OK"): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText,
    json: vi.fn().mockResolvedValue(body),
  } as unknown as Response;
}

describe("api client (src/lib/api.ts)", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it("resolves API base URL and manages auth tokens and headers", () => {
    expect(getApiBaseUrl()).toMatch(/\/api\/v1$/);
    expect(getAuthToken()).toBeNull();
    expect(getAuthHeaders()).toEqual({});

    setAuthToken("jwt-abc-123");
    expect(getAuthToken()).toBe("jwt-abc-123");
    expect(getAuthHeaders()).toEqual({ Authorization: "Bearer jwt-abc-123" });
    expect(getReviewPdfDownloadUrl("rev-9")).toContain("/reviews/rev-9/export?token=jwt-abc-123");

    sessionStorage.setItem("scholaris_chat_rev-9", "[]");
    sessionStorage.setItem("unrelated_key", "keep");
    clearAuthToken();
    expect(getAuthToken()).toBeNull();
    expect(sessionStorage.getItem("scholaris_chat_rev-9")).toBeNull();
    expect(sessionStorage.getItem("unrelated_key")).toBe("keep");
    expect(getReviewPdfDownloadUrl("rev-9")).not.toContain("token=");
  });

  it("handles fetchHealthStatus 200 and error", async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(200, { status: "ok" }));
    await expect(fetchHealthStatus()).resolves.toEqual({ status: "ok" });

    fetchMock.mockResolvedValueOnce(mockResponse(503, {}, "Service Unavailable"));
    await expect(fetchHealthStatus()).rejects.toThrow("Health check failed with status 503");
  });

  it("handles createReviewTask 200 and 422/500 errors", async () => {
    setAuthToken("tok");
    fetchMock.mockResolvedValueOnce(mockResponse(200, { review_id: "42" }));
    await expect(createReviewTask("AI safety", 12)).resolves.toEqual({ review_id: "42" });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/reviews/"),
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ Authorization: "Bearer tok" }),
      })
    );

    fetchMock.mockResolvedValueOnce(mockResponse(422, { detail: "Query too short" }, "Unprocessable Entity"));
    await expect(createReviewTask("x")).rejects.toThrow("Query too short");

    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
      json: vi.fn().mockRejectedValue(new Error("bad json")),
    } as unknown as Response);
    await expect(createReviewTask("AI")).rejects.toThrow("Failed to initiate review task: Internal Server Error");
  });

  it("handles getReviewStatus and fetchPastReviews", async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(200, { id: "r1", status: "COMPLETED" }));
    await expect(getReviewStatus("r1")).resolves.toEqual({ id: "r1", status: "COMPLETED" });

    fetchMock.mockResolvedValueOnce(mockResponse(404, {}, "Not Found"));
    await expect(getReviewStatus("r1")).rejects.toThrow("Failed to fetch review status: Not Found");

    fetchMock.mockResolvedValueOnce(mockResponse(200, [{ id: "r1" }]));
    await expect(fetchPastReviews(10)).resolves.toEqual([{ id: "r1" }]);

    fetchMock.mockResolvedValueOnce(mockResponse(401, {}, "Unauthorized"));
    await expect(fetchPastReviews()).rejects.toThrow("Failed to fetch past reviews: Unauthorized");
  });

  it("handles submitHumanDecision 200 and structured detail errors", async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(200, { ok: true }));
    await expect(submitHumanDecision("r1", ["p1"], "continue")).resolves.toEqual({ ok: true });

    fetchMock.mockResolvedValueOnce(mockResponse(422, { detail: [{ msg: "required" }] }, "Unprocessable"));
    await expect(submitHumanDecision("r1", [], "continue")).rejects.toThrow('[{"msg":"required"}]');

    fetchMock.mockResolvedValueOnce(mockResponse(429, { detail: "Rate limit exceeded" }, "Too Many Requests"));
    await expect(submitHumanDecision("r1", ["p1"], "find_more")).rejects.toThrow("Rate limit exceeded");
  });

  it("handles sendReviewChatMessage 200 and 429/500 errors", async () => {
    const controller = new AbortController();
    fetchMock.mockResolvedValueOnce(mockResponse(200, { answer: "Grounded answer", citations: [] }));
    await expect(
      sendReviewChatMessage("rev/1", "What is the gap?", [{ role: "user", content: "Hi" }], controller.signal)
    ).resolves.toEqual({ answer: "Grounded answer", citations: [] });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/reviews/rev%2F1/chat"),
      expect.objectContaining({ signal: controller.signal })
    );

    fetchMock.mockResolvedValueOnce(mockResponse(429, { detail: "Too many chat requests" }, "Too Many Requests"));
    await expect(sendReviewChatMessage("rev-1", "q")).rejects.toThrow(
      "Failed to send chat message: Too many chat requests"
    );

    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      statusText: "",
      json: vi.fn().mockRejectedValue(new Error("invalid")),
    } as unknown as Response);
    await expect(sendReviewChatMessage("rev-1", "q")).rejects.toThrow("Failed to send chat message: HTTP 500");
  });

  it("handles auth endpoints (login, register, me, google, github)", async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(200, { access_token: "t1", user: { id: 1 } }));
    await expect(loginUser("a@b.com", "secret")).resolves.toEqual({ access_token: "t1", user: { id: 1 } });

    fetchMock.mockResolvedValueOnce(mockResponse(401, { detail: "Invalid credentials" }, "Unauthorized"));
    await expect(loginUser("a@b.com", "wrong")).rejects.toThrow("Invalid credentials");

    fetchMock.mockResolvedValueOnce(mockResponse(200, { access_token: "t2", user: { id: 2 } }));
    await expect(registerUser("a@b.com", "secret", "Ada")).resolves.toEqual({ access_token: "t2", user: { id: 2 } });

    fetchMock.mockResolvedValueOnce(mockResponse(422, {}, "Unprocessable"));
    await expect(registerUser("a@b.com", "123")).rejects.toThrow("Registration failed with status 422");

    fetchMock.mockResolvedValueOnce(mockResponse(200, { id: 1, email: "a@b.com" }));
    await expect(fetchCurrentUser()).resolves.toEqual({ id: 1, email: "a@b.com" });

    fetchMock.mockResolvedValueOnce(mockResponse(401, {}, "Unauthorized"));
    await expect(fetchCurrentUser()).rejects.toThrow("Failed to fetch current user: Unauthorized");

    fetchMock.mockResolvedValueOnce(mockResponse(200, { access_token: "g1" }));
    await expect(authWithGoogle("cred-jwt")).resolves.toEqual({ access_token: "g1" });

    fetchMock.mockResolvedValueOnce(mockResponse(401, { detail: "Bad Google token" }, "Unauthorized"));
    await expect(authWithGoogle("bad")).rejects.toThrow("Bad Google token");

    fetchMock.mockResolvedValueOnce(mockResponse(200, { access_token: "gh1" }));
    await expect(authWithGitHub("code-1")).resolves.toEqual({ access_token: "gh1" });

    fetchMock.mockResolvedValueOnce(mockResponse(500, {}, "Server Error"));
    await expect(authWithGitHub("code-bad")).rejects.toThrow("GitHub authentication failed: Server Error");
  });

  it("handles retryReviewPipeline and fetchReviewGraph", async () => {
    fetchMock.mockResolvedValueOnce(mockResponse(200, { status: "processing" }));
    await expect(retryReviewPipeline(99)).resolves.toEqual({ status: "processing" });

    fetchMock.mockResolvedValueOnce(mockResponse(500, { detail: "Checkpoint missing" }, "Error"));
    await expect(retryReviewPipeline(99)).rejects.toThrow("Checkpoint missing");

    fetchMock.mockResolvedValueOnce(mockResponse(200, { review_id: 99, nodes: [], links: [] }));
    await expect(fetchReviewGraph("99")).resolves.toEqual({ review_id: 99, nodes: [], links: [] });

    fetchMock.mockResolvedValueOnce(mockResponse(500, {}, "Internal Server Error"));
    await expect(fetchReviewGraph("99")).rejects.toThrow(
      "Failed to fetch citation knowledge graph: Internal Server Error"
    );
  });
});
