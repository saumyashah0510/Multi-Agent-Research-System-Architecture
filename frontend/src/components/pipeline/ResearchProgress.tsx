import React, { useState, useEffect, useMemo, useRef } from "react";
import { Sparkles, CircleCheck, ChevronDown, ChevronUp, RotateCcw } from "lucide-react";
import { cn } from "../../lib/utils";
import { PipelineStage, INITIAL_DEMO_STAGES } from "./types";
import { StageTimelineNode } from "./StageTimelineNode";
import { StageCard } from "./StageCard";

export interface ResearchProgressProps {
  /** Optional custom stages for real agent integration */
  stages?: PipelineStage[];
  /** Flag indicating whether the pipeline is currently executing */
  isRunning?: boolean;
  /** Flag indicating whether all pipeline stages have completed */
  isCompleted?: boolean;
  /** Active research query */
  query?: string;
  /** Flag indicating whether this is mock demonstration mode */
  isMock?: boolean;
  /** Auto start simulation */
  autoStart?: boolean;
  /** Callback fired when pipeline completes */
  onComplete?: () => void;
  /** Callback for Find More Papers button in the merged card */
  onFindMore?: () => void;
  /** Loading flag when finding more papers */
  isFindingMore?: boolean;
  /** Total papers screened */
  screenedCount?: number;
  /** Relevant papers retained */
  relevantCount?: number;
}

export const ResearchProgress: React.FC<ResearchProgressProps> = ({
  stages: customStages,
  isRunning: customIsRunning,
  isCompleted: customIsCompleted,
  query: _query,
  isMock: customIsMock,
  autoStart: _autoStart = true,
  onComplete: _onComplete,
  onFindMore,
  isFindingMore = false,
  screenedCount,
  relevantCount,
}) => {
  const isMock = customIsMock ?? false;
  const stages =
    customStages && customStages.length > 0 ? customStages : INITIAL_DEMO_STAGES;
  const isRunning = customIsRunning ?? false;
  const isCompleted = customIsCompleted ?? false;

  const [isCollapsed, setIsCollapsed] = useState(() => Boolean(isCompleted));
  const prevIsCompletedRef = useRef(isCompleted);

  useEffect(() => {
    // Automatically collapse into summary view when isCompleted transitions to true
    if (isCompleted && !prevIsCompletedRef.current) {
      setIsCollapsed(true);
    }
    prevIsCompletedRef.current = isCompleted;
  }, [isCompleted]);

  // When pipeline is completed, force all stages into completed visual state
  const displayStages: PipelineStage[] = useMemo(() => {
    if (isCompleted) {
      return stages.map((stage, idx) => {
        let result = stage.result;
        if (!result) {
          if (stage.id === "query-expansion" || idx === 0) {
            result = "Search queries generated";
          } else if (stage.id === "academic-search" || idx === 1) {
            result =
              screenedCount !== undefined && screenedCount > 0
                ? `${screenedCount} candidate papers discovered`
                : "Candidate papers discovered";
          } else if (stage.id === "relevance-screening" || idx === 2) {
            result =
              screenedCount !== undefined && screenedCount > 0
                ? `${screenedCount} papers screened · ${relevantCount ?? screenedCount} relevant papers retained`
                : "Papers screened and scored";
          }
        } else if (
          (stage.id === "relevance-screening" || idx === 2) &&
          screenedCount !== undefined &&
          screenedCount > 0
        ) {
          result = `${screenedCount} papers screened · ${relevantCount ?? screenedCount} relevant papers retained`;
        }

        if (stage.status === "failed") {
          return {
            ...stage,
            result: stage.result || "Failed",
          };
        }

        if (stage.status === "running" && isRunning) {
          return stage;
        }

        return {
          ...stage,
          status: "completed" as const,
          supportingStatus: "",
          message: null,
          detail: null,
          progress: null,
          result: result || stage.result || "Completed",
          error: null,
        };
      });
    }
    return stages;
  }, [stages, isCompleted, isRunning, screenedCount, relevantCount]);

  const completedStages = displayStages.filter((s) => s.status === "completed").length;

  // Compute dynamic summary text without any hardcoded numbers
  const dynamicSummaryText = (() => {
    const parts: string[] = [];
    if (completedStages > 0 && completedStages < displayStages.length) {
      parts.push(`${completedStages} ${completedStages === 1 ? "stage" : "stages"} finished`);
    } else {
      parts.push("Pipeline completed");
    }

    if (screenedCount !== undefined && screenedCount > 0) {
      parts.push(`${screenedCount} ${screenedCount === 1 ? "paper" : "papers"} screened`);
    }

    if (relevantCount !== undefined && relevantCount > 0) {
      parts.push(`${relevantCount} relevant ${relevantCount === 1 ? "paper" : "papers"} retained`);
    } else if (screenedCount !== undefined && screenedCount > 0) {
      parts.push("Ready for review");
    }

    return parts.join(" · ");
  })();

  const renderStagesList = () => (
    <div className="flex flex-col">
      {displayStages.map((stage, index) => {
        const isCompact = stage.status === "pending";
        return (
          <div
            key={stage.id}
            className={cn(
              "relative flex items-start gap-3 sm:gap-4 transition-all duration-300 z-10",
              isCompact ? "pb-2.5 last:pb-0" : "pb-3.5 last:pb-0"
            )}
          >
            <div className={cn("shrink-0 flex items-center justify-center", isCompact ? "pt-2" : "pt-3")}>
              <StageTimelineNode status={stage.status} />
            </div>
            <div className="flex-1 min-w-0">
              <StageCard stage={stage} index={index} isCompact={isCompact} />
            </div>
          </div>
        );
      })}
    </div>
  );

  // UNIFIED MERGED CARD VIEW (shown when pipeline is completed)
  if (isCompleted) {
    return (
      <section
        aria-label="Research Progress and Paper Status"
        className="w-full bg-white rounded-2xl border border-neutral-200/80 shadow-xs overflow-hidden transition-all duration-200 animate-in fade-in"
      >
        {/* Top Header Row: Status, Title, Matching Completed Pill, and View Details Toggle with proper spacing */}
        <div className="px-4 sm:px-7 py-4 sm:py-4.5 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <CircleCheck className="w-6 h-6 sm:w-7 sm:h-7 text-[var(--color-success)] stroke-[2.2] shrink-0" />

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                <h3 className="font-serif text-base sm:text-lg font-medium tracking-compact text-neutral-900 leading-snug">
                  Research Progress
                </h3>
                <span
                  style={{ borderRadius: "var(--radius-sm)" }}
                  className="text-xs font-semibold bg-[var(--tint-mint)] text-[var(--color-success-dark)] border border-[var(--color-success-border)] px-2.5 py-0.5 select-none"
                >
                  Completed
                </span>
              </div>
              <p className="font-sans text-xs text-neutral-500 mt-1 leading-normal tracking-normal">
                {dynamicSummaryText}
              </p>
            </div>
          </div>

          {/* Action Buttons: Find More Papers & Toggle details with proper spacing */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto">
            {onFindMore && (
              <button
                type="button"
                onClick={onFindMore}
                disabled={isFindingMore}
                title="Search academic sources for more candidate papers"
                style={{ borderRadius: "var(--radius-sm)" }}
                className={cn(
                  "min-h-[40px] sm:min-h-[32px] sm:h-8 px-4 text-xs font-semibold transition-all inline-flex items-center gap-2.5 shadow-xs cursor-pointer select-none tracking-normal",
                  isFindingMore
                    ? "bg-neutral-200 text-neutral-400 cursor-wait"
                    : "bg-neutral-900 hover:bg-black text-white active:scale-95"
                )}
              >
                {isFindingMore ? (
                  <>
                    <svg className="animate-spin h-3.5 w-3.5 text-white shrink-0" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                    </svg>
                    <span>Searching...</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>Find More Papers</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsCollapsed(!isCollapsed)}
              style={{ borderRadius: "var(--radius-sm)" }}
              className="min-h-[40px] sm:min-h-[32px] sm:h-8 inline-flex items-center gap-2 px-3.5 text-xs font-medium text-neutral-800 bg-neutral-100 hover:bg-neutral-200 active:scale-95 transition-all cursor-pointer border border-neutral-200/80 shadow-2xs select-none tracking-normal"
              aria-expanded={!isCollapsed}
              aria-label={isCollapsed ? "View details of research pipeline" : "Hide details of research pipeline"}
            >
              <span>{isCollapsed ? "View details" : "Hide details"}</span>
              {isCollapsed ? (
                <ChevronDown className="w-3.5 h-3.5 text-neutral-600 shrink-0" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5 text-neutral-600 shrink-0" />
              )}
            </button>
          </div>
        </div>

        {/* Expandable Details Body */}
        {!isCollapsed && (
          <div className="px-5 sm:px-7 pb-5 pt-2 border-t border-neutral-100 animate-in fade-in duration-200">
            <div className="mt-3">
              {renderStagesList()}
            </div>
          </div>
        )}
      </section>
    );
  }

  // ACTIVE PROCESSING / LOADING STATE
  return (
    <section
      aria-label="Research Pipeline Progress"
      className="w-full bg-white rounded-3xl border border-neutral-200/90 shadow-[0_4px_24px_rgba(0,0,0,0.03)] p-5 sm:p-7 md:p-8 transition-all"
    >
      {/* Header Row: Title, Subtitle, and Mock Indicator */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-5 border-b border-neutral-100">
        <div>
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <h2 className="font-serif text-xl sm:text-2xl font-normal tracking-compact text-neutral-900 leading-[1.1]">
              Research Progress
            </h2>
            {isRunning && (
              <span
                style={{ borderRadius: "var(--radius-sm)" }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--status-info)] bg-[var(--status-info-bg)] border border-[var(--color-pill-sky)] px-2.5 py-0.5 select-none"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-info)] animate-pulse shrink-0" />
                <span>Processing</span>
              </span>
            )}
          </div>
          <p className="font-sans text-xs sm:text-sm text-neutral-500 mt-1">
            Your literature review is being processed step by step
          </p>
        </div>

        {isMock && (
          <span
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-neutral-100 text-neutral-600 border border-neutral-200/80 shadow-2xs select-none self-start sm:self-auto"
            title="Demonstration mode: Pipeline steps are simulated locally"
          >
            <Sparkles className="w-3 h-3 text-neutral-400" aria-hidden="true" />
            Simulated progress
          </span>
        )}
      </div>

      {/* 3 Stages Stack */}
      <div className="mt-6">
        {renderStagesList()}
      </div>
    </section>
  );
};

export default ResearchProgress;
