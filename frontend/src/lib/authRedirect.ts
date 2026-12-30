export const DEFAULT_AUTH_REDIRECT = "/dashboard?tab=research";

interface LocationLike {
  pathname?: string;
  search?: string;
  hash?: string;
}

/**
 * Resolves the post-authentication destination route.
 * Ensures new sessions default to the Research page instead of Papers.
 */
export function resolvePostAuthDestination(from: unknown): string {
  if (!from) return DEFAULT_AUTH_REDIRECT;

  const rawPath =
    typeof from === "string"
      ? from
      : typeof from === "object" && from !== null
        ? `${(from as LocationLike).pathname || ""}${(from as LocationLike).search || ""}${(from as LocationLike).hash || ""}`
        : "";

  if (!rawPath) return DEFAULT_AUTH_REDIRECT;

  const lower = rawPath.toLowerCase();
  if (
    lower === "/dashboard" ||
    lower === "/papers" ||
    lower.startsWith("/papers?") ||
    lower.startsWith("/dashboard?tab=papers")
  ) {
    const queryIndex = rawPath.indexOf("?");
    if (queryIndex !== -1) {
      const params = new URLSearchParams(rawPath.slice(queryIndex + 1));
      const reviewId = params.get("review_id");
      if (reviewId) {
        return `${DEFAULT_AUTH_REDIRECT}&review_id=${encodeURIComponent(reviewId)}`;
      }
    }
    return DEFAULT_AUTH_REDIRECT;
  }

  return rawPath;
}
