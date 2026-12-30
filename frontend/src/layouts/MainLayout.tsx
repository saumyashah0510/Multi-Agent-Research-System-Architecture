import { Outlet, useLocation } from "react-router-dom";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { cn } from "../lib/utils";
import { isLocalPreviewEnabled } from "../lib/localPreview";

export default function MainLayout() {
  const location = useLocation();
  const isHome = location.pathname === "/";
  const searchParams = new URLSearchParams(location.search);
  const hasReviewId = Boolean(searchParams.get("review_id"));
  const isChatWorkspace =
    (location.pathname.toLowerCase() === "/chat" ||
      (searchParams.get("tab") || "").toLowerCase() === "chat") &&
    hasReviewId;

  if (isHome) {
    return <Outlet />;
  }

  return (
    <div
      id="main-layout"
      className={cn(
        "flex flex-col font-sans-ui text-neutral-900",
        isChatWorkspace ? "h-dvh max-h-dvh overflow-hidden" : "min-h-dvh"
      )}
      style={{
        backgroundColor: "var(--color-surface)",
        background: "var(--gradient-page-bg)",
      }}
    >
      <Navbar />
      {isLocalPreviewEnabled() && (
        <div
          data-testid="local-preview-banner"
          className="w-full px-4 py-1.5 text-center text-xs font-medium bg-amber-50 text-amber-900 border-b border-amber-200"
        >
          Local Development Preview Mode (localhost only) — mock preview data is used when the backend API is unavailable.
        </div>
      )}
      <main className={cn("flex-1 w-full flex flex-col min-h-0", isChatWorkspace && "overflow-hidden")}>
        <Outlet />
      </main>
      {!isChatWorkspace && <Footer />}
    </div>
  );
}
