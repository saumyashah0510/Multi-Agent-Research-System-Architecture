import { useState, useEffect, useRef } from "react";
import { useNavigate, useLocation, useSearchParams } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import ResearchInput, { type ResearchSearchParams } from "../components/ResearchInput";
import PaperGrid from "../components/dashboard/paper-grid";
import PastReviewsView, { type TargetSection } from "../components/dashboard/PastReviewsView";
import { type PaperSummary } from "../components/PaperSummaryCard";
import { createReviewTask, submitHumanDecision, getReviewStatus, retryReviewPipeline } from "../lib/api";
import ResearchProgress from "../components/pipeline/ResearchProgress";
import useReviewWebSocket, { normalizePaper } from "../hooks/useReviewWebSocket";
import { type ReviewHistoryItem } from "../types";
import { useAuth } from "../context/AuthContext";
import { cn } from "../lib/utils";
import ReviewChat from "../components/chat/ReviewChat";

export default function Dashboard() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { isAuthenticated } = useAuth();

  // Review session state (must be established by backend; no temporary fallback IDs)
  const [reviewId, setReviewId] = useState<string | null>(null);
  const activeReviewIdRef = useRef<string | null>(reviewId);
  activeReviewIdRef.current = reviewId;
  const reviewSelectionEpochRef = useRef(0);

  const currentTab = (searchParams.get("tab") || "").toLowerCase();
  const urlReviewId = searchParams.get("review_id");
  const pathname = location.pathname.toLowerCase();
  const isPapersRoute = currentTab === "papers" || pathname === "/papers";
  const isReportRoute =
    currentTab === "report" ||
    currentTab === "reports" ||
    pathname === "/report" ||
    pathname === "/reports";
  const isChatRoute = currentTab === "chat" || pathname === "/chat";
  const isChatDetailView = isChatRoute && Boolean(urlReviewId);
  const isNonResearchView =
    (isPapersRoute && !urlReviewId) ||
    (isChatRoute && !urlReviewId) ||
    isReportRoute;
  const isDirectPapersView = isPapersRoute && Boolean(urlReviewId);
  const targetSection: TargetSection = isChatRoute
    ? "chat"
    : isPapersRoute
      ? "papers"
      : "report";
  const [activeQuery, setActiveQuery] = useState<string>("");
  const [hasSearched, setHasSearched] = useState(false);
  const [isPipelineDone, setIsPipelineDone] = useState(false);
  const [pipelineSession, setPipelineSession] = useState(0);

  // Screened candidate papers list (initialized empty to prevent stale demo data)
  const [papers, setPapers] = useState<PaperSummary[]>([]);

  // Connect useReviewWebSocket(reviewId) to stream live events
  const ws = useReviewWebSocket(reviewId);

  // Single source of truth for selected paper IDs
  const [selectedPaperIds, setSelectedPaperIds] = useState<string[]>([]);
  const [isLoadingReview, setIsLoadingReview] = useState(false);
  const [reviewBackendStatus, setReviewBackendStatus] = useState<string | null>(null);
  const [papersMode, setPapersMode] = useState<"view" | "screening">(() => {
    const navState = location.state as { papersMode?: string } | null;
    return navState?.papersMode === "screening" ? "screening" : "view";
  });

  // Restore session from query parameters when ?review_id=... changes in the URL,
  // and always reset Research UI state to a clean search interface when no review_id is in the URL.
  useEffect(() => {
    const urlReviewId = searchParams.get("review_id");
    if (urlReviewId) {
      setReviewId((prev) => {
        if (prev !== urlReviewId) {
          setActiveQuery("");
          setPapers([]);
          setSelectedPaperIds([]);
          setApprovalError(null);
          setApprovalSuccess(null);
          setIsPipelineDone(false);
          setHasCompletedActiveWorkflow(false);
          setCompletedWorkflowReviewId(null);
          setReviewBackendStatus(null);
          return urlReviewId;
        }
        return prev;
      });
      const navState = location.state as { papersMode?: string } | null;
      setPapersMode(navState?.papersMode === "screening" ? "screening" : "view");
      setHasSearched(true);
    } else {
      reviewSelectionEpochRef.current += 1;
      setReviewId(null);
      setHasSearched(false);
      setActiveQuery("");
      setPapers([]);
      setSelectedPaperIds([]);
      setIsPipelineDone(false);
      setHasCompletedActiveWorkflow(false);
      setCompletedWorkflowReviewId(null);
      setReviewBackendStatus(null);
      setPapersMode("view");
      setApprovalError(null);
      setApprovalSuccess(null);
    }
  }, [searchParams, pathname, location.key, location.state]);

  // Fetch persisted review status and candidate papers from REST API as fallback/cache
  useEffect(() => {
    if (!reviewId) return;

    let isActive = true;
    setIsLoadingReview(true);
    if (typeof window !== "undefined") {
      localStorage.setItem("scholaris_active_review_id", reviewId);
    }
    getReviewStatus(reviewId)
      .then((res) => {
        if (!isActive || !res) return;
        if (res.user_query) {
          setActiveQuery(res.user_query);
        }
        if (Array.isArray(res.screened_papers) && res.screened_papers.length > 0) {
          const normalized = res.screened_papers
            .map((p: any, idx: number) => normalizePaper(p, idx))
            .sort((a: PaperSummary, b: PaperSummary) => (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0));
          // Apply snapshot only if local state has not already been populated by live WebSocket session
          setPapers((prev) => (prev.length === 0 ? normalized : prev));
          setSelectedPaperIds((prev) =>
            prev.length === 0
              ? normalized.filter((p: any) => p.isSelected !== false).map((p: any) => p.id)
              : prev
          );
        }
        const statusUpper = String(res.status || "").toUpperCase();
        setReviewBackendStatus(statusUpper || null);
        if (
          statusUpper === "AWAITING_USER_INPUT" ||
          statusUpper === "COMPLETED" ||
          statusUpper === "PDF_EXTRACTION" ||
          (Array.isArray(res.screened_papers) && res.screened_papers.length > 0)
        ) {
          setIsPipelineDone(true);
        }
      })
      .catch((err) => {
        if (!isActive) return;
        console.debug("Could not restore past review status from REST API:", err);
      })
      .finally(() => {
        if (isActive) {
          setIsLoadingReview(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, [reviewId]);

  // Synchronize actual screened papers from WebSocket when available for active review session
  useEffect(() => {
    if (
      reviewId &&
      ws.reviewId === reviewId &&
      ws.screenedPapers &&
      ws.screenedPapers.length > 0
    ) {
      const candidateList = [...ws.screenedPapers].sort(
        (a, b) => (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0)
      );
      setPapers(candidateList);
      setSelectedPaperIds(
        candidateList.filter((p) => p.isSelected !== false).map((p) => p.id)
      );
    }
  }, [reviewId, ws.reviewId, ws.screenedPapers]);

  // Synchronize pipeline completion / pause state
  useEffect(() => {
    if (
      reviewId &&
      ws.reviewId === reviewId &&
      (ws.isPausedForInput || ws.status === "COMPLETED")
    ) {
      setIsPipelineDone(true);
    }
  }, [reviewId, ws.reviewId, ws.isPausedForInput, ws.status]);

  // Workflow completion-routing state scoped to active review
  const [completedWorkflowReviewId, setCompletedWorkflowReviewId] = useState<string | null>(null);
  const [hasCompletedActiveWorkflow, setHasCompletedActiveWorkflow] = useState(false);

  // Reset completion-routing state when reviewId changes so subsequent reviews can trigger their own routing
  useEffect(() => {
    setHasCompletedActiveWorkflow(false);
    setCompletedWorkflowReviewId(null);
  }, [reviewId]);

  // When all 3 stages finish in the active search workflow, redirect to the Papers view on completion transition
  useEffect(() => {
    if (
      !isChatRoute &&
      !isReportRoute &&
      hasSearched &&
      isPipelineDone &&
      papers.length > 0 &&
      reviewId &&
      !isPapersRoute &&
      (!hasCompletedActiveWorkflow || completedWorkflowReviewId !== reviewId)
    ) {
      setHasCompletedActiveWorkflow(true);
      setCompletedWorkflowReviewId(reviewId);
      navigate(`/dashboard?tab=papers&review_id=${encodeURIComponent(reviewId)}`, {
        state: { papersMode: "screening" },
      });
    }
  }, [
    isChatRoute,
    isReportRoute,
    hasSearched,
    isPipelineDone,
    papers.length,
    reviewId,
    isPapersRoute,
    hasCompletedActiveWorkflow,
    completedWorkflowReviewId,
    navigate,
  ]);

  // Approval submission state
  const [isProceeding, setIsProceeding] = useState(false);
  const [isFindingMore, setIsFindingMore] = useState(false);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [approvalSuccess, setApprovalSuccess] = useState<string | null>(null);

  const handleSearch = async (params: ResearchSearchParams) => {
    if (!isAuthenticated) {
      navigate("/login", { state: { from: location } });
      return;
    }

    // Advance selection epoch so pending retries become stale
    const currentEpoch = ++reviewSelectionEpochRef.current;

    setActiveQuery(params.query);
    setHasSearched(true);
    setIsPipelineDone(false);
    setPipelineSession((prev) => prev + 1);

    // Reset candidates and selection when starting a new search
    setPapers([]);
    setSelectedPaperIds([]);
    setApprovalError(null);
    setApprovalSuccess(null);
    setHasCompletedActiveWorkflow(false);
    setCompletedWorkflowReviewId(null);

    // Call backend API createReviewTask to obtain the real review_id
    try {
      const res = await createReviewTask(params.query, params.max_papers || 10);
      if (currentEpoch !== reviewSelectionEpochRef.current) return;
      if (res && res.review_id) {
        setReviewId(res.review_id);
        if (typeof window !== "undefined") {
          localStorage.setItem("scholaris_active_review_id", res.review_id);
        }
      } else if (params.review_id) {
        setReviewId(params.review_id);
        if (typeof window !== "undefined") {
          localStorage.setItem("scholaris_active_review_id", params.review_id);
        }
      } else {
        setReviewId(null);
        setHasSearched(false);
        setApprovalError("Failed to initialize review session. Please try searching again.");
      }
    } catch (err: any) {
      if (currentEpoch !== reviewSelectionEpochRef.current) return;
      console.warn("Could not initiate backend review task:", err);
      if (
        err?.message?.includes("401") ||
        err?.message?.toLowerCase()?.includes("unauthorized") ||
        err?.message?.toLowerCase()?.includes("token")
      ) {
        navigate("/login", { state: { from: location } });
        return;
      }
      if (params.review_id) {
        setReviewId(params.review_id);
      } else {
        // Keep review ID null when creation fails, restore search form, and show an error
        setReviewId(null);
        setHasSearched(false);
        const message = err instanceof Error ? err.message : "Failed to initiate backend review task";
        setApprovalError(`Could not establish review session: ${message}.`);
      }
    }
  };

  const togglePaperSelection = (id: string) => {
    setApprovalError(null);
    setSelectedPaperIds((prev) =>
      prev.includes(id) ? prev.filter((pId) => pId !== id) : [...prev, id]
    );
  };

  const handleProceed = async () => {
    // Prevent approval until a valid review session exists
    if (!reviewId) {
      setApprovalError("No confirmed review session found. Please start a valid research search first.");
      return;
    }

    // Require at least 1 paper selected; if none selected, show an inline warning alert
    if (selectedPaperIds.length === 0) {
      setApprovalError("Please select at least one paper before proceeding.");
      return;
    }

    setIsProceeding(true);
    setApprovalError(null);
    setApprovalSuccess(null);

    try {
      // Dispatch submitHumanDecision(reviewId, selectedPaperIds, "continue")
      await submitHumanDecision(reviewId, selectedPaperIds, "continue");

      // On HTTP 200 response from approval endpoint, clear local error states and redirect
      setApprovalError(null);
      navigate(`/review/${reviewId}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to submit paper approvals";
      setApprovalError(message);
    } finally {
      setIsProceeding(false);
    }
  };

  // Unified Find More Papers action
  const handleFindMore = async () => {
    // Prevent find more until a valid review session exists
    if (!reviewId) {
      setApprovalError("Cannot search for additional papers without a confirmed review session.");
      return;
    }

    const capturedReviewId = reviewId;
    setIsFindingMore(true);
    setApprovalError(null);
    setApprovalSuccess(null);

    try {
      await submitHumanDecision(capturedReviewId, [], "find_more");

      // Verify the request's review is still active before applying success-state changes or navigating
      if (activeReviewIdRef.current !== capturedReviewId) {
        return;
      }

      // Reset pipeline and candidates only after a successful submission
      setPipelineSession((prev) => prev + 1);
      setIsPipelineDone(false);
      setPapers([]);
      setSelectedPaperIds([]);
      setHasCompletedActiveWorkflow(false);
      setCompletedWorkflowReviewId(null);
      setApprovalSuccess("Searching academic repositories for additional papers...");

      // If Find More was triggered from the dedicated Papers view, switch to the research workflow view
      if (isDirectPapersView) {
        setHasSearched(true);
        navigate(`/dashboard?tab=research&review_id=${encodeURIComponent(capturedReviewId)}`);
      }
    } catch (err) {
      if (activeReviewIdRef.current !== capturedReviewId) {
        return;
      }
      // Display the error and do NOT reset the pipeline display on failure
      const message = err instanceof Error ? err.message : "Failed to request additional papers";
      setApprovalError(`Failed to request more papers: ${message}`);
    } finally {
      if (activeReviewIdRef.current === capturedReviewId) {
        setIsFindingMore(false);
      }
    }
  };

  const isUpstreamApprovalStage = (stageName?: string | null): boolean => {
    if (!stageName) return false;
    const s = String(stageName).toLowerCase().replace(/[\s-]/g, "_");
    return (
      s.includes("query_expansion") ||
      s.includes("discovery") ||
      s.includes("search") ||
      s.includes("screen") ||
      s.includes("approval") ||
      s.includes("awaiting") ||
      s.includes("interrupt")
    );
  };

  const openApprovalView = (review: ReviewHistoryItem) => {
    setActiveQuery(review.query);
    setPapers([]);
    setSelectedPaperIds([]);
    setApprovalError(null);
    setApprovalSuccess(null);
    setIsPipelineDone(false);
    setHasCompletedActiveWorkflow(false);
    setCompletedWorkflowReviewId(null);
    setReviewId(review.id);
    setHasSearched(true);
    navigate(`/dashboard?tab=research&review_id=${encodeURIComponent(review.id)}`);
  };

  const handleSelectPastReview = async (review: ReviewHistoryItem) => {
    const currentEpoch = ++reviewSelectionEpochRef.current;

    if (review.status === "failed") {
      const stageIdentifier =
        review.failed_stage ||
        review.stage ||
        review.current_step ||
        review.raw_status ||
        null;

      if (isUpstreamApprovalStage(stageIdentifier)) {
        try {
          await retryReviewPipeline(review.id);
          if (currentEpoch !== reviewSelectionEpochRef.current) return;
          openApprovalView(review);
          return;
        } catch {
          if (currentEpoch !== reviewSelectionEpochRef.current) return;
          navigate(`/review/${encodeURIComponent(review.id)}`);
          return;
        }
      }

      navigate(`/review/${encodeURIComponent(review.id)}`);
      return;
    }

    if (targetSection === "chat") {
      setActiveQuery(review.query);
      setReviewId(review.id);
      const basePath = pathname === "/chat" ? "/chat" : "/dashboard";
      const tabParam = pathname === "/chat" ? "" : "tab=chat&";
      navigate(`${basePath}?${tabParam}review_id=${encodeURIComponent(review.id)}`);
      return;
    }

    if (targetSection === "papers") {
      setActiveQuery(review.query);
      setPapers([]);
      setSelectedPaperIds([]);
      setApprovalError(null);
      setApprovalSuccess(null);
      setIsPipelineDone(true);
      setReviewId(review.id);
      setPapersMode("view");
      const basePath = pathname === "/papers" ? "/papers" : "/dashboard";
      const tabParam = pathname === "/papers" ? "" : "tab=papers&";
      navigate(`${basePath}?${tabParam}review_id=${encodeURIComponent(review.id)}`, {
        state: { papersMode: "view" },
      });
      return;
    }

    if (review.status === "awaiting_approval") {
      setActiveQuery(review.query);
      setPapers([]);
      setSelectedPaperIds([]);
      setApprovalError(null);
      setApprovalSuccess(null);
      setIsPipelineDone(true);
      setReviewId(review.id);
      setPapersMode("screening");
      navigate(`/dashboard?tab=papers&review_id=${encodeURIComponent(review.id)}`, {
        state: { papersMode: "screening" },
      });
      return;
    }

    navigate(`/review/${encodeURIComponent(review.id)}`);
  };

  const handleBackToPastReviews = () => {
    reviewSelectionEpochRef.current += 1;
    setReviewId(null);
    setPapers([]);
    setSelectedPaperIds([]);
    if (isChatRoute) {
      const basePath = pathname === "/chat" ? "/chat" : "/dashboard?tab=chat";
      navigate(basePath);
      return;
    }
    const basePath = pathname === "/papers" ? "/papers" : "/dashboard?tab=papers";
    navigate(basePath);
  };

  const isPapersDetailView = isPapersRoute && Boolean(reviewId);
  const hasLiveWsStatus = Boolean(
    reviewId && ws.reviewId === reviewId && ws.status !== "PENDING"
  );
  const isValidationPending = hasLiveWsStatus
    ? Boolean(ws.isPausedForInput || ws.status === "AWAITING_USER_INPUT")
    : Boolean(
        reviewBackendStatus === "AWAITING_USER_INPUT" ||
          reviewBackendStatus === "AWAITING_APPROVAL"
      );
  const isScreeningMode = papersMode === "screening";

  return (
    <div
      id="dashboard-page"
      style={!isChatDetailView ? { maxWidth: "1080px" } : undefined}
      className={cn(
        "w-full mx-auto flex flex-col items-center px-3 sm:px-6",
        isChatDetailView
          ? "max-w-7xl h-full flex-1 min-h-0 overflow-hidden pt-1 pb-2 sm:pt-1.5 sm:pb-2.5"
          : "max-w-4xl min-h-[calc(100dvh-3.75rem)] pb-12 sm:pb-16"
      )}
    >
      {isChatDetailView ? (
        <div className="w-full flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Top Bar with Back Button */}
          <div className="w-full mb-2 shrink-0 flex items-center">
            <button
              type="button"
              onClick={handleBackToPastReviews}
              style={{
                borderRadius: "var(--radius-sm)",
                backgroundColor: "var(--surface-card)",
                borderColor: "var(--border-default)",
                color: "var(--text-primary)",
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border hover:bg-[var(--surface-muted)] transition-colors shadow-2xs cursor-pointer select-none"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to past reviews</span>
            </button>
          </div>

          {/* Viewport-Locked Two-Column Chat Workspace */}
          <div className="w-full flex-1 min-h-0 overflow-hidden">
            <ReviewChat
              reviewId={urlReviewId || reviewId || undefined}
              topic={activeQuery || undefined}
              onBackToPastReviews={handleBackToPastReviews}
              onSelectReviewSession={(selectedId, selectedTopic) => {
                setReviewId(selectedId);
                if (selectedTopic) setActiveQuery(selectedTopic);
                const basePath = pathname === "/chat" ? "/chat" : "/dashboard";
                const tabParam = pathname === "/chat" ? "" : "tab=chat&";
                navigate(`${basePath}?${tabParam}review_id=${encodeURIComponent(selectedId)}`);
              }}
              onStartNewChat={() => {
                setReviewId(null);
                setActiveQuery("");
                const basePath = pathname === "/chat" ? "/chat" : "/dashboard?tab=chat";
                navigate(basePath);
              }}
            />
          </div>
        </div>
      ) : isPapersDetailView ? (
        /* Papers Tab - Selected Review Papers View (No search box, No redirect) */
        <div
          style={{ maxWidth: "1080px" }}
          className="w-full max-w-4xl mx-auto flex flex-col items-start pt-6 sm:pt-8 animate-in fade-in duration-300"
        >
          {/* 1. Topic Title Header + Back Button */}
          <div className="w-full mb-6">
            <button
              type="button"
              onClick={handleBackToPastReviews}
              style={{
                borderRadius: "var(--radius-sm)",
                backgroundColor: "var(--surface-card)",
                borderColor: "var(--border-default)",
                color: "var(--text-primary)",
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border hover:bg-[var(--surface-muted)] transition-colors shadow-2xs cursor-pointer mb-3 select-none"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to past reviews</span>
            </button>

            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-neutral-900 tracking-compact break-words">
              Topic: {activeQuery || "Literature Review"}
            </h1>
          </div>

          {/* 2. Research Progress Card (Completed state, toggleable details) */}
          <div className="w-full mb-6">
            <ResearchProgress
              key={`papers-progress-${reviewId}`}
              query={activeQuery}
              stages={reviewId ? ws.stages : undefined}
              isRunning={false}
              isCompleted={true}
              screenedCount={papers.length}
              relevantCount={selectedPaperIds.length}
              isMock={false}
              autoStart={false}
            />
          </div>

          {/* 3. Most Relevant Papers List Container and Paper Cards */}
          {isLoadingReview && papers.length === 0 ? (
            <div className="w-full bg-white rounded-2xl border border-neutral-200/80 p-10 flex items-center justify-center gap-2.5 text-sm text-neutral-500 shadow-xs">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--status-info)]" />
              <span>Loading review papers...</span>
            </div>
          ) : (
            <div className="w-full space-y-4 animate-in fade-in duration-300">
              {!isScreeningMode && isValidationPending && (
                <div
                  style={{
                    backgroundColor: "var(--status-warning-bg)",
                    borderColor: "var(--border-default)",
                    borderRadius: "var(--radius-lg)",
                    color: "var(--status-warning-text)",
                  }}
                  className="w-full border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs"
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold">
                      Validation pending for this review
                    </p>
                    <p className="text-xs opacity-90">
                      Viewing historical papers in read-only mode. Resume review to restore screening controls and continue the pipeline.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPapersMode("screening")}
                    style={{
                      borderRadius: "var(--radius-sm)",
                      backgroundColor: "var(--text-primary)",
                      color: "var(--surface-card)",
                    }}
                    className="px-4 py-2 text-xs sm:text-sm font-semibold shrink-0 hover:opacity-90 transition-opacity cursor-pointer self-start sm:self-auto"
                  >
                    Resume Review
                  </button>
                </div>
              )}

              {isScreeningMode && isValidationPending && (
                <div
                  style={{
                    backgroundColor: "var(--status-info-bg)",
                    borderColor: "var(--color-pill-sky)",
                    borderRadius: "var(--radius-md)",
                    color: "var(--status-info-text)",
                  }}
                  className="w-full border px-4 py-2.5 text-xs sm:text-sm font-medium flex items-center justify-between gap-2"
                >
                  <span>Validation Status: Awaiting your paper selection to continue the pipeline.</span>
                </div>
              )}

              <PaperGrid
                papers={papers}
                selectedPaperIds={selectedPaperIds}
                onToggleSelect={isScreeningMode ? togglePaperSelection : undefined}
                onProceed={isScreeningMode ? handleProceed : undefined}
                onFindMore={isScreeningMode ? handleFindMore : undefined}
                isProceeding={isProceeding}
                isFindingMore={isFindingMore}
                errorMessage={approvalError}
                successMessage={approvalSuccess}
                topic={activeQuery}
                allowSelection={isScreeningMode}
                showActions={isScreeningMode}
              />
            </div>
          )}
        </div>
      ) : isNonResearchView ? (
        <PastReviewsView
          targetSection={targetSection}
          onSelectReview={handleSelectPastReview}
          onStartNewResearch={() => navigate("/dashboard?tab=research")}
        />
      ) : (
        <AnimatePresence mode="wait">
          {!hasSearched ? (
            /* Initial Screen: Headline and Search Input positioned with balanced upper spacing */
            <motion.div
              key="welcome-view"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16, transition: { duration: 0.25, ease: "easeInOut" } }}
              transition={{ duration: 0.3 }}
              className="w-full flex-1 flex flex-col items-center justify-start pt-[8dvh] sm:pt-[14dvh] md:pt-[16dvh] [@media(max-height:540px)]:pt-4 pb-10 sm:pb-16"
            >
              {/* Welcome Headline */}
              <div className="text-center max-w-3xl mx-auto px-2 sm:px-4 flex flex-col items-center mb-8 sm:mb-14 md:mb-20 [@media(max-height:540px)]:mb-5">
                <h1 className="font-serif text-3xl sm:text-5xl md:text-6xl font-normal text-neutral-900 tracking-tight leading-none">
                  Welcome,
                </h1>
                <p className="font-serif text-xl sm:text-3xl md:text-4xl font-normal text-neutral-800 tracking-tight leading-snug mt-2 sm:mt-3">
                  What are you curious about?
                </p>
              </div>

              {/* Main Research Search Card */}
              <div
                style={{ maxWidth: "860px" }}
                className="w-full max-w-2xl mx-auto space-y-3"
              >
                <ResearchInput
                  key={`welcome-input-${location.key}`}
                  initialQuery=""
                  onSearch={handleSearch}
                  isLoading={false}
                />
                {approvalError && !hasSearched && (
                  <div
                    className="p-3.5 rounded-xl text-xs sm:text-sm bg-red-50 border border-red-200/80 text-red-800 flex items-start gap-2.5 animate-in fade-in"
                    role="alert"
                  >
                    <span className="font-bold text-red-600 shrink-0">✕</span>
                    <p className="flex-1">{approvalError}</p>
                  </div>
                )}
              </div>
            </motion.div>
          ) : (
            /* Workflow State: Query Message Bubble followed by Pipeline and Paper Approval Grid */
            <motion.div
              key="workflow-view"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
              className="w-full flex flex-col items-center pt-8 sm:pt-10"
            >
              {/* Main Research Search Card / Active Query Bubble */}
              <div className="w-full mb-5">
                <ResearchInput
                  initialQuery={activeQuery}
                  onSearch={handleSearch}
                  isLoading={false}
                  isSearchingActive={true}
                />
              </div>

              {/* Research Progress Pipeline */}
              <div className="w-full mb-5">
                <ResearchProgress
                  key={`pipeline-session-${pipelineSession}-${activeQuery}`}
                  query={activeQuery}
                  stages={reviewId ? ws.stages : undefined}
                  isRunning={
                    reviewId
                      ? ws.isConnected &&
                        !ws.isPausedForInput &&
                        ws.status !== "COMPLETED" &&
                        !isPipelineDone
                      : undefined
                  }
                  isCompleted={
                    reviewId
                      ? ws.isPausedForInput || ws.status === "COMPLETED" || isPipelineDone
                      : isPipelineDone
                  }
                  screenedCount={papers.length}
                  relevantCount={selectedPaperIds.length}
                  isMock={false}
                  autoStart={false}
                  onComplete={() => setIsPipelineDone(true)}
                  onFindMore={handleFindMore}
                  isFindingMore={isFindingMore}
                />
              </div>

              {/* Completed Search Results (Paper Approval Grid on the SAME page) */}
              {isPipelineDone && (
                <div className="w-full space-y-4 animate-in fade-in duration-300">
                  <PaperGrid
                    papers={papers}
                    selectedPaperIds={selectedPaperIds}
                    onToggleSelect={togglePaperSelection}
                    onProceed={handleProceed}
                    onFindMore={handleFindMore}
                    isProceeding={isProceeding}
                    isFindingMore={isFindingMore}
                    errorMessage={approvalError}
                    successMessage={approvalSuccess}
                    topic={activeQuery}
                  />
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  );
}
