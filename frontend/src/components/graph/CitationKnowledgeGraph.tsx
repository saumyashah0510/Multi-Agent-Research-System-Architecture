/**
 * CitationKnowledgeGraph Component
 *
 * Implements Issue [FE-14] + Graph Readability, Multi-Edge & Citation Enhancements:
 * - Density-adaptive D3 force simulation preventing node overlap for small (3-10) and dense (50-70) graphs
 * - Multi-edge curved SVG <path> rendering so parallel relationships between the same two papers never overlap
 * - Distinct relationship styles + directional arrows (direct_citation: solid arrow, co_authorship: dashed, thematic_similarity: dotted)
 * - Interactive relationship filters without recreating the D3 simulation
 * - Categorical cluster colors (#3B82F6, #10B981, #8B5CF6, #F59E0B, #EC4899, #06B6D4, #94A3B8 isolated)
 * - Paper Inspector with incoming/outgoing direct citations (when API provides verified citation data)
 */

import React, { useEffect, useState, useRef, useMemo, useCallback, useId } from "react";
import * as d3 from "d3";
import {
  Network,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  ExternalLink,
  Loader2,
  AlertCircle,
  FileText,
  User,
  Calendar,
  Layers,
  X,
  Bookmark,
  ArrowUpRight,
  ArrowDownLeft,
} from "lucide-react";
import { fetchReviewGraph } from "../../lib/api";
import { CitationGraphResponse, GraphLink, GraphNode } from "../../types";

interface CitationKnowledgeGraphProps {
  reviewId: string;
}

export type RelationshipType = "direct_citation" | "co_authorship" | "thematic_similarity";

interface RenderedGraphLink extends GraphLink {
  edgeKey: string;
  normalizedType: string;
  pairIndex: number;
  pairTotal: number;
}

// Categorical palette for thematic clusters (FE-14 mandatory specification)
export const CLUSTER_COLORS = [
  "#3B82F6", // Blue
  "#10B981", // Emerald
  "#8B5CF6", // Purple
  "#F59E0B", // Amber
  "#EC4899", // Pink
  "#06B6D4", // Cyan
];

// Neutral grey color for isolated nodes (zero valid connections)
export const ISOLATED_NODE_COLOR = "#94A3B8";

const DEFAULT_COLOR = "#3B82F6";

const RELATIONSHIP_STYLES: Record<
  RelationshipType,
  {
    label: string;
    stroke: string;
    dashArray: string | null;
    width: number;
  }
> = {
  direct_citation: {
    label: "Direct Citation",
    stroke: "#2563EB",
    dashArray: null,
    width: 2.2,
  },
  co_authorship: {
    label: "Co-authorship",
    stroke: "#0F766E",
    dashArray: "6,4",
    width: 1.9,
  },
  thematic_similarity: {
    label: "Thematic Similarity",
    stroke: "#64748B",
    dashArray: "2,4",
    width: 1.6,
  },
};

function getEndpointId(endpoint: string | GraphNode): string {
  return typeof endpoint === "object" && endpoint !== null ? endpoint.id : String(endpoint);
}

function getNormalizedRelType(rawType?: string): string {
  if (!rawType) return "thematic_similarity";
  return rawType.trim().toLowerCase();
}

function getEdgeStyle(rawType?: string, weight?: number) {
  const norm = getNormalizedRelType(rawType);
  if (norm === "direct_citation") {
    return {
      ...RELATIONSHIP_STYLES.direct_citation,
      width: Math.max(2.0, (weight ?? 0.9) * 2.5),
    };
  }
  if (norm === "co_authorship") {
    return {
      ...RELATIONSHIP_STYLES.co_authorship,
      width: Math.max(1.7, (weight ?? 0.8) * 2.2),
    };
  }
  return {
    ...RELATIONSHIP_STYLES.thematic_similarity,
    width: Math.max(1.4, (weight ?? 0.6) * 2.1),
  };
}

/**
 * Extracts all unique trimmed thematic cluster names assigned to a node,
 * supporting both single `cluster` and multi-cluster `clusters` fields.
 */
function getNodeClusters(node: GraphNode): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const add = (val: unknown) => {
    if (typeof val !== "string") return;
    const trimmed = val.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  };
  if (Array.isArray(node.clusters)) {
    node.clusters.forEach(add);
  }
  add(node.cluster);
  return result;
}

/**
 * Calculates spatial centroid target coordinates for a node's thematic cluster.
 * Adapts cluster orbit radius to graph size and viewport dimensions.
 */
function getClusterTarget(
  node: GraphNode,
  width: number,
  height: number,
  clusters: string[],
  nodeCount: number
): { x: number; y: number } {
  const centerX = width / 2;
  const centerY = height / 2;
  const primaryCluster = getNodeClusters(node)[0];
  if (!primaryCluster || clusters.length === 0) {
    return { x: centerX, y: centerY };
  }
  const idx = clusters.indexOf(primaryCluster);
  if (idx < 0) {
    return { x: centerX, y: centerY };
  }
  const rxScale = nodeCount <= 12 ? 0.24 : 0.31;
  const ryScale = nodeCount <= 12 ? 0.24 : 0.29;
  const rx = Math.max(60, width * rxScale - 24);
  const ry = Math.max(50, height * ryScale - 24);
  const angle = (idx / clusters.length) * 2 * Math.PI - Math.PI / 2;
  return {
    x: centerX + rx * Math.cos(angle),
    y: centerY + ry * Math.sin(angle),
  };
}

function getSimulationParams(nodeCount: number, width: number, height: number) {
  const minDim = Math.max(260, Math.min(width, height));
  const safeCount = Math.max(1, nodeCount);
  const collideRadius =
    minDim < 420
      ? safeCount > 45
        ? 16
        : 18
      : safeCount <= 15
        ? 30
        : safeCount <= 40
          ? 25
          : 22;
  const chargeStrength =
    minDim < 420
      ? -Math.min(130, 55 + safeCount * 0.9)
      : -Math.min(260, 120 + safeCount * 1.8);
  const linkDistance =
    safeCount <= 12
      ? Math.max(85, Math.min(120, minDim * 0.22))
      : minDim < 420
        ? 62
        : Math.min(108, 72 + safeCount * 0.45);
  const clusterStrength =
    minDim < 420 && safeCount > 40 ? 0.07 : safeCount <= 12 ? 0.16 : 0.18;
  return { collideRadius, chargeStrength, linkDistance, clusterStrength };
}

/**
 * Builds SVG path data for an edge.
 * - Single edge between two nodes renders cleanly along the chord.
 * - Multiple edges between the same pair curve symmetrically using quadratic Bezier offsets.
 * - Direct citation edges stop cleanly at the target node's circle border so arrowheads stay visible.
 */
function buildEdgePath(
  d: RenderedGraphLink,
  selectedNodeId: string | null
): string {
  const s = d.source as GraphNode;
  const t = d.target as GraphNode;
  const sx = typeof s === "object" && Number.isFinite(s.x) ? (s.x as number) : 0;
  const sy = typeof s === "object" && Number.isFinite(s.y) ? (s.y as number) : 0;
  const tx = typeof t === "object" && Number.isFinite(t.x) ? (t.x as number) : 0;
  const ty = typeof t === "object" && Number.isFinite(t.y) ? (t.y as number) : 0;

  const dx = tx - sx;
  const dy = ty - sy;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-3) {
    return `M${sx},${sy}L${tx},${ty}`;
  }

  const sId = getEndpointId(d.source);
  const tId = getEndpointId(d.target);
  const targetRadius = tId === selectedNodeId ? 18 : 14;
  const arrowPad = d.normalizedType === "direct_citation" ? targetRadius + 5 : 0;

  const ux = dx / dist;
  const uy = dy / dist;
  const ex = dist > arrowPad + 4 ? tx - ux * arrowPad : tx;
  const ey = dist > arrowPad + 4 ? ty - uy * arrowPad : ty;

  if (d.pairTotal <= 1) {
    return `M${sx},${sy}L${ex},${ey}`;
  }

  // Canonical direction ensures parallel edges separate symmetrically regardless of source/target order
  const canonicalSign = sId < tId ? 1 : -1;
  const curveStep = Math.min(34, Math.max(20, dist * 0.18));
  const offset = (d.pairIndex - (d.pairTotal - 1) / 2) * curveStep * canonicalSign;

  if (Math.abs(offset) < 0.5) {
    return `M${sx},${sy}L${ex},${ey}`;
  }

  const nx = -uy;
  const ny = ux;
  const mx = (sx + ex) / 2 + nx * offset;
  const my = (sy + ey) / 2 + ny * offset;

  return `M${sx},${sy}Q${mx},${my} ${ex},${ey}`;
}

export const CitationKnowledgeGraph: React.FC<CitationKnowledgeGraphProps> = ({
  reviewId,
}) => {
  const instanceId = useId().replace(/:/g, "");
  const [data, setData] = useState<CitationGraphResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [selectedCluster, setSelectedCluster] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({
    width: 800,
    height: 500,
  });
  const [activeFilters, setActiveFilters] = useState<Record<RelationshipType, boolean>>({
    direct_citation: true,
    co_authorship: true,
    thematic_similarity: true,
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const simulationRef = useRef<d3.Simulation<GraphNode, RenderedGraphLink> | null>(null);
  const dimensionsRef = useRef(dimensions);
  const selectedNodeRef = useRef<GraphNode | null>(null);
  const hoveredNodeRef = useRef<GraphNode | null>(null);
  const selectedClusterRef = useRef<string | null>(null);
  const activeFiltersRef = useRef(activeFilters);
  const highlightFnRef = useRef<((node: GraphNode | null) => void) | null>(null);
  const applyClusterHighlightFnRef = useRef<(() => void) | null>(null);
  const updateLabelsFnRef = useRef<((selected: GraphNode | null) => void) | null>(null);
  const applyFiltersFnRef = useRef<(() => void) | null>(null);

  // Deduplicate edges, filter dangling/self-loop links, and compute multi-edge curve indices
  const preparedLinks = useMemo<RenderedGraphLink[]>(() => {
    if (!data?.nodes || !data?.links) return [];
    const validIds = new Set(data.nodes.map((n) => n.id));
    const seen = new Set<string>();
    const deduped: Array<Omit<RenderedGraphLink, "pairIndex" | "pairTotal">> = [];

    for (const raw of data.links) {
      const sId = getEndpointId(raw.source);
      const tId = getEndpointId(raw.target);
      if (!validIds.has(sId) || !validIds.has(tId) || sId === tId) {
        continue;
      }
      const normType = getNormalizedRelType(raw.type);
      const isDirected = normType === "direct_citation";
      const edgeKey = isDirected
        ? `${sId}->${tId}::${normType}`
        : `${sId < tId ? sId : tId}--${sId < tId ? tId : sId}::${normType}`;
      if (seen.has(edgeKey)) {
        continue;
      }
      seen.add(edgeKey);
      deduped.push({
        ...raw,
        source: sId,
        target: tId,
        edgeKey,
        normalizedType: normType,
      });
    }

    const pairGroups = new Map<string, Array<Omit<RenderedGraphLink, "pairIndex" | "pairTotal">>>();
    for (const edge of deduped) {
      const sId = String(edge.source);
      const tId = String(edge.target);
      const pairKey = sId < tId ? `${sId}::${tId}` : `${tId}::${sId}`;
      const list = pairGroups.get(pairKey) || [];
      list.push(edge);
      pairGroups.set(pairKey, list);
    }

    const result: RenderedGraphLink[] = [];
    for (const group of pairGroups.values()) {
      group.forEach((edge, idx) => {
        result.push({
          ...edge,
          pairIndex: idx,
          pairTotal: group.length,
        });
      });
    }
    return result;
  }, [data]);

  const relationshipCounts = useMemo(() => {
    const counts: Record<RelationshipType, number> = {
      direct_citation: 0,
      co_authorship: 0,
      thematic_similarity: 0,
    };
    for (const l of preparedLinks) {
      if (l.normalizedType === "direct_citation") counts.direct_citation += 1;
      else if (l.normalizedType === "co_authorship") counts.co_authorship += 1;
      else counts.thematic_similarity += 1;
    }
    return counts;
  }, [preparedLinks]);

  const hasDirectCitations = relationshipCounts.direct_citation > 0;

  const isLinkVisible = useCallback(
    (link: RenderedGraphLink, filters: Record<RelationshipType, boolean>) => {
      if (link.normalizedType === "direct_citation") return filters.direct_citation;
      if (link.normalizedType === "co_authorship") return filters.co_authorship;
      return filters.thematic_similarity;
    },
    []
  );

  const visibleLinkCount = useMemo(
    () => preparedLinks.filter((l) => isLinkVisible(l, activeFilters)).length,
    [preparedLinks, activeFilters, isLinkVisible]
  );

  // Derive unique clusters for consistent color mapping across the graph
  const uniqueClusters = useMemo(() => {
    if (!data?.nodes) return [];
    const clusters = new Set<string>();
    data.nodes.forEach((n) => {
      getNodeClusters(n).forEach((c) => clusters.add(c));
    });
    return Array.from(clusters);
  }, [data]);

  // Thematic Cluster Color Scale
  const clusterColorScale = useMemo(() => {
    return d3.scaleOrdinal<string>().domain(uniqueClusters).range(CLUSTER_COLORS);
  }, [uniqueClusters]);

  const getClusterColor = useCallback(
    (clusterName: string): string => {
      return clusterColorScale(clusterName) ?? DEFAULT_COLOR;
    },
    [clusterColorScale]
  );

  const getNodeVisualColors = useCallback(
    (
      node: GraphNode,
      activeCluster: string | null,
      isActiveNode: boolean
    ): { fill: string; fillOpacity: number; stroke: string; strokeWidth: number } => {
      const nodeClusters = getNodeClusters(node);
      if (!activeCluster) {
        if (nodeClusters.length === 0) {
          return {
            fill: "transparent",
            fillOpacity: 1,
            stroke: isActiveNode ? "#1E293B" : "#94A3B8",
            strokeWidth: isActiveNode ? 3 : 2,
          };
        }
        const primaryColor = getClusterColor(nodeClusters[0]!);
        const hasMultiClusters = nodeClusters.length > 1;
        return {
          fill: primaryColor,
          fillOpacity: 0.92,
          stroke: isActiveNode ? "#1E293B" : "#FFFFFF",
          strokeWidth: isActiveNode ? 2.5 : hasMultiClusters ? 1.5 : 2,
        };
      }
      const isMember = nodeClusters.includes(activeCluster);
      if (isMember) {
        return {
          fill: getClusterColor(activeCluster),
          fillOpacity: 0.92,
          stroke: isActiveNode ? "#1E293B" : "#FFFFFF",
          strokeWidth: isActiveNode ? 3 : 2,
        };
      }
      return {
        fill: "transparent",
        fillOpacity: 1,
        stroke: isActiveNode ? "#1E293B" : "#94A3B8",
        strokeWidth: isActiveNode ? 3 : 2,
      };
    },
    [getClusterColor]
  );

  // Incoming & outgoing direct citations for the selected node
  const selectedCitations = useMemo(() => {
    if (!selectedNode || !data?.nodes) {
      return { incoming: [] as GraphNode[], outgoing: [] as GraphNode[] };
    }
    const nodeById = new Map(data.nodes.map((n) => [n.id, n]));
    const incoming: GraphNode[] = [];
    const outgoing: GraphNode[] = [];
    for (const l of preparedLinks) {
      if (l.normalizedType !== "direct_citation") continue;
      const sId = getEndpointId(l.source);
      const tId = getEndpointId(l.target);
      if (sId === selectedNode.id) {
        const targetNode = nodeById.get(tId);
        if (targetNode) outgoing.push(targetNode);
      } else if (tId === selectedNode.id) {
        const sourceNode = nodeById.get(sId);
        if (sourceNode) incoming.push(sourceNode);
      }
    }
    return { incoming, outgoing };
  }, [selectedNode, data, preparedLinks]);

  // Responsive container observer measuring dynamic width and height
  useEffect(() => {
    const container = canvasContainerRef.current;
    if (!container) return;

    const getMinHeight = () => {
      if (typeof window === "undefined") return 480;
      if (window.innerHeight < 520) return Math.max(240, window.innerHeight - 130);
      if (window.innerWidth < 640) return 320;
      if (window.innerWidth < 768) return 400;
      return 480;
    };

    const measure = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w > 0 && h > 0) {
        const minH = getMinHeight();
        setDimensions((prev) => {
          const nextH = Math.max(h, minH);
          if (Math.abs(prev.width - w) > 2 || Math.abs(prev.height - nextH) > 2) {
            return { width: w, height: nextH };
          }
          return prev;
        });
      }
    };

    measure();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const { width: w, height: h } = entry.contentRect;
          if (w > 0 && h > 0) {
            const minH = getMinHeight();
            setDimensions((prev) => {
              const rw = Math.round(w);
              const rh = Math.round(Math.max(h, minH));
              if (Math.abs(prev.width - rw) > 2 || Math.abs(prev.height - rh) > 2) {
                return { width: rw, height: rh };
              }
              return prev;
            });
          }
        }
      });
      observer.observe(container);
      return () => observer.disconnect();
    } else {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
  }, []);

  // Clear selection and restore unhighlighted graph state
  const clearSelection = useCallback(() => {
    setSelectedNode(null);
    selectedNodeRef.current = null;
    if (updateLabelsFnRef.current) {
      updateLabelsFnRef.current(null);
    }
    if (highlightFnRef.current) {
      highlightFnRef.current(null);
    }
  }, []);

  // Synchronize selectedNode ref and propagate highlighting / label visibility updates
  useEffect(() => {
    selectedNodeRef.current = selectedNode;
    if (highlightFnRef.current) {
      highlightFnRef.current(selectedNode);
    }
    if (updateLabelsFnRef.current) {
      updateLabelsFnRef.current(selectedNode);
    }
  }, [selectedNode]);

  // Propagate filter updates without recreating the D3 simulation
  useEffect(() => {
    activeFiltersRef.current = activeFilters;
    if (applyFiltersFnRef.current) {
      applyFiltersFnRef.current();
    }
    if (highlightFnRef.current) {
      highlightFnRef.current(hoveredNodeRef.current ?? selectedNodeRef.current);
    }
  }, [activeFilters]);

  // Synchronize selectedCluster ref and update node highlighting without restarting D3 simulation
  useEffect(() => {
    selectedClusterRef.current = selectedCluster;
    if (applyClusterHighlightFnRef.current) {
      applyClusterHighlightFnRef.current();
    }
  }, [selectedCluster, getNodeVisualColors]);

  // Fetch graph topology via fetchReviewGraph
  useEffect(() => {
    let isMounted = true;
    async function loadGraph() {
      if (!reviewId) return;
      setIsLoading(true);
      setError(null);
      try {
        const result = await fetchReviewGraph(reviewId);
        if (isMounted) {
          setData(result);
          setSelectedNode(null);
          setSelectedCluster(null);
        }
      } catch (err: unknown) {
        if (isMounted) {
          const message =
            err instanceof Error ? err.message : "Failed to load citation knowledge graph";
          setError(message);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }
    loadGraph();
    return () => {
      isMounted = false;
    };
  }, [reviewId]);

  // Handle dynamic container resizing without destroying the active SVG or desyncing zoom
  useEffect(() => {
    dimensionsRef.current = dimensions;
    if (!simulationRef.current || !svgRef.current || !data?.nodes?.length) return;
    const { width, height } = dimensions;
    const nodeCount = data.nodes.length;
    const { collideRadius, linkDistance, clusterStrength } = getSimulationParams(
      nodeCount,
      width,
      height
    );

    d3.select(svgRef.current).attr("viewBox", `0 0 ${width} ${height}`);
    const collideForce = simulationRef.current.force<d3.ForceCollide<GraphNode>>("collide");
    if (collideForce) {
      collideForce.radius(collideRadius);
    }
    const linkForce = simulationRef.current.force<
      d3.ForceLink<GraphNode, RenderedGraphLink>
    >("link");
    if (linkForce) {
      linkForce.distance((d) => (d.pairTotal > 1 ? linkDistance * 1.12 : linkDistance));
    }
    simulationRef.current.force("center", d3.forceCenter(width / 2, height / 2));
    simulationRef.current.force(
      "clusterX",
      d3
        .forceX<GraphNode>((d) => getClusterTarget(d, width, height, uniqueClusters, nodeCount).x)
        .strength(clusterStrength)
    );
    simulationRef.current.force(
      "clusterY",
      d3
        .forceY<GraphNode>((d) => getClusterTarget(d, width, height, uniqueClusters, nodeCount).y)
        .strength(clusterStrength)
    );

    simulationRef.current.alpha(width < 420 ? 0.35 : 0.18).restart();
  }, [dimensions, uniqueClusters, data]);

  // Setup D3 Force Simulation, Zoom, Drag, Multi-Edge Paths, and Highlighting
  useEffect(() => {
    if (!svgRef.current || !data || !data.nodes || data.nodes.length === 0) {
      return;
    }

    const svg = d3.select(svgRef.current);
    svg.selectAll("*").remove();

    const { width, height } = dimensions;
    svg.attr("viewBox", `0 0 ${width} ${height}`);

    // Create cloned copies so D3 simulation mutations do not alter props or state
    const nodes: GraphNode[] = data.nodes.map((d) => ({ ...d }));
    const validLinks: RenderedGraphLink[] = preparedLinks.map((d) => ({ ...d }));
    const baseOpacity = nodes.length > 30 ? 0.48 : 0.68;

    const arrowDefaultId = `arrow-citation-${instanceId}`;
    const arrowHighlightId = `arrow-citation-highlight-${instanceId}`;
    const arrowDimId = `arrow-citation-dim-${instanceId}`;

    const defs = svg.append("defs");
    const addArrowMarker = (id: string, color: string) => {
      defs
        .append("marker")
        .attr("id", id)
        .attr("viewBox", "0 -4 8 8")
        .attr("refX", 7)
        .attr("refY", 0)
        .attr("markerWidth", 7)
        .attr("markerHeight", 7)
        .attr("markerUnits", "userSpaceOnUse")
        .attr("orient", "auto")
        .append("path")
        .attr("d", "M0,-4L8,0L0,4Z")
        .attr("fill", color);
    };
    addArrowMarker(arrowDefaultId, RELATIONSHIP_STYLES.direct_citation.stroke);
    addArrowMarker(arrowHighlightId, "#4F46E5");
    addArrowMarker(arrowDimId, "#CBD5E1");

    // Root container group for zoom and pan transformations
    const g = svg.append("g").attr("class", "graph-root");

    // Initialize D3 Zoom behavior
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.2, 4])
      .on("zoom", (event) => {
        g.attr("transform", event.transform.toString());
      });

    svg.call(zoom);
    zoomBehaviorRef.current = zoom;

    const { collideRadius, chargeStrength, linkDistance, clusterStrength } = getSimulationParams(
      nodes.length,
      width,
      height
    );

    // Initialize density-adaptive D3 Force Simulation
    const simulation = d3
      .forceSimulation<GraphNode, RenderedGraphLink>(nodes)
      .force(
        "link",
        d3
          .forceLink<GraphNode, RenderedGraphLink>(validLinks)
          .id((d) => d.id)
          .distance((d) => (d.pairTotal > 1 ? linkDistance * 1.12 : linkDistance))
          .strength((d) => (d.normalizedType === "direct_citation" ? 0.55 : 0.35))
      )
      .force("charge", d3.forceManyBody<GraphNode>().strength(chargeStrength))
      .force("center", d3.forceCenter(width / 2, height / 2))
      .force(
        "collide",
        d3.forceCollide<GraphNode>().radius(collideRadius).strength(0.9).iterations(3)
      )
      .force(
        "clusterX",
        d3
          .forceX<GraphNode>(
            (d) => getClusterTarget(d, width, height, uniqueClusters, nodes.length).x
          )
          .strength(clusterStrength)
      )
      .force(
        "clusterY",
        d3
          .forceY<GraphNode>(
            (d) => getClusterTarget(d, width, height, uniqueClusters, nodes.length).y
          )
          .strength(clusterStrength)
      )
      .alphaDecay(0.028);

    simulationRef.current = simulation;

    // Render Multi-Edge Curved Paths
    const linkGroup = g.append("g").attr("class", "graph-links");
    const linkElements = linkGroup
      .selectAll<SVGPathElement, RenderedGraphLink>("path")
      .data(validLinks, (d) => d.edgeKey)
      .join("path")
      .attr("class", "graph-link")
      .attr("data-relationship-type", (d) => d.normalizedType)
      .attr("fill", "none")
      .attr("stroke-linecap", "round")
      .attr("stroke", (d) => getEdgeStyle(d.normalizedType, d.weight).stroke)
      .attr("stroke-opacity", baseOpacity)
      .attr("stroke-width", (d) => getEdgeStyle(d.normalizedType, d.weight).width)
      .attr("stroke-dasharray", (d) => getEdgeStyle(d.normalizedType, d.weight).dashArray)
      .attr("marker-end", (d) =>
        d.normalizedType === "direct_citation" ? `url(#${arrowDefaultId})` : null
      );

    const applyFilters = () => {
      const filters = activeFiltersRef.current;
      linkElements.style("display", (d) => (isLinkVisible(d, filters) ? null : "none"));
    };
    applyFiltersFnRef.current = applyFilters;
    applyFilters();

    // Node Drag Behavior
    const getClientCoordinates = (sourceEvent: unknown): { x: number; y: number } | null => {
      if (!sourceEvent || typeof sourceEvent !== "object") return null;
      const evt = sourceEvent as {
        clientX?: number;
        clientY?: number;
        touches?: ArrayLike<{ clientX: number; clientY: number }>;
        changedTouches?: ArrayLike<{ clientX: number; clientY: number }>;
      };
      if (evt.touches && evt.touches.length > 0 && evt.touches[0]) {
        return { x: evt.touches[0].clientX, y: evt.touches[0].clientY };
      }
      if (evt.changedTouches && evt.changedTouches.length > 0 && evt.changedTouches[0]) {
        return { x: evt.changedTouches[0].clientX, y: evt.changedTouches[0].clientY };
      }
      if (typeof evt.clientX === "number" && typeof evt.clientY === "number") {
        return { x: evt.clientX, y: evt.clientY };
      }
      return null;
    };

    let dragStartClientX: number | null = null;
    let dragStartClientY: number | null = null;
    let dragStartX = 0;
    let dragStartY = 0;
    let draggedNodeId: string | null = null;
    let clearDragTimer: ReturnType<typeof setTimeout> | null = null;

    const drag = d3
      .drag<SVGGElement, GraphNode>()
      .clickDistance(4)
      .on("start", (event, d) => {
        const clientCoords = getClientCoordinates(event.sourceEvent);
        if (clientCoords) {
          dragStartClientX = clientCoords.x;
          dragStartClientY = clientCoords.y;
        } else {
          dragStartClientX = null;
          dragStartClientY = null;
        }
        dragStartX = event.x;
        dragStartY = event.y;
        draggedNodeId = null;
        if (!event.active) simulation.alphaTarget(0.25).restart();
        d.fx = d.x;
        d.fy = d.y;
      })
      .on("drag", (event, d) => {
        const clientCoords = getClientCoordinates(event.sourceEvent);
        if (clientCoords && dragStartClientX !== null && dragStartClientY !== null) {
          if (Math.hypot(clientCoords.x - dragStartClientX, clientCoords.y - dragStartClientY) > 4) {
            draggedNodeId = d.id;
          }
        } else if (Math.hypot(event.x - dragStartX, event.y - dragStartY) > 4) {
          draggedNodeId = d.id;
        }
        d.fx = event.x;
        d.fy = event.y;
      })
      .on("end", (event, d) => {
        if (!event.active) simulation.alphaTarget(0);
        d.fx = null;
        d.fy = null;
        dragStartClientX = null;
        dragStartClientY = null;
        if (draggedNodeId) {
          if (clearDragTimer) clearTimeout(clearDragTimer);
          clearDragTimer = setTimeout(() => {
            draggedNodeId = null;
          }, 0);
        }
      });

    // Render Nodes
    const nodeGroup = g.append("g").attr("class", "graph-nodes");
    const nodeElements = nodeGroup
      .selectAll<SVGGElement, GraphNode>("g")
      .data(nodes)
      .join("g")
      .attr("class", "node-item cursor-grab active:cursor-grabbing")
      .call(drag);

    const circleElements = nodeElements
      .append("circle")
      .attr("r", (d) => (selectedNodeRef.current?.id === d.id ? 18 : 14))
      .attr(
        "fill",
        (d) =>
          getNodeVisualColors(d, selectedClusterRef.current, selectedNodeRef.current?.id === d.id)
            .fill
      )
      .attr(
        "fill-opacity",
        (d) =>
          getNodeVisualColors(d, selectedClusterRef.current, selectedNodeRef.current?.id === d.id)
            .fillOpacity
      )
      .attr(
        "stroke",
        (d) =>
          getNodeVisualColors(d, selectedClusterRef.current, selectedNodeRef.current?.id === d.id)
            .stroke
      )
      .attr(
        "stroke-width",
        (d) =>
          getNodeVisualColors(d, selectedClusterRef.current, selectedNodeRef.current?.id === d.id)
            .strokeWidth
      )
      .style("transition", "r 0.15s ease, stroke-width 0.15s ease, fill 0.15s ease, stroke 0.15s ease");

    const ringGroups = nodeElements
      .append("g")
      .attr("class", "multi-cluster-ring pointer-events-none")
      .attr("data-testid", "multi-cluster-ring");

    const buildRingArcs = (
      ringSelection: d3.Selection<SVGGElement, GraphNode, SVGGElement, unknown>,
      activeCluster: string | null,
      activeNodeId: string | null
    ) => {
      ringSelection.each(function (d) {
        const g = d3.select(this);
        g.selectAll("*").remove();
        if (activeCluster) {
          g.style("display", "none");
          return;
        }
        const extraClusters = getNodeClusters(d).slice(1);
        if (extraClusters.length === 0) {
          g.style("display", "none");
          return;
        }
        g.style("display", "inline");
        const baseR = d.id === activeNodeId ? 18 : 14;
        const step = (2 * Math.PI) / extraClusters.length;
        const arcGen = d3
          .arc<number>()
          .innerRadius(baseR + 0.5)
          .outerRadius(baseR + 4)
          .startAngle((idx) => idx * step)
          .endAngle((idx) => (idx + 1) * step);

        extraClusters.forEach((clusterName, idx) => {
          g.append("path")
            .attr("d", arcGen(idx) ?? "")
            .attr("fill", getClusterColor(clusterName))
            .attr("stroke", "#FFFFFF")
            .attr("stroke-width", extraClusters.length > 1 ? 1 : 0);
        });
      });
    };

    buildRingArcs(ringGroups, selectedClusterRef.current, selectedNodeRef.current?.id ?? null);

    const labelElements = nodeElements
      .append("text")
      .attr("class", "node-label text-xs font-sans font-semibold select-none pointer-events-none")
      .attr("data-testid", "node-canvas-label")
      .attr("x", 24)
      .attr("y", 4)
      .attr("fill", "#0F172A")
      .attr("stroke", "#FFFFFF")
      .attr("stroke-width", 3.5)
      .attr("stroke-linejoin", "round")
      .style("paint-order", "stroke fill")
      .style("display", (d) => (selectedNodeRef.current?.id === d.id ? "inline" : "none"))
      .text((d) => d.label);

    const updateSelectedNodeUI = (selected: GraphNode | null) => {
      labelElements.style("display", (d) => (selected && d.id === selected.id ? "inline" : "none"));
    };
    updateLabelsFnRef.current = updateSelectedNodeUI;

    const isLinkConnected = (l: RenderedGraphLink, nodeId: string): boolean => {
      const sId = getEndpointId(l.source);
      const tId = getEndpointId(l.target);
      return sId === nodeId || tId === nodeId;
    };

    const updateEdgePaths = () => {
      const selId = selectedNodeRef.current?.id ?? null;
      linkElements.attr("d", (d) => buildEdgePath(d, selId));
    };

    const applyClusterHighlight = () => {
      const activeCluster = selectedClusterRef.current;
      const activeNodeId = (hoveredNodeRef.current ?? selectedNodeRef.current)?.id ?? null;
      circleElements
        .attr("fill", (d) => getNodeVisualColors(d, activeCluster, d.id === activeNodeId).fill)
        .attr(
          "fill-opacity",
          (d) => getNodeVisualColors(d, activeCluster, d.id === activeNodeId).fillOpacity
        )
        .attr(
          "stroke",
          (d) => getNodeVisualColors(d, activeCluster, d.id === activeNodeId).stroke
        )
        .attr(
          "stroke-width",
          (d) => getNodeVisualColors(d, activeCluster, d.id === activeNodeId).strokeWidth
        );
      buildRingArcs(ringGroups, activeCluster, activeNodeId);
    };
    applyClusterHighlightFnRef.current = applyClusterHighlight;

    // Hover & Selection Highlighting Logic (respects active relationship filters)
    const applyHighlight = (targetNode: GraphNode | null) => {
      const filters = activeFiltersRef.current;
      const activeCluster = selectedClusterRef.current;

      if (!targetNode) {
        nodeElements.style("opacity", 1);
        circleElements
          .attr("r", 14)
          .attr("fill", (d) => getNodeVisualColors(d, activeCluster, false).fill)
          .attr("fill-opacity", (d) => getNodeVisualColors(d, activeCluster, false).fillOpacity)
          .attr("stroke", (d) => getNodeVisualColors(d, activeCluster, false).stroke)
          .attr("stroke-width", (d) => getNodeVisualColors(d, activeCluster, false).strokeWidth);
        buildRingArcs(ringGroups, activeCluster, null);

        linkElements
          .attr("stroke", (d) => getEdgeStyle(d.normalizedType, d.weight).stroke)
          .attr("stroke-opacity", baseOpacity)
          .attr("stroke-width", (d) => getEdgeStyle(d.normalizedType, d.weight).width)
          .attr("marker-end", (d) =>
            d.normalizedType === "direct_citation" ? `url(#${arrowDefaultId})` : null
          );
        updateEdgePaths();
        return;
      }

      const neighborIds = new Set<string>([targetNode.id]);
      validLinks.forEach((l) => {
        if (!isLinkVisible(l, filters)) return;
        const sId = getEndpointId(l.source);
        const tId = getEndpointId(l.target);
        if (sId === targetNode.id) neighborIds.add(tId);
        if (tId === targetNode.id) neighborIds.add(sId);
      });

      nodeElements.style("opacity", (d) => (neighborIds.has(d.id) ? 1 : 0.25));

      circleElements
        .attr("r", (d) => (d.id === targetNode.id ? 18 : neighborIds.has(d.id) ? 15 : 14))
        .attr("fill", (d) => getNodeVisualColors(d, activeCluster, d.id === targetNode.id).fill)
        .attr(
          "fill-opacity",
          (d) => getNodeVisualColors(d, activeCluster, d.id === targetNode.id).fillOpacity
        )
        .attr("stroke", (d) => getNodeVisualColors(d, activeCluster, d.id === targetNode.id).stroke)
        .attr(
          "stroke-width",
          (d) => getNodeVisualColors(d, activeCluster, d.id === targetNode.id).strokeWidth
        );
      buildRingArcs(ringGroups, activeCluster, targetNode.id);

      linkElements
        .attr("stroke", (l) =>
          isLinkConnected(l, targetNode.id) && isLinkVisible(l, filters)
            ? "#4F46E5"
            : "#CBD5E1"
        )
        .attr("stroke-opacity", (l) =>
          isLinkConnected(l, targetNode.id) && isLinkVisible(l, filters) ? 1 : 0.12
        )
        .attr("stroke-width", (l) => {
          const base = getEdgeStyle(l.normalizedType, l.weight).width;
          return isLinkConnected(l, targetNode.id) && isLinkVisible(l, filters)
            ? base + 1.4
            : base;
        })
        .attr("marker-end", (l) => {
          if (l.normalizedType !== "direct_citation") return null;
          return isLinkConnected(l, targetNode.id) && isLinkVisible(l, filters)
            ? `url(#${arrowHighlightId})`
            : `url(#${arrowDimId})`;
        });
      updateEdgePaths();
    };

    highlightFnRef.current = applyHighlight;

    const initialHighlightNode = hoveredNodeRef.current ?? selectedNodeRef.current;
    if (initialHighlightNode) {
      applyHighlight(initialHighlightNode);
    }

    nodeElements
      .on("mouseenter", (_event, d) => {
        hoveredNodeRef.current = d;
        applyHighlight(d);
      })
      .on("mouseleave", () => {
        hoveredNodeRef.current = null;
        applyHighlight(selectedNodeRef.current);
      })
      .on("click", (_event, d) => {
        if (draggedNodeId === d.id) {
          draggedNodeId = null;
          return;
        }
        draggedNodeId = null;
        setSelectedNode(d);
        selectedNodeRef.current = d;
        updateSelectedNodeUI(d);
        applyHighlight(d);
      });

    svg.on("click", (event) => {
      if (event.target === svg.node()) {
        clearSelection();
      }
    });

    const clampNodesToViewport = () => {
      const { width: vw, height: vh } = dimensionsRef.current;
      const pad = vw < 420 ? 16 : 24;
      const maxX = Math.max(pad + 1, vw - pad);
      const maxY = Math.max(pad + 1, vh - pad);
      const clampNode = (n: GraphNode) => {
        if (Number.isFinite(n.x)) {
          n.x = Math.max(pad, Math.min(maxX, n.x as number));
        }
        if (Number.isFinite(n.y)) {
          n.y = Math.max(pad, Math.min(maxY, n.y as number));
        }
      };

      for (const n of nodes) {
        clampNode(n);
      }

      // Resolve any boundary-compression overlaps while preserving viewport bounds
      const minCenterDist = 30;
      for (let pass = 0; pass < 14; pass++) {
        for (let i = 0; i < nodes.length; i++) {
          const a = nodes[i];
          if (!a || !Number.isFinite(a.x) || !Number.isFinite(a.y)) continue;
          for (let j = i + 1; j < nodes.length; j++) {
            const b = nodes[j];
            if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
            const dx = (b.x as number) - (a.x as number);
            const dy = (b.y as number) - (a.y as number);
            const dist = Math.hypot(dx, dy);
            if (dist < minCenterDist) {
              const nx = dist > 1e-3 ? dx / dist : 1;
              const ny = dist > 1e-3 ? dy / dist : 0;
              const push = (minCenterDist - dist) * 0.52;
              a.x = (a.x as number) - nx * push;
              a.y = (a.y as number) - ny * push;
              b.x = (b.x as number) + nx * push;
              b.y = (b.y as number) + ny * push;
              clampNode(a);
              clampNode(b);
            }
          }
        }
      }
    };

    simulation.on("tick", () => {
      clampNodesToViewport();
      updateEdgePaths();
      nodeElements.attr("transform", (d) => {
        const nx = Number.isFinite(d.x) ? (d.x as number) : 0;
        const ny = Number.isFinite(d.y) ? (d.y as number) : 0;
        return `translate(${nx}, ${ny})`;
      });
    });

    // Run initial settling ticks so nodes & edges have valid separated coordinates immediately
    const initialTicks = Math.min(90, 25 + nodes.length);
    for (let t = 0; t < initialTicks; t++) {
      simulation.tick();
      clampNodesToViewport();
    }
    updateEdgePaths();
    nodeElements.attr("transform", (d) => {
      const nx = Number.isFinite(d.x) ? (d.x as number) : 0;
      const ny = Number.isFinite(d.y) ? (d.y as number) : 0;
      return `translate(${nx}, ${ny})`;
    });

    return () => {
      if (clearDragTimer) clearTimeout(clearDragTimer);
      simulation.stop();
      svg.on(".zoom", null);
      svg.on("click", null);
      svg.selectAll("*").remove();
      simulationRef.current = null;
      zoomBehaviorRef.current = null;
      hoveredNodeRef.current = null;
      highlightFnRef.current = null;
      updateLabelsFnRef.current = null;
      applyFiltersFnRef.current = null;
    };
  }, [data, preparedLinks, getNodeVisualColors, clearSelection, isLinkVisible, instanceId]);

  const toggleFilter = (relType: RelationshipType) => {
    setActiveFilters((prev) => ({
      ...prev,
      [relType]: !prev[relType],
    }));
  };

  // Smooth Zoom button handlers
  const handleZoomIn = () => {
    if (svgRef.current && zoomBehaviorRef.current) {
      d3.select(svgRef.current)
        .transition()
        .duration(250)
        .call(zoomBehaviorRef.current.scaleBy, 1.25);
    }
  };

  const handleZoomOut = () => {
    if (svgRef.current && zoomBehaviorRef.current) {
      d3.select(svgRef.current)
        .transition()
        .duration(250)
        .call(zoomBehaviorRef.current.scaleBy, 0.8);
    }
  };

  const handleResetZoom = () => {
    if (svgRef.current && zoomBehaviorRef.current) {
      d3.select(svgRef.current)
        .transition()
        .duration(250)
        .call(zoomBehaviorRef.current.transform, d3.zoomIdentity);
    }
  };

  const totalConnectionsDisplay =
    visibleLinkCount === preparedLinks.length
      ? preparedLinks.length
      : `${visibleLinkCount} / ${preparedLinks.length}`;

  return (
    <div
      ref={containerRef}
      style={{
        backgroundColor: "var(--surface-card)",
        borderColor: "var(--border-default)",
        borderRadius: "var(--radius-lg)",
        boxShadow: "var(--shadow-card)",
      }}
      className="relative w-full border overflow-hidden flex flex-col min-h-[420px] sm:min-h-[520px] md:min-h-[600px] [@media(max-height:520px)]:min-h-[280px]"
    >
      {/* Header Bar */}
      <div
        style={{
          borderBottom: "1px solid var(--border-subtle)",
          backgroundColor: "var(--surface-card)",
        }}
        className="px-3.5 sm:px-6 py-3 sm:py-3.5 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            style={{
              backgroundColor: "var(--tint-lavender)",
              color: "var(--lavender-dark)",
              borderRadius: "var(--radius-sm)",
            }}
            className="w-8 h-8 flex items-center justify-center shrink-0"
          >
            <Network className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2
              style={{ color: "var(--text-primary)", fontFamily: "var(--font-sans)" }}
              className="text-sm font-semibold tracking-tight truncate"
            >
              Citation Knowledge Graph
            </h2>
            <p
              style={{ color: "var(--text-secondary)" }}
              className="text-xs line-clamp-2 sm:line-clamp-none"
            >
              Interactive topology mapping thematic clusters, citations, and co-authorship
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data && (
            <div className="flex items-center gap-2 text-xs mr-1">
              <span
                data-testid="total-papers-badge"
                style={{
                  backgroundColor: "var(--surface-page)",
                  borderColor: "var(--border-default)",
                  borderRadius: "var(--radius-pill)",
                  color: "var(--text-secondary)",
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 border font-medium text-xs"
              >
                <span className="font-semibold text-[var(--text-primary)]">{data.total_nodes}</span> Papers
              </span>
              <span
                data-testid="total-connections-badge"
                style={{
                  backgroundColor: "var(--surface-page)",
                  borderColor: "var(--border-default)",
                  borderRadius: "var(--radius-pill)",
                  color: "var(--text-secondary)",
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 border font-medium text-xs"
              >
                <span className="font-semibold text-[var(--text-primary)]">
                  {totalConnectionsDisplay}
                </span>{" "}
                Connections
              </span>
            </div>
          )}

          {/* Zoom Controls */}
          <div
            style={{
              backgroundColor: "var(--surface-card)",
              borderColor: "var(--border-default)",
              borderRadius: "var(--radius-sm)",
            }}
            className="flex items-center border overflow-hidden shadow-2xs"
          >
            <button
              type="button"
              onClick={handleZoomIn}
              style={{ color: "var(--text-secondary)" }}
              className="p-2.5 sm:p-1.5 hover:bg-[var(--tint-sky)]/50 hover:text-[var(--sky-dark)] transition-colors cursor-pointer"
              title="Zoom In"
              aria-label="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleZoomOut}
              style={{
                color: "var(--text-secondary)",
                borderLeft: "1px solid var(--border-default)",
              }}
              className="p-2.5 sm:p-1.5 hover:bg-[var(--tint-sky)]/50 hover:text-[var(--sky-dark)] transition-colors cursor-pointer"
              title="Zoom Out"
              aria-label="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetZoom}
              style={{
                color: "var(--text-secondary)",
                borderLeft: "1px solid var(--border-default)",
              }}
              className="p-2.5 sm:p-1.5 hover:bg-[var(--tint-sky)]/50 hover:text-[var(--sky-dark)] transition-colors cursor-pointer"
              title="Reset Zoom"
              aria-label="Reset Zoom"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Relationship Filters Bar */}
      {!isLoading && !error && data && data.nodes.length > 0 && (
        <div
          data-testid="relationship-filters"
          style={{
            borderBottom: "1px solid var(--border-subtle)",
            backgroundColor: "var(--surface-page)",
          }}
          className="px-3.5 sm:px-6 py-2 flex flex-wrap items-center gap-2 text-xs"
        >
          <span
            style={{ color: "var(--text-secondary)" }}
            className="font-semibold uppercase tracking-wider text-[11px] mr-1"
          >
            Relationships:
          </span>

          {hasDirectCitations && (
            <button
              type="button"
              data-testid="filter-direct_citation"
              aria-pressed={activeFilters.direct_citation}
              onClick={() => toggleFilter("direct_citation")}
              style={{
                borderRadius: "var(--radius-pill)",
                backgroundColor: activeFilters.direct_citation
                  ? "var(--tint-sky)"
                  : "var(--surface-card)",
                borderColor: activeFilters.direct_citation
                  ? "var(--sky-dark)"
                  : "var(--border-default)",
                color: activeFilters.direct_citation
                  ? "var(--status-info-text)"
                  : "var(--text-secondary)",
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 border font-medium transition-colors cursor-pointer"
            >
              <svg width="16" height="8" aria-hidden="true" className="shrink-0">
                <line
                  x1="0"
                  y1="4"
                  x2="12"
                  y2="4"
                  stroke={RELATIONSHIP_STYLES.direct_citation.stroke}
                  strokeWidth="2"
                />
                <polygon points="11,1 16,4 11,7" fill={RELATIONSHIP_STYLES.direct_citation.stroke} />
              </svg>
              <span>Direct Citations ({relationshipCounts.direct_citation})</span>
            </button>
          )}

          <button
            type="button"
            data-testid="filter-co_authorship"
            aria-pressed={activeFilters.co_authorship}
            onClick={() => toggleFilter("co_authorship")}
            style={{
              borderRadius: "var(--radius-pill)",
              backgroundColor: activeFilters.co_authorship
                ? "var(--tint-mint)"
                : "var(--surface-card)",
              borderColor: activeFilters.co_authorship
                ? "var(--mint-dark)"
                : "var(--border-default)",
              color: activeFilters.co_authorship
                ? "var(--color-success-dark)"
                : "var(--text-secondary)",
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 border font-medium transition-colors cursor-pointer"
          >
            <svg width="16" height="6" aria-hidden="true" className="shrink-0">
              <line
                x1="0"
                y1="3"
                x2="16"
                y2="3"
                stroke={RELATIONSHIP_STYLES.co_authorship.stroke}
                strokeWidth="2"
                strokeDasharray="4,3"
              />
            </svg>
            <span>Co-authorship ({relationshipCounts.co_authorship})</span>
          </button>

          <button
            type="button"
            data-testid="filter-thematic_similarity"
            aria-pressed={activeFilters.thematic_similarity}
            onClick={() => toggleFilter("thematic_similarity")}
            style={{
              borderRadius: "var(--radius-pill)",
              backgroundColor: activeFilters.thematic_similarity
                ? "var(--tint-lavender)"
                : "var(--surface-card)",
              borderColor: activeFilters.thematic_similarity
                ? "var(--lavender-dark)"
                : "var(--border-default)",
              color: activeFilters.thematic_similarity
                ? "var(--lavender-dark)"
                : "var(--text-secondary)",
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 border font-medium transition-colors cursor-pointer"
          >
            <svg width="16" height="6" aria-hidden="true" className="shrink-0">
              <line
                x1="0"
                y1="3"
                x2="16"
                y2="3"
                stroke={RELATIONSHIP_STYLES.thematic_similarity.stroke}
                strokeWidth="2"
                strokeDasharray="2,3"
              />
            </svg>
            <span>Thematic Similarity ({relationshipCounts.thematic_similarity})</span>
          </button>
        </div>
      )}

      {/* Main Canvas + Responsive Overlays Wrapper */}
      <div className="relative flex-1 flex flex-col min-h-0">
        {/* Measured SVG Canvas Area */}
        <div
          ref={canvasContainerRef}
          role="region"
          aria-label="Interactive citation knowledge graph canvas"
          style={{
            background: "radial-gradient(ellipse at center, #FFFFFF 0%, var(--surface-page) 100%)",
          }}
          className="relative flex-1 min-h-[440px] sm:min-h-[400px] md:min-h-[480px] [@media(max-height:520px)]:min-h-[240px] flex items-center justify-center overflow-hidden"
        >
          {isLoading && (
            <div className="flex flex-col items-center gap-2 text-[var(--text-secondary)]">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--lavender-dark)]" />
              <span className="text-xs font-medium">Constructing knowledge graph...</span>
            </div>
          )}

          {error && (
            <div
              style={{
                backgroundColor: "var(--surface-card)",
                borderColor: "var(--status-error)",
                borderRadius: "var(--radius-md)",
              }}
              className="flex flex-col items-center gap-2 text-[var(--status-error-text)] p-5 sm:p-6 text-center max-w-md mx-4 border shadow-sm"
            >
              <AlertCircle className="w-6 h-6" />
              <p className="text-xs font-medium break-words">{error}</p>
            </div>
          )}

          {!isLoading && !error && (!data || data.nodes.length === 0) && (
            <div className="flex flex-col items-center gap-2 text-[var(--text-secondary)] p-6 sm:p-8 text-center max-w-sm">
              <Layers className="w-8 h-8 stroke-[1.5]" />
              <p className="text-xs">
                No approved papers found for this review session to construct the knowledge graph.
              </p>
            </div>
          )}

          {!isLoading && !error && data && data.nodes.length > 0 && (
            <svg
              ref={svgRef}
              data-testid="citation-graph-canvas"
              className="w-full h-full touch-none cursor-grab active:cursor-grabbing"
              preserveAspectRatio="xMidYMid meet"
            />
          )}
        </div>

        {!isLoading && !error && data && data.nodes.length > 0 && (
          <>
            {/* Selected Node Inspector Sidebar Card */}
            {selectedNode && (
              <div
                data-testid="paper-inspector-card"
                style={{
                  backgroundColor: "rgba(255, 255, 255, 0.97)",
                  borderColor: "var(--border-default)",
                  boxShadow: "var(--shadow-container)",
                }}
                className="relative md:absolute md:top-4 md:right-4 w-full md:w-80 md:max-w-[calc(100%-2rem)] md:max-h-[calc(100%-2rem)] md:overflow-y-auto backdrop-blur-sm border-t md:border rounded-none md:rounded-[var(--radius-md)] p-4 space-y-3 text-xs z-20 animate-in fade-in duration-200"
              >
                {/* Card Header */}
                <div className="flex items-start justify-between gap-2 pb-1 border-b border-[var(--border-subtle)]">
                  <div className="flex items-center gap-1.5">
                    <span
                      style={{
                        backgroundColor: "var(--tint-lavender)",
                        color: "var(--lavender-dark)",
                        borderRadius: "var(--radius-sm)",
                      }}
                      className="w-5 h-5 flex items-center justify-center shrink-0"
                    >
                      <FileText className="w-3 h-3" />
                    </span>
                    <span
                      style={{ color: "var(--text-secondary)" }}
                      className="font-semibold uppercase tracking-wider text-[11px]"
                    >
                      Selected Paper
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {selectedNode.relevance_score !== null &&
                      selectedNode.relevance_score !== undefined && (
                        <span
                          style={{
                            backgroundColor: "var(--tint-mint)",
                            color: "var(--color-success-dark)",
                            borderColor: "var(--color-success-border)",
                            borderRadius: "var(--radius-pill)",
                          }}
                          className="px-2 py-0.5 border font-semibold text-[11px]"
                        >
                          {Math.round(selectedNode.relevance_score * 100)}% Match
                        </span>
                      )}
                    <button
                      type="button"
                      onClick={clearSelection}
                      style={{
                        borderRadius: "var(--radius-sm)",
                        color: "var(--text-secondary)",
                      }}
                      className="p-2 sm:p-1 hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                      title="Close Inspector"
                      aria-label="Close Inspector"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Paper Title */}
                <h3
                  data-testid="inspector-paper-title"
                  style={{
                    color: "var(--text-primary)",
                    fontFamily: "var(--font-serif)",
                  }}
                  className="text-sm font-bold leading-snug"
                >
                  {selectedNode.label}
                </h3>

                {/* Paper Authors */}
                {selectedNode.authors && selectedNode.authors.length > 0 && (
                  <div className="flex items-center gap-2">
                    <User className="w-3.5 h-3.5 shrink-0 text-[var(--text-secondary)]" />
                    <span style={{ color: "var(--text-secondary)" }} className="truncate">
                      {selectedNode.authors.slice(0, 3).join(", ")}
                      {selectedNode.authors.length > 3 && " et al."}
                    </span>
                  </div>
                )}

                {/* Publication Year */}
                {selectedNode.year && (
                  <div className="flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 shrink-0 text-[var(--text-secondary)]" />
                    <span style={{ color: "var(--text-secondary)" }}>
                      Published {selectedNode.year}
                    </span>
                  </div>
                )}

                {/* Citation Count */}
                {typeof selectedNode.citation_count === "number" && (
                  <div className="flex items-center gap-2">
                    <Bookmark className="w-3.5 h-3.5 shrink-0 text-[var(--text-secondary)]" />
                    <span style={{ color: "var(--text-secondary)" }}>
                      {selectedNode.citation_count.toLocaleString()} Citations
                    </span>
                  </div>
                )}

                {/* Thematic Cluster Pill */}
                {getNodeClusters(selectedNode).length > 0 && (
                  <div className="pt-0.5">
                    <span
                      data-testid="inspector-paper-cluster"
                      style={{
                        backgroundColor: "var(--tint-sky)",
                        color: "var(--status-info-text)",
                        borderColor: "var(--border-sky)",
                        borderRadius: "var(--radius-sm)",
                      }}
                      className="inline-block px-2.5 py-1 border text-xs font-semibold"
                    >
                      Theme: {getNodeClusters(selectedNode).join(", ")}
                    </span>
                  </div>
                )}

                {/* Incoming & Outgoing Direct Citations (shown only when verified citation data exists) */}
                {hasDirectCitations && (
                  <div
                    data-testid="inspector-direct-citations"
                    className="pt-2 border-t border-[var(--border-subtle)] space-y-2"
                  >
                    <div>
                      <div className="flex items-center gap-1 font-semibold text-[11px] uppercase tracking-wider text-[var(--text-secondary)] mb-1">
                        <ArrowUpRight className="w-3 h-3 text-[var(--status-info-text)]" />
                        <span>Outgoing Citations ({selectedCitations.outgoing.length})</span>
                      </div>
                      {selectedCitations.outgoing.length > 0 ? (
                        <ul className="space-y-1 pl-4 list-disc text-[var(--text-primary)]">
                          {selectedCitations.outgoing.map((n) => (
                            <li key={n.id} className="truncate" title={n.label}>
                              {n.label}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-[11px] text-[var(--text-secondary)]">None in this graph</p>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center gap-1 font-semibold text-[11px] uppercase tracking-wider text-[var(--text-secondary)] mb-1">
                        <ArrowDownLeft className="w-3 h-3 text-[var(--status-info-text)]" />
                        <span>Incoming Citations ({selectedCitations.incoming.length})</span>
                      </div>
                      {selectedCitations.incoming.length > 0 ? (
                        <ul className="space-y-1 pl-4 list-disc text-[var(--text-primary)]">
                          {selectedCitations.incoming.map((n) => (
                            <li key={n.id} className="truncate" title={n.label}>
                              {n.label}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-[11px] text-[var(--text-secondary)]">None in this graph</p>
                      )}
                    </div>
                  </div>
                )}

                {/* External Document Link */}
                {selectedNode.url && (
                  <div className="pt-2 border-t border-[var(--border-subtle)]">
                    <a
                      href={selectedNode.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        backgroundColor: "var(--surface-card)",
                        border: "1px solid var(--border-default)",
                        borderRadius: "var(--radius-sm)",
                        color: "var(--status-info-text)",
                      }}
                      className="inline-flex items-center justify-between w-full px-3 py-1.5 font-semibold text-xs transition-colors hover:bg-[var(--tint-sky)]/50 hover:border-[var(--sky-dark)] shadow-2xs cursor-pointer"
                    >
                      <span>Open Source Document</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0 ml-1.5" />
                    </a>
                  </div>
                )}
              </div>
            )}

            {/* Thematic Cluster + Relationship Legend */}
            <div
              data-testid="graph-legend"
              style={{
                backgroundColor: "rgba(255, 255, 255, 0.95)",
                borderColor: "var(--border-default)",
                boxShadow: "var(--shadow-card)",
              }}
              className="relative md:absolute md:bottom-3 md:left-4 w-full md:w-auto md:max-w-2xl flex flex-col gap-1.5 backdrop-blur-xs px-3.5 py-2.5 md:py-2 border-t md:border rounded-none md:rounded-[var(--radius-md)] text-xs z-10"
            >
              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                {uniqueClusters.length > 0 && (
                  <>
                    <span
                      style={{ color: "var(--text-secondary)" }}
                      className="font-semibold uppercase tracking-wider text-[11px]"
                    >
                      Thematic Clusters:
                    </span>
                    {uniqueClusters.map((clusterName) => {
                      const isClusterSelected = selectedCluster === clusterName;
                      const clusterColor = getClusterColor(clusterName);
                      return (
                        <button
                          key={clusterName}
                          type="button"
                          aria-pressed={isClusterSelected}
                          data-testid="cluster-legend-item"
                          data-cluster={clusterName}
                          onClick={() =>
                            setSelectedCluster((prev) =>
                              prev === clusterName ? null : clusterName
                            )
                          }
                          style={
                            isClusterSelected
                              ? {
                                  backgroundColor: `${clusterColor}18`,
                                  borderColor: clusterColor,
                                  color: "var(--text-primary)",
                                }
                              : {
                                  borderColor: "transparent",
                                  color: "var(--text-primary)",
                                }
                          }
                          className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full border transition-colors cursor-pointer ${
                            isClusterSelected
                              ? "font-semibold shadow-2xs"
                              : "hover:bg-slate-100/80 font-medium"
                          }`}
                          title={
                            isClusterSelected
                              ? `Clear "${clusterName}" highlight`
                              : `Highlight papers in "${clusterName}"`
                          }
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0 shadow-2xs"
                            style={{ backgroundColor: clusterColor }}
                          />
                          <span
                            className="truncate max-w-[130px] sm:max-w-[170px] text-xs"
                            title={clusterName}
                          >
                            {clusterName}
                          </span>
                        </button>
                      );
                    })}
                    {selectedCluster && (
                      <button
                        type="button"
                        data-testid="clear-cluster-filter"
                        onClick={() => setSelectedCluster(null)}
                        className="px-2 py-0.5 rounded-full border border-[var(--border-default)] bg-[var(--surface-card)] hover:bg-slate-100 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                        title="Clear cluster highlight"
                      >
                        Clear
                      </button>
                    )}
                  </>
                )}
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 border border-[#64748B] bg-transparent"
                  />
                  <span style={{ color: "var(--text-secondary)" }} className="font-medium text-xs">
                    Isolated / Unclassified
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px] pt-1 border-t border-[var(--border-subtle)]">
                <span
                  style={{ color: "var(--text-secondary)" }}
                  className="font-semibold uppercase tracking-wider"
                >
                  Edges:
                </span>
                <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)]">
                  <svg width="18" height="8" aria-hidden="true">
                    <line
                      x1="0"
                      y1="4"
                      x2="13"
                      y2="4"
                      stroke={RELATIONSHIP_STYLES.direct_citation.stroke}
                      strokeWidth="2"
                    />
                    <polygon points="12,1 18,4 12,7" fill={RELATIONSHIP_STYLES.direct_citation.stroke} />
                  </svg>
                  Direct Citation (A → B)
                </span>
                <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)]">
                  <svg width="18" height="6" aria-hidden="true">
                    <line
                      x1="0"
                      y1="3"
                      x2="18"
                      y2="3"
                      stroke={RELATIONSHIP_STYLES.co_authorship.stroke}
                      strokeWidth="2"
                      strokeDasharray="4,3"
                    />
                  </svg>
                  Co-authorship (dashed)
                </span>
                <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)]">
                  <svg width="18" height="6" aria-hidden="true">
                    <line
                      x1="0"
                      y1="3"
                      x2="18"
                      y2="3"
                      stroke={RELATIONSHIP_STYLES.thematic_similarity.stroke}
                      strokeWidth="2"
                      strokeDasharray="2,3"
                    />
                  </svg>
                  Thematic Similarity (dotted)
                </span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default CitationKnowledgeGraph;
