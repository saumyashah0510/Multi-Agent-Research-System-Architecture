/**
 * DownstreamProgress Component (Agents 05 to 09)
 *
 * Assignee Task (Issue FE-07):
 * - Render downstream pipeline stages on /review/:reviewId
 *   (PDF Extraction, Vector Embedding, Gap Analysis, Citation Verification, Report Synthesis)
 * - Display sequential progress indicators and status animations
 * - Auto-collapse upon completion and trigger onComplete callback
 */

import React, { useState, useEffect } from "react";
import { Sparkles, CircleCheck, AlertCircle, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "../../lib/utils";
import { PipelineStage, DOWNSTREAM_PIPELINE_STAGES } from "./types";
import { StageTimelineNode } from "./StageTimelineNode";
import { StageCard } from "./StageCard";
import { useDownstreamWebSocket } from "../../hooks/useDownstreamWebSocket";

export interface DownstreamProgressProps {
  stages?: PipelineStage[];
  isRunning?: boolean;
  isCompleted?: boolean;
  initialStatus?: string;
  onComplete?: () => void;
  onFailed?: (failedStage?: string, errorMsg?: string) => void;
  className?: string;
  reviewId?: string;
  isMock?: boolean;
}

export const DownstreamProgress: React.FC<DownstreamProgressProps> = ({
  stages: customStages,
  isRunning: customIsRunning,
  isCompleted: customIsCompleted = false,
  initialStatus,
  onComplete,
  onFailed,
  className = "",
  reviewId,
  isMock = false,
}) => {
  const ws = useDownstreamWebSocket(reviewId, {
    onComplete,
    isMock,
    initialCompleted: customIsCompleted,
    initialStatus,
  });

  const stages = customStages ?? ws.stages ?? DOWNSTREAM_PIPELINE_STAGES;
  const isRunning = customIsRunning ?? ws.isRunning;
  const isCompleted = customIsCompleted || ws.isCompleted;
  const isFailed = !isCompleted && (ws.status === "FAILED" || Boolean(ws.error));

  const [isCollapsed, setIsCollapsed] = useState(isCompleted);

  useEffect(() => {
    if (isCompleted) {
      setIsCollapsed(true);
    }
  }, [isCompleted]);

  useEffect(() => {
    if (!isCompleted && onFailed) {
      const failed = stages.find((s) => s.status === "failed");
      if (failed) {
        onFailed(failed.title, failed.error || ws.error || undefined);
      } else if (ws.status === "FAILED") {
        onFailed(undefined, ws.error || undefined);
      }
    }
  }, [isCompleted, stages, ws.status, ws.error, onFailed]);

  return (
    <div
      className={cn(
        "w-full bg-white rounded-2xl border border-neutral-200/90 shadow-xs p-4 sm:p-6 transition-all duration-300",
        className
      )}
    >
      {/* Header Bar */}
      <div className="flex items-start sm:items-center justify-between gap-3 pb-4 border-b border-neutral-100">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-[var(--color-accent)]/20 flex items-center justify-center text-[var(--color-accent-dark)] shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-serif text-lg sm:text-xl font-bold text-neutral-900 tracking-compact">
                Synthesis & Deep Analysis
              </h2>
              <span
                className={cn(
                  "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold",
                  isCompleted
                    ? "bg-[var(--color-success-light)] text-[var(--color-success-dark)] border border-[var(--color-success)]/30"
                    : isFailed
                    ? "bg-red-50 text-red-700 border border-red-200"
                    : isRunning
                    ? "bg-[var(--status-info-bg)] text-[var(--status-info-text)] border border-[var(--status-info-pill)]"
                    : "bg-neutral-100 text-neutral-600 border border-neutral-200"
                )}
              >
                {isCompleted ? (
                  <>
                    <CircleCheck className="w-3 h-3 text-[var(--color-success)]" />
                    <span>Completed</span>
                  </>
                ) : isFailed ? (
                  <>
                    <AlertCircle className="w-3 h-3 text-red-600" />
                    <span>Failed</span>
                  </>
                ) : isRunning ? (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-info)] animate-pulse" />
                    <span>Processing</span>
                  </>
                ) : (
                  <span>Queued</span>
                )}
              </span>
            </div>
            <p className="text-xs text-neutral-500 mt-0.5">
              {isCompleted
                ? "All 5 downstream agents finished · Synthesis report & methodology matrix ready"
                : isFailed
                ? ws.error || "Downstream analysis encountered an issue"
                : "Extracting full-text PDFs, building vector indices, analyzing gaps, and synthesizing report"}
            </p>
          </div>
        </div>

        {/* Collapse Toggle */}
        <button
          type="button"
          onClick={() => setIsCollapsed(!isCollapsed)}
          className="p-2.5 sm:p-1.5 text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 rounded-lg transition-colors cursor-pointer shrink-0"
          aria-expanded={!isCollapsed}
          aria-label={isCollapsed ? "Expand pipeline" : "Collapse pipeline"}
        >
          {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
        </button>
      </div>

      {/* Stages List */}
      {!isCollapsed && (
        <div className="mt-5 flex flex-col">
          {stages.map((stage, index) => {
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
      )}
    </div>
  );
};

export default DownstreamProgress;
