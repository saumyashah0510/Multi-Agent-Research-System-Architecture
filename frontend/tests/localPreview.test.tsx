// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, act } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "../src/context/AuthContext";
import ProtectedRoute from "../src/components/auth/ProtectedRoute";
import { isLocalPreviewEnabled } from "../src/lib/localPreview";

describe("Local-only frontend preview mode", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.unstubAllEnvs();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });

  it("remains disabled by default when VITE_LOCAL_PREVIEW_MODE is not set", () => {
    expect(isLocalPreviewEnabled()).toBe(false);
  });

  it("enables only when DEV, VITE_LOCAL_PREVIEW_MODE=true, and hostname is localhost or 127.0.0.1", () => {
    vi.stubEnv("DEV", true);
    vi.stubEnv("VITE_LOCAL_PREVIEW_MODE", "true");
    expect(isLocalPreviewEnabled()).toBe(true);

    vi.stubEnv("DEV", false);
    expect(isLocalPreviewEnabled()).toBe(false);
  });

  it("allows direct access to protected routes in local preview mode and preserves normal redirect when disabled", async () => {
    // 1. Disabled: unauthenticated user redirects to /login
    const { unmount } = render(
      <AuthProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/login" element={<div data-testid="login-page">Login</div>} />
            <Route element={<ProtectedRoute />}>
              <Route path="/dashboard" element={<div data-testid="dash-page">Dashboard</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );
    await act(async () => {});
    expect(screen.getByTestId("login-page")).toBeTruthy();
    unmount();

    // 2. Enabled on localhost: direct access without login redirect
    vi.stubEnv("DEV", true);
    vi.stubEnv("VITE_LOCAL_PREVIEW_MODE", "true");
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/login" element={<div data-testid="login-page">Login</div>} />
            <Route element={<ProtectedRoute />}>
              <Route path="/dashboard" element={<div data-testid="dash-page">Dashboard</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );
    await act(async () => {});
    expect(screen.getByTestId("dash-page")).toBeTruthy();
  });
});
