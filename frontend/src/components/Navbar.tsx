import { useState, useEffect, useRef } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { FiUser, FiLogOut } from "react-icons/fi";
import { Menu, X } from "lucide-react";
import scholarisLogo from "../images/Scholaris_logo.png";
import { cn } from "../lib/utils";
import { useAuth } from "../context/AuthContext";

export default function Navbar() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const currentTab = (searchParams.get("tab") || "").toLowerCase();
  const isHome = location.pathname === "/";
  const { user, isAuthenticated, logout } = useAuth();

  const [isScrolled, setIsScrolled] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const signOutBtnRef = useRef<HTMLButtonElement>(null);
  const mobileNavRef = useRef<HTMLElement>(null);
  const mobileTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 15);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Dismiss user account popover on outside click or Escape key press (returning focus to trigger)
  useEffect(() => {
    if (!isMenuOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setIsMenuOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMenuOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMenuOpen]);

  // Move focus to the Sign Out button when user menu popover opens
  useEffect(() => {
    if (isMenuOpen) {
      requestAnimationFrame(() => {
        signOutBtnRef.current?.focus();
      });
    }
  }, [isMenuOpen]);

  // Close menu on navigation
  useEffect(() => {
    setIsMenuOpen(false);
    setIsMobileNavOpen(false);
  }, [location.pathname, location.search]);

  // Dismiss mobile nav drawer on outside click or Escape key press
  useEffect(() => {
    if (!isMobileNavOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        mobileNavRef.current &&
        !mobileNavRef.current.contains(target) &&
        mobileTriggerRef.current &&
        !mobileTriggerRef.current.contains(target)
      ) {
        setIsMobileNavOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMobileNavOpen(false);
        mobileTriggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMobileNavOpen]);

  const pathname = location.pathname.toLowerCase();
  const isPapers = currentTab === "papers" || pathname === "/papers";
  const isChat = currentTab === "chat" || pathname === "/chat";
  const isReport =
    !isChat &&
    (currentTab === "report" ||
      currentTab === "reports" ||
      pathname === "/report" ||
      pathname === "/reports" ||
      pathname.startsWith("/review"));
  const isResearch =
    !isHome &&
    !isPapers &&
    !isReport &&
    !isChat &&
    (currentTab === "research" ||
      pathname === "/dashboard" ||
      pathname === "/research");

  const navLinks = [
    {
      name: "Research",
      href: "/dashboard?tab=research",
      isActive: isResearch,
    },
    {
      name: "Papers",
      href: "/dashboard?tab=papers",
      isActive: isPapers,
    },
    {
      name: "Report",
      href: "/dashboard?tab=report",
      isActive: isReport,
    },

    {
      name: "Chat",
      href: "/dashboard?tab=chat",
      isActive: isChat,
    },
  ];

  return (
    <header
      className={cn(
        "sticky top-0 z-50 w-full transition-all duration-300",
        isScrolled
          ? "bg-[var(--color-surface)]/75 backdrop-blur-md border-b border-black/5 shadow-xs"
          : "bg-transparent border-b border-transparent shadow-none"
      )}
    >
      <nav
        className="w-full max-w-[var(--container-max-width)] mx-auto pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] md:pl-[max(2.5rem,env(safe-area-inset-left))] md:pr-[max(2.5rem,env(safe-area-inset-right))] lg:pl-[max(3rem,env(safe-area-inset-left))] lg:pr-[max(3rem,env(safe-area-inset-right))] py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-4 lg:gap-6"
        aria-label="Main Navigation"
      >
        {/* Brand / Logo */}
        <Link
          to="/"
          className="inline-flex items-center gap-2 sm:gap-2.5 text-[var(--color-text-primary)] no-underline select-none outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 rounded-md shrink-0"
        >
          <img
            src={scholarisLogo}
            alt="Scholaris Logo Emblem"
            className="w-6 h-6 sm:w-7 sm:h-7 md:w-8 md:h-8 object-contain"
          />
          <span
            className="font-sans-ui font-bold text-lg sm:text-xl md:text-2xl tracking-compact text-[var(--color-text-primary)]"
            style={{ letterSpacing: "-0.04em" }}
          >
            Scholaris
          </span>
        </Link>

        {/* All Other Pages: Flexible Inline Nav Links (>= 640px) */}
        {!isHome && (
          <div className="hidden sm:flex flex-1 items-center justify-center min-w-0 px-1 sm:px-2">
            <ul className="flex items-center justify-center gap-1 sm:gap-1.5 md:gap-2.5 lg:gap-4 py-0.5 list-none m-0 p-0 max-w-full">
              {navLinks.map((link) => (
                <li key={link.name} className="shrink-0">
                  <Link
                    to={link.href}
                    aria-current={link.isActive ? "page" : undefined}
                    style={{ borderRadius: "var(--radius-sm)" }}
                    className={cn(
                      "px-2.5 sm:px-3 md:px-3.5 lg:px-4 py-1.5 text-sm md:text-base tracking-compact transition-all duration-150 no-underline shrink-0 select-none inline-flex items-center justify-center whitespace-nowrap",
                      link.isActive
                        ? "bg-[var(--surface-card)] text-[var(--color-text-primary)] font-semibold shadow-xs border border-black/10"
                        : "text-[var(--text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-black/5 font-medium"
                    )}
                  >
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Right Side: User Auth Action + Mobile Hamburger Menu */}
        <div className="relative flex items-center gap-2 shrink-0">
          {isAuthenticated && user ? (
            <div className="relative">
              <button
                ref={triggerRef}
                type="button"
                onClick={() => {
                  setIsMenuOpen((prev) => !prev);
                  setIsMobileNavOpen(false);
                }}
                aria-label="User menu"
                aria-expanded={isMenuOpen}
                aria-haspopup="menu"
                style={{
                  borderRadius: "var(--radius-pill)",
                  color: "var(--text-primary)",
                  backgroundColor: "var(--surface-card)",
                  border: "1px solid var(--border-default)",
                  boxShadow: "var(--shadow-2xs)",
                }}
                className={cn(
                  "w-10 h-10 sm:w-9 sm:h-9 flex items-center justify-center transition-all cursor-pointer select-none outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2",
                  isMenuOpen
                    ? "ring-2 ring-neutral-900/10 border-neutral-400"
                    : "hover:bg-[var(--surface-muted)] hover:border-neutral-300"
                )}
              >
                <FiUser className="w-4 h-4 text-neutral-900 stroke-[2]" />
              </button>

              {/* User Account Popover */}
              {isMenuOpen && (
                <div
                  ref={popoverRef}
                  role="menu"
                  aria-label="User account menu"
                  style={{
                    backgroundColor: "var(--surface-card)",
                    border: "1px solid var(--border-default)",
                    borderRadius: "var(--radius-lg)",
                    boxShadow: "var(--shadow-container)",
                  }}
                  className="absolute right-0 top-full mt-2 w-64 max-w-[calc(100vw-2rem)] p-2.5 z-50 animate-in fade-in slide-in-from-top-2 zoom-in-95 duration-150 flex flex-col gap-1.5 select-none"
                >
                  {/* Polished User Profile Header Card */}
                  <div
                    style={{
                      backgroundColor: "var(--brand-subtle)",
                      borderRadius: "var(--radius-md)",
                      border: "1px solid var(--border-subtle)",
                    }}
                    className="p-3 flex items-center gap-3"
                  >
                    <div
                      style={{
                        backgroundColor: "var(--tint-mint)",
                        border: "1px solid var(--mint-dark)",
                        borderRadius: "var(--radius-pill)",
                        color: "var(--mint-dark)",
                      }}
                      className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 font-sans font-bold text-sm select-none"
                    >
                      {user.name
                        ? user.name.charAt(0).toUpperCase()
                        : user.email?.charAt(0).toUpperCase() || "U"}
                    </div>
                    <div className="flex flex-col min-w-0 flex-1">
                      <span
                        style={{ color: "var(--text-primary)" }}
                        className="font-sans text-sm font-semibold tracking-compact truncate leading-snug"
                        title={user.name || "User"}
                      >
                        {user.name || user.email.split("@")[0]}
                      </span>
                      <span
                        style={{ color: "var(--text-secondary)" }}
                        className="font-sans text-xs truncate mt-0.5"
                        title={user.email}
                      >
                        {user.email}
                      </span>
                    </div>
                  </div>

                  {/* Subtle Divider */}
                  <div
                    style={{ borderTop: "1px solid var(--border-subtle)" }}
                    className="my-0.5"
                  />

                  {/* Refined Action Area & Sign Out Button */}
                  <button
                    ref={signOutBtnRef}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsMenuOpen(false);
                      logout();
                    }}
                    style={{
                      borderRadius: "var(--radius-sm)",
                      fontFamily: "var(--font-sans)",
                    }}
                    className="group w-full flex items-center justify-between px-3 py-2 text-sm font-medium tracking-compact text-[var(--text-primary)] hover:text-[var(--status-error)] hover:bg-[color-mix(in_srgb,var(--status-error)_10%,transparent)] focus:bg-[color-mix(in_srgb,var(--status-error)_10%,transparent)] focus:text-[var(--status-error)] transition-colors duration-150 cursor-pointer outline-none"
                  >
                    <span>Sign Out</span>
                    <FiLogOut className="w-4 h-4 text-[var(--text-secondary)] group-hover:text-[var(--status-error)] group-focus:text-[var(--status-error)] transition-colors" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Link
              to="/login"
              style={{ borderRadius: "var(--radius-sm)" }}
              className="text-xs sm:text-sm font-semibold py-2 px-3.5 sm:px-4 bg-neutral-900 text-white hover:bg-neutral-800 transition no-underline shadow-xs cursor-pointer"
            >
              Login
            </Link>
          )}

          {/* Mobile Hamburger Trigger (< 768px on inner pages) */}
          {!isHome && (
            <button
              ref={mobileTriggerRef}
              type="button"
              onClick={() => {
                setIsMobileNavOpen((prev) => !prev);
                setIsMenuOpen(false);
              }}
              aria-label={isMobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={isMobileNavOpen}
              aria-controls="mobile-nav-menu"
              style={{
                borderRadius: "var(--radius-sm)",
                backgroundColor: "var(--surface-card)",
                border: "1px solid var(--border-default)",
                color: "var(--text-primary)",
              }}
              className="sm:hidden w-10 h-10 flex items-center justify-center hover:bg-[var(--surface-muted)] transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-black"
            >
              {isMobileNavOpen ? (
                <X className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Menu className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </nav>

      {/* Mobile Collapsible Navigation Drawer (< 640px) */}
      {!isHome && isMobileNavOpen && (
        <nav
          id="mobile-nav-menu"
          ref={mobileNavRef}
          aria-label="Main Navigation"
          style={{
            backgroundColor: "rgba(255, 255, 255, 0.97)",
            borderBottom: "1px solid var(--border-default)",
            boxShadow: "var(--shadow-container)",
          }}
          className="sm:hidden w-full backdrop-blur-md pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] py-3 animate-in fade-in slide-in-from-top-2 duration-150"
        >
          <ul className="flex flex-col gap-1 list-none m-0 p-0">
            {navLinks.map((link) => (
              <li key={link.name}>
                <Link
                  to={link.href}
                  aria-current={link.isActive ? "page" : undefined}
                  onClick={() => setIsMobileNavOpen(false)}
                  style={{ borderRadius: "var(--radius-sm)" }}
                  className={cn(
                    "block w-full px-3.5 py-2.5 text-sm tracking-compact transition-colors no-underline",
                    link.isActive
                      ? "bg-[var(--tint-mint)] text-black font-semibold border border-[var(--border-mint)]"
                      : "text-neutral-700 hover:text-black hover:bg-[var(--surface-muted)] font-medium"
                  )}
                >
                  {link.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
