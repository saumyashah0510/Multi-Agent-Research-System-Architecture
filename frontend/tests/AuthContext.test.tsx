// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "../src/context/AuthContext";
import {
  fetchCurrentUser,
  getAuthToken,
  loginUser,
  registerUser,
  setAuthToken,
} from "../src/lib/api";

vi.mock("../src/lib/api", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/api")>("../src/lib/api");
  return {
    ...actual,
    loginUser: vi.fn(),
    registerUser: vi.fn(),
    fetchCurrentUser: vi.fn(),
  };
});

const mockUser = {
  id: 1,
  email: "ada@university.edu",
  name: "Ada Lovelace",
  auth_provider: "local",
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
};

function AuthHarness() {
  const { user, token, isAuthenticated, isLoading, login, register, logout, setSession } = useAuth();
  return (
    <div>
      <output data-testid="loading">{String(isLoading)}</output>
      <output data-testid="authed">{String(isAuthenticated)}</output>
      <output data-testid="email">{user?.email ?? "none"}</output>
      <output data-testid="token">{token ?? "none"}</output>
      <button type="button" onClick={() => login("ada@university.edu", "secret")}>
        Do Login
      </button>
      <button type="button" onClick={() => register("ada@university.edu", "secret", "Ada")}>
        Do Register
      </button>
      <button type="button" onClick={() => setSession("manual-tok", mockUser)}>
        Set Session
      </button>
      <button type="button" onClick={logout}>
        Do Logout
      </button>
    </div>
  );
}

describe("AuthContext", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it("throws when useAuth is used outside AuthProvider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<AuthHarness />)).toThrow("useAuth must be used within an AuthProvider");
    spy.mockRestore();
  });

  it("initializes unauthenticated when no token exists", async () => {
    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>
    );
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));
    expect(screen.getByTestId("authed").textContent).toBe("false");
    expect(screen.getByTestId("email").textContent).toBe("none");
  });

  it("restores existing valid token via fetchCurrentUser", async () => {
    setAuthToken("persisted-jwt");
    vi.mocked(fetchCurrentUser).mockResolvedValueOnce(mockUser);

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>
    );

    await waitFor(() => expect(screen.getByTestId("authed").textContent).toBe("true"));
    expect(screen.getByTestId("email").textContent).toBe("ada@university.edu");
    expect(screen.getByTestId("token").textContent).toBe("persisted-jwt");
  });

  it("clears token when session restore fails", async () => {
    setAuthToken("expired-jwt");
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(fetchCurrentUser).mockRejectedValueOnce(new Error("401 Unauthorized"));

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>
    );

    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));
    expect(screen.getByTestId("authed").textContent).toBe("false");
    expect(getAuthToken()).toBeNull();
    warnSpy.mockRestore();
  });

  it("supports login, register, setSession, and logout with token persistence", async () => {
    vi.mocked(loginUser).mockResolvedValueOnce({
      access_token: "login-jwt",
      token_type: "bearer",
      user: mockUser,
    });
    vi.mocked(registerUser).mockResolvedValueOnce({
      access_token: "reg-jwt",
      token_type: "bearer",
      user: { ...mockUser, email: "new@university.edu" },
    });

    render(
      <AuthProvider>
        <AuthHarness />
      </AuthProvider>
    );
    await waitFor(() => expect(screen.getByTestId("loading").textContent).toBe("false"));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Do Login" }));
    });
    expect(screen.getByTestId("authed").textContent).toBe("true");
    expect(getAuthToken()).toBe("login-jwt");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Do Logout" }));
    });
    expect(screen.getByTestId("authed").textContent).toBe("false");
    expect(getAuthToken()).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Do Register" }));
    });
    expect(screen.getByTestId("email").textContent).toBe("new@university.edu");
    expect(getAuthToken()).toBe("reg-jwt");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Set Session" }));
    });
    expect(screen.getByTestId("token").textContent).toBe("manual-tok");
  });
});
