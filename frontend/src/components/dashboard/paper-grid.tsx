import { CircleCheck } from "lucide-react";
import { cn } from "../../lib/utils";
import PaperSummaryCard, { type PaperSummary } from "../PaperSummaryCard";

export interface PaperGridProps {
  papers: PaperSummary[];
  selectedPaperIds: string[];
  onToggleSelect?: (id: string) => void;
  onProceed?: () => void;
  onFindMore?: () => void;
  isProceeding?: boolean;
  isFindingMore?: boolean;
  errorMessage?: string | null;
  successMessage?: string | null;
  topic?: string | null;
  className?: string;
  showActions?: boolean;
  allowSelection?: boolean;
}

export default function PaperGrid({
  papers,
  selectedPaperIds,
  onToggleSelect,
  onProceed,
  onFindMore,
  isProceeding = false,
  isFindingMore = false,
  errorMessage = null,
  successMessage = null,
  topic = null,
  className = "",
  showActions = true,
  allowSelection = true,
}: PaperGridProps) {
  const selectedCount = selectedPaperIds.length;

  // Sort candidate papers by relevance score descending (most relevant first)
  const sortedPapers = [...papers].sort((a, b) => {
    const scoreA =
      typeof a.relevanceScore === "number"
        ? a.relevanceScore <= 1
          ? a.relevanceScore * 100
          : a.relevanceScore
        : 0;
    const scoreB =
      typeof b.relevanceScore === "number"
        ? b.relevanceScore <= 1
          ? b.relevanceScore * 100
          : b.relevanceScore
        : 0;
    return scoreB - scoreA;
  });

  return (
    <div className={cn("w-full space-y-5 animate-in fade-in duration-300", className)}>
      {/* Main Candidate Papers Card Container */}
      <div className="w-full bg-white rounded-2xl border border-neutral-200/80 shadow-xs p-4 sm:p-6 md:p-7 space-y-5 sm:space-y-6">
        {/* Header: Section Title + Topic Subheading + Selected Count Badge */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-100">
          <div className="min-w-0">
            <h2 className="font-serif text-xl sm:text-2xl font-bold text-neutral-900 tracking-compact">
              Most relevant papers
            </h2>
            {topic && (
              <p className="text-xs sm:text-sm text-neutral-500 font-sans mt-1 line-clamp-2">
                Topic: <span className="font-medium text-neutral-800">{topic}</span>
              </p>
            )}
          </div>

          {/* Selected Badge (Screening mode) or Paper Count (View-only mode) */}
          {allowSelection ? (
            <div
              style={{ borderRadius: "var(--radius-sm)" }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[var(--color-pill-sky)] text-[var(--color-pill-sky-text)] shrink-0 self-start sm:self-auto"
            >
              <span>Selected</span>
              <span
                style={{ borderRadius: "calc(var(--radius-sm) - 2px)" }}
                className="bg-white px-2 py-0.5 text-neutral-900 font-bold shadow-xs"
              >
                {selectedCount}
              </span>
              <span>of {papers.length}</span>
            </div>
          ) : (
            <div
              style={{
                borderRadius: "var(--radius-sm)",
                backgroundColor: "var(--surface-muted)",
                color: "var(--text-secondary)",
                borderColor: "var(--border-default)",
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border shrink-0 self-start sm:self-auto"
            >
              <span>{papers.length}</span>
              <span>{papers.length === 1 ? "paper" : "papers"}</span>
            </div>
          )}
        </div>

        {/* Warning / Error Alert Banner */}
        {errorMessage && (
          <div
            className={cn(
              "p-3.5 sm:p-4 rounded-xl text-xs sm:text-sm flex items-start gap-2.5 animate-in fade-in duration-200",
              errorMessage.toLowerCase().includes("select")
                ? "bg-amber-50 border border-amber-200/80 text-amber-900"
                : "bg-red-50 border border-red-200/80 text-red-800"
            )}
            role="alert"
          >
            <span
              className={cn(
                "font-bold shrink-0",
                errorMessage.toLowerCase().includes("select") ? "text-amber-600" : "text-red-600"
              )}
            >
              {errorMessage.toLowerCase().includes("select") ? "⚠️" : "✕"}
            </span>
            <div className="flex-1">
              <p className="font-semibold">
                {errorMessage.toLowerCase().includes("select") ? "Selection Required" : "Approval Error"}
              </p>
              <p
                className={cn(
                  "text-xs mt-0.5",
                  errorMessage.toLowerCase().includes("select") ? "text-amber-800/90" : "text-red-700/90"
                )}
              >
                {errorMessage}
              </p>
            </div>
          </div>
        )}

        {/* Success Alert Banner: exactly matches relevance score and completed green color */}
        {successMessage && (
          <div className="p-3.5 sm:p-4 rounded-xl bg-[var(--color-success-light)] border border-[var(--color-success)]/30 text-[var(--color-success-dark)] text-xs sm:text-sm flex items-start gap-2.5 animate-in fade-in duration-200">
            <CircleCheck className="w-4 h-4 text-[var(--color-success)] shrink-0 stroke-[2.2] mt-0.5" />
            <div className="flex-1">
              <p className="font-semibold text-[var(--color-success-dark)]">Success</p>
              <p className="text-[var(--color-success-dark)]/85 text-xs mt-0.5">{successMessage}</p>
            </div>
          </div>
        )}

        {/* Reusable Paper Summary Cards List (Sorted Most Relevant First) */}
        <div className="space-y-4">
          {sortedPapers.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-neutral-200 rounded-2xl bg-neutral-50/50">
              <p className="text-sm font-medium text-neutral-600">No candidate papers found</p>
              <p className="text-xs text-neutral-400 mt-1">
                {showActions
                  ? 'Click "Find More Papers" above or refine your search query to discover candidate literature.'
                  : "No candidate papers were retained for this review."}
              </p>
            </div>
          ) : (
            sortedPapers.map((paper) => {
              const isSelected = selectedPaperIds.includes(paper.id);
              return (
                <PaperSummaryCard
                  key={paper.id}
                  paper={{
                    ...paper,
                    isSelected: allowSelection ? isSelected : false,
                  }}
                  showSelection={allowSelection}
                  onToggleSelect={allowSelection ? onToggleSelect : undefined}
                />
              );
            })
          )}
        </div>

        {/* Action Footer for Selected Papers */}
        {showActions && (onProceed || onFindMore) && (
          <div className="pt-4 border-t border-neutral-100 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-center gap-2.5 sm:gap-4">
            {onFindMore && (
              <button
                type="button"
                onClick={onFindMore}
                disabled={isFindingMore || isProceeding}
                style={{ borderRadius: "var(--radius-sm)" }}
                className={cn(
                  "w-full sm:w-auto px-4 py-2.5 text-sm font-semibold tracking-compact border border-neutral-200 transition-all shadow-xs flex items-center justify-center gap-2",
                  isFindingMore || isProceeding
                    ? "bg-neutral-100 text-neutral-400 cursor-not-allowed"
                    : "text-neutral-700 bg-white hover:bg-neutral-50 hover:text-neutral-900 cursor-pointer active:scale-95"
                )}
              >
                {isFindingMore ? (
                  <>
                    <svg className="animate-spin h-4 w-4 text-neutral-600" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                    </svg>
                    <span>Searching...</span>
                  </>
                ) : (
                  <span>Find More Papers</span>
                )}
              </button>
            )}

            {onProceed && (
              <button
                type="button"
                disabled={isProceeding}
                onClick={onProceed}
                style={{ borderRadius: "var(--radius-sm)" }}
                className={cn(
                  "w-full sm:w-auto px-5 sm:px-6 py-2.5 text-sm font-semibold tracking-compact transition-all shadow-sm flex items-center justify-center gap-2",
                  isProceeding
                    ? "bg-neutral-200 text-neutral-400 cursor-not-allowed"
                    : selectedCount > 0
                    ? "bg-neutral-900 hover:bg-black text-white hover:shadow-md cursor-pointer active:scale-95"
                    : "bg-neutral-800 hover:bg-neutral-900 text-white cursor-pointer active:scale-95"
                )}
              >
                {isProceeding ? (
                  <>
                    <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                    </svg>
                    <span>Submitting Approval...</span>
                  </>
                ) : (
                  <span>Proceed with Selected Papers ({selectedCount}) →</span>
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
