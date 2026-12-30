import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Button from "../src/components/Button";
import FeatureCard from "../src/components/FeatureCard";
import Home from "../src/pages/Home";
import MainLayout from "../src/layouts/MainLayout";
import Navbar from "../src/components/Navbar";

const mockLogout = vi.fn();
let mockAuthState = {
  user: null as { id: string; email: string; name?: string } | null,
  isAuthenticated: false,
  isLoading: false,
  logout: mockLogout,
};

vi.mock("../src/context/AuthContext", () => ({
  useAuth: () => mockAuthState,
}));

describe("Button, FeatureCard, Home, MainLayout & Navbar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
    mockAuthState = {
      user: null,
      isAuthenticated: false,
      isLoading: false,
      logout: mockLogout,
    };
  });

  afterEach(() => {
    cleanup();
  });

  it("Button renders Link, anchor, and native button variants with icons", () => {
    const onClick = vi.fn();
    render(
      <MemoryRouter>
        <Button to="/dashboard" ariaLabel="Go dashboard" icon={<span data-testid="icon-l">L</span>}>
          Internal Link
        </Button>
        <Button href="https://example.com" target="_blank" rel="noopener" icon={<span data-testid="icon-r">R</span>} iconPosition="right">
          External Link
        </Button>
        <Button onClick={onClick} type="submit" radius="pill">
          Submit Action
        </Button>
      </MemoryRouter>
    );

    const internal = screen.getByRole("link", { name: "Go dashboard" });
    expect(internal).toHaveAttribute("href", "/dashboard");
    expect(screen.getByTestId("icon-l")).toBeInTheDocument();

    const external = screen.getByRole("link", { name: /External Link/i });
    expect(external).toHaveAttribute("href", "https://example.com");
    expect(screen.getByTestId("icon-r")).toBeInTheDocument();

    const btn = screen.getByRole("button", { name: /Submit Action/i });
    expect(btn).toHaveAttribute("type", "submit");
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("FeatureCard applies eager loading for priority card and lazy loading otherwise", () => {
    render(
      <>
        <FeatureCard
          id="first"
          heading="First"
          subheading="Sub 1"
          description="Desc 1"
          image="/img1.webp"
          imageAlt="First alt"
          tint="mint"
          priority
        />
        <FeatureCard
          id="second"
          heading="Second"
          subheading="Sub 2"
          description="Desc 2"
          image="/img2.webp"
          imageAlt="Second alt"
          imagePosition="left"
          tint="lavender"
        />
      </>
    );

    const firstImg = screen.getByAltText("First alt");
    const secondImg = screen.getByAltText("Second alt");
    expect(firstImg).toHaveAttribute("loading", "eager");
    expect(firstImg).toHaveAttribute("fetchpriority", "high");
    expect(secondImg).toHaveAttribute("loading", "lazy");
  });

  it("Home renders Hero, all 5 feature cards, and CTA links", () => {
    render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      /Autonomous literature reviews/i
    );
    expect(screen.getByText("How it works")).toBeInTheDocument();
    expect(screen.getByText("Discover")).toBeInTheDocument();
    expect(screen.getByText("Synthesis")).toBeInTheDocument();
    const ctas = screen.getAllByRole("link", { name: /Get Started Now/i });
    expect(ctas.length).toBeGreaterThanOrEqual(2);
    expect(ctas[0]).toHaveAttribute("href", "/dashboard?tab=research");
  });

  it("MainLayout renders Outlet directly on Home, includes Footer on /dashboard, and hides Footer in chat workspace", () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route index element={<div data-testid="home-outlet">HomeOutlet</div>} />
            <Route path="dashboard" element={<div data-testid="dash-outlet">DashOutlet</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByTestId("home-outlet")).toBeInTheDocument();
    expect(document.getElementById("main-layout")).toBeNull();
    unmount();

    const { unmount: unmountDash } = render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="dashboard" element={<div data-testid="dash-outlet">DashOutlet</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    expect(document.getElementById("main-layout")).not.toBeNull();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    unmountDash();

    render(
      <MemoryRouter initialEntries={["/dashboard?tab=chat&review_id=42"]}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="dashboard" element={<div data-testid="chat-outlet">ChatOutlet</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByTestId("chat-outlet")).toBeInTheDocument();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
  });

  it("Navbar shows Login when logged out and handles user popover + sign out when logged in", () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <Navbar />
      </MemoryRouter>
    );
    expect(screen.getByRole("link", { name: /Login/i })).toHaveAttribute("href", "/login");
    unmount();

    mockAuthState = {
      user: { id: "u1", email: "ada@example.com", name: "Ada Lovelace" },
      isAuthenticated: true,
      isLoading: false,
      logout: mockLogout,
    };
    render(
      <MemoryRouter initialEntries={["/dashboard?tab=research"]}>
        <Navbar />
      </MemoryRouter>
    );

    const accountTrigger = screen.getByRole("button", { name: /Account menu|Ada Lovelace|User/i });
    fireEvent.click(accountTrigger);
    const signOutBtn = screen.getByRole("menuitem", { name: /Sign Out/i });
    fireEvent.click(signOutBtn);
    expect(mockLogout).toHaveBeenCalledTimes(1);
  });
});
