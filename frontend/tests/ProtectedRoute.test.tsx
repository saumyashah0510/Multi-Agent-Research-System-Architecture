// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ProtectedRoute from "../src/components/auth/ProtectedRoute";
import Login from "../src/pages/Login";
import Signup from "../src/pages/Signup";
import AuthCallback from "../src/pages/AuthCallback";
import { useAuth } from "../src/context/AuthContext";
import { authWithGitHub, authWithGoogle } from "../src/lib/api";

vi.mock("../src/context/AuthContext", () => ({
  useAuth: vi.fn(),
}));

vi.mock("../src/lib/api", () => ({
  authWithGoogle: vi.fn(),
  authWithGitHub: vi.fn(),
}));

function LocationProbe() {
  const loc = useLocation();
  const from = (loc.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? "";
  return (
    <div>
      <output data-testid="path">{loc.pathname + loc.search}</output>
      <output data-testid="from">{from}</output>
    </div>
  );
}

describe("ProtectedRoute & Auth Pages", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it("shows loading spinner while auth state is loading", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: true,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      setSession: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<div>Secret Dashboard</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByAltText("Scholaris Logo")).toBeTruthy();
    expect(screen.queryByText("Secret Dashboard")).toBeNull();
  });

  it("redirects unauthenticated users to /login with original location state", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      setSession: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={["/dashboard?tab=papers"]}>
        <Routes>
          <Route path="/login" element={<LocationProbe />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<div>Secret Dashboard</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByTestId("path").textContent).toBe("/login");
    expect(screen.getByTestId("from").textContent).toBe("/dashboard");
    expect(screen.queryByText("Secret Dashboard")).toBeNull();
  });

  it("renders protected route outlet when authenticated", () => {
    vi.mocked(useAuth).mockReturnValue({
      user: {
        id: 1,
        email: "a@b.com",
        name: "Ada",
        auth_provider: "local",
        is_active: true,
        created_at: "2026-01-01",
      },
      token: "tok",
      isAuthenticated: true,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      setSession: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<div>Secret Dashboard</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Secret Dashboard")).toBeTruthy();
  });

  it("Login page submits credentials, toggles password visibility, and displays API errors", async () => {
    const loginMock = vi.fn().mockRejectedValueOnce(new Error("Invalid email or password"));
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,
      login: loginMock,
      register: vi.fn(),
      logout: vi.fn(),
      setSession: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/dashboard" element={<div>Dashboard Home</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: "ada@uni.edu" } });
    const pwdInput = screen.getByPlaceholderText("Enter password") as HTMLInputElement;
    fireEvent.change(pwdInput, { target: { value: "wrongpass" } });

    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(pwdInput.type).toBe("text");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Login" }));
    });
    expect(screen.getByText("Invalid email or password")).toBeTruthy();

    loginMock.mockResolvedValueOnce(undefined);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Login" }));
    });
    expect(screen.getByText("Dashboard Home")).toBeTruthy();
  });

  it("Signup page validates minimum password length and submits registration", async () => {
    const registerMock = vi.fn().mockResolvedValueOnce(undefined);
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,
      login: vi.fn(),
      register: registerMock,
      logout: vi.fn(),
      setSession: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={["/signup"]}>
        <Routes>
          <Route path="/signup" element={<Signup />} />
          <Route path="/dashboard" element={<div>Dashboard Home</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText("Dr. Alan Turing"), { target: { value: "Alan" } });
    fireEvent.change(screen.getByPlaceholderText("researcher@university.edu"), {
      target: { value: "alan@uni.edu" },
    });
    fireEvent.change(screen.getByPlaceholderText("Enter password (min 6 characters)"), {
      target: { value: "123" },
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sign Up" }));
    });
    expect(screen.getByText("Password must be at least 6 characters long.")).toBeTruthy();
    expect(registerMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText("Enter password (min 6 characters)"), {
      target: { value: "secure123" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sign Up" }));
    });
    expect(registerMock).toHaveBeenCalledWith("alan@uni.edu", "secure123", "Alan");
    expect(screen.getByText("Dashboard Home")).toBeTruthy();
  });

  it("AuthCallback handles OAuth errors, missing params, and successful Google credential exchange", async () => {
    const setSessionMock = vi.fn();
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      token: null,
      isAuthenticated: false,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      setSession: setSessionMock,
    });

    // 1. OAuth error param
    const { unmount } = render(
      <MemoryRouter initialEntries={["/auth/callback?error=access_denied"]}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallback />} />
        </Routes>
      </MemoryRouter>
    );
    expect(await screen.findByText("Authentication denied: access_denied")).toBeTruthy();
    unmount();

    // 2. Missing code/credential
    const { unmount: unmountMissing } = render(
      <MemoryRouter initialEntries={["/auth/callback"]}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallback />} />
        </Routes>
      </MemoryRouter>
    );
    expect(
      await screen.findByText("Missing authorization parameters. Please try signing in again.")
    ).toBeTruthy();
    unmountMissing();

    // 3. GitHub code exchange success
    vi.mocked(authWithGitHub).mockResolvedValueOnce({
      access_token: "gh-jwt",
      token_type: "bearer",
      user: {
        id: 5,
        email: "gh@uni.edu",
        name: "GitHub User",
        auth_provider: "github",
        is_active: true,
        created_at: "2026-01-01",
      },
    });
    const state = encodeURIComponent(JSON.stringify({ provider: "github", returnTo: "/dashboard?tab=research" }));
    render(
      <MemoryRouter initialEntries={[`/auth/callback?code=abc&state=${state}`]}>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/dashboard" element={<div>Authenticated Dashboard</div>} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(setSessionMock).toHaveBeenCalledWith("gh-jwt", expect.objectContaining({ email: "gh@uni.edu" })));
    await waitFor(() => expect(screen.getByText("Authenticated Dashboard")).toBeTruthy());
    expect(authWithGoogle).not.toHaveBeenCalled();
  });
});
