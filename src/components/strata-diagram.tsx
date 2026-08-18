"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { GraphEdge, GraphNode, SimulationGraph } from "@/lib/domain/types";

/**
 * The rupture diagram.
 *
 * A blast radius genuinely *is* a layered graph: every node sits a fixed number
 * of bill-of-materials levels above the plant that failed, and nothing ever
 * points downward. So instead of throwing the nodes at a force simulation and
 * letting physics decide, the layout is stratigraphic - the failure is the
 * fault at the bottom, each level of assembly is a stratum of rock above it,
 * and finished goods are the surface. Damage propagates upward.
 *
 * That buys three things a force-directed blob does not: the vertical position
 * of a node means something exact, the picture is identical every time you load
 * it, and there is no physics loop burning the reader's battery.
 *
 * The layout runs in three passes:
 *   1. bucket nodes into strata by tier, capping each one so the picture stays
 *      readable (the tables underneath carry the complete list);
 *   2. order each stratum by the average position of the nodes it sits on,
 *      which is the standard barycentre heuristic for reducing edge crossings;
 *   3. place, and draw the connections as angular fractures rather than smooth
 *      curves, because that is what a crack propagating through rock does.
 */

const BAND_HEIGHT = 104;
const NODE_HEIGHT = 44;
const NODE_MIN_WIDTH = 124;
const NODE_GAP = 14;
const SIDE_PADDING = 28;
/** Above this, a stratum stops being legible and starts being wallpaper. */
const MAX_NODES_PER_TIER = 12;

interface Placed extends GraphNode {
  x: number;
  y: number;
  width: number;
}

interface Stratum {
  tier: number;
  label: string;
  nodes: Placed[];
  hidden: number;
  y: number;
}

function tierLabel(tier: number, topTier: number): string {
  if (tier === 0) return "Origin";
  if (tier === topTier) return "Surface";
  return `Tier ${topTier - tier}`;
}

function tierCaption(tier: number, topTier: number): string {
  if (tier === 0) return "point of failure";
  if (tier === topTier) return "finished goods";
  if (tier === 1) return "parts made here";
  return "sub-assemblies";
}

function truncate(text: string, width: number): string {
  // Instrument Sans at 11.5px averages a shade under 6px per character.
  const max = Math.max(6, Math.floor((width - 18) / 5.9));
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** Deterministic small offset so every fracture kinks differently but reproducibly. */
function kink(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return ((hash % 21) - 10) * 1.6;
}

export function StrataDiagram({ graph, scenarioKey }: { graph: SimulationGraph; scenarioKey: string }) {
  const router = useRouter();
  const [hovered, setHovered] = useState<string | null>(null);

  const { strata, edges, width, height, topTier } = useMemo(() => {
    const maxTier = graph.nodes.reduce((highest, node) => Math.max(highest, node.tier), 0);

    // Pass 1 - bucket into strata, keeping the most consequential nodes. The
    // API already returns direct parts worst-first and products by revenue, so
    // "first N" is "most consequential N".
    const buckets = new Map<number, GraphNode[]>();
    for (const node of graph.nodes) {
      const bucket = buckets.get(node.tier);
      if (bucket) bucket.push(node);
      else buckets.set(node.tier, [node]);
    }

    const kept = new Map<number, GraphNode[]>();
    const hiddenByTier = new Map<number, number>();
    for (const [tier, nodes] of buckets) {
      kept.set(tier, nodes.slice(0, MAX_NODES_PER_TIER));
      hiddenByTier.set(tier, Math.max(0, nodes.length - MAX_NODES_PER_TIER));
    }

    const visible = new Set([...kept.values()].flat().map((node) => node.id));
    const drawableEdges = graph.edges.filter((edge) => visible.has(edge.source) && visible.has(edge.target));

    // Pass 2 - barycentre ordering, sweeping upward from the fault. Each
    // stratum is sorted by the mean position of the nodes it rests on, which is
    // what keeps the fractures from turning into a cross-hatch.
    const positionOf = new Map<string, number>();
    const orderedTiers = [...kept.keys()].sort((a, b) => a - b);

    for (const tier of orderedTiers) {
      const nodes = kept.get(tier) ?? [];

      if (tier > 0) {
        const barycentre = new Map<string, number>();
        for (const node of nodes) {
          const supports = drawableEdges
            .filter((edge) => edge.source === node.id)
            .map((edge) => positionOf.get(edge.target))
            .filter((position): position is number => position !== undefined);

          barycentre.set(
            node.id,
            supports.length ? supports.reduce((total, value) => total + value, 0) / supports.length : Number.MAX_SAFE_INTEGER,
          );
        }
        nodes.sort((a, b) => (barycentre.get(a.id) ?? 0) - (barycentre.get(b.id) ?? 0));
      }

      nodes.forEach((node, index) => positionOf.set(node.id, index));
    }

    // Pass 3 - place. The widest stratum decides the canvas width; narrower
    // ones are centred within it so the column reads as one core sample.
    const widestCount = Math.max(...orderedTiers.map((tier) => kept.get(tier)?.length ?? 0), 1);
    const canvasWidth = SIDE_PADDING * 2 + widestCount * NODE_MIN_WIDTH + (widestCount - 1) * NODE_GAP;
    const canvasHeight = (maxTier + 1) * BAND_HEIGHT + 24;

    const strata: Stratum[] = orderedTiers
      .slice()
      .reverse()
      .map((tier) => {
        const nodes = kept.get(tier) ?? [];
        const rowWidth = nodes.length * NODE_MIN_WIDTH + (nodes.length - 1) * NODE_GAP;
        const startX = (canvasWidth - rowWidth) / 2;
        // Tier 0 sits at the bottom of the canvas; higher tiers stack upward.
        const bandTop = (maxTier - tier) * BAND_HEIGHT + 12;

        return {
          tier,
          label: tierLabel(tier, maxTier),
          hidden: hiddenByTier.get(tier) ?? 0,
          y: bandTop,
          nodes: nodes.map((node, index) => ({
            ...node,
            width: NODE_MIN_WIDTH,
            x: startX + index * (NODE_MIN_WIDTH + NODE_GAP),
            y: bandTop + (BAND_HEIGHT - NODE_HEIGHT) / 2,
          })),
        };
      });

    return { strata, edges: drawableEdges, width: canvasWidth, height: canvasHeight, topTier: maxTier };
  }, [graph]);

  const placedById = useMemo(() => {
    const map = new Map<string, Placed>();
    for (const stratum of strata) for (const node of stratum.nodes) map.set(node.id, node);
    return map;
  }, [strata]);

  /** Everything reachable from the hovered node, in both directions. */
  const litNodes = useMemo(() => {
    if (!hovered) return null;

    const lit = new Set<string>([hovered]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const edge of edges) {
        if (lit.has(edge.source) && !lit.has(edge.target)) {
          lit.add(edge.target);
          changed = true;
        }
        if (lit.has(edge.target) && !lit.has(edge.source)) {
          lit.add(edge.source);
          changed = true;
        }
      }
    }
    return lit;
  }, [hovered, edges]);

  if (graph.nodes.length === 0) return null;

  const open = (node: GraphNode) => {
    if (node.kind === "Part") router.push(`/parts/${encodeURIComponent(node.id)}`);
    else if (node.kind === "Product") router.push(`/products/${encodeURIComponent(node.id)}`);
  };

  return (
    <div>
      <div className="flex">
        {/* Fixed gutter: the stratigraphic legend stays put while the section scrolls. */}
        <div className="relative w-[104px] shrink-0 border-r border-rule" style={{ height }} aria-hidden>
          {strata.map((stratum) => (
            <div key={stratum.tier} className="absolute left-0 right-3 pt-2" style={{ top: stratum.y }}>
              <p className="stratum-label">{stratum.label}</p>
              <p className="mt-1 text-[10px] leading-tight text-lichen-dim/70">{tierCaption(stratum.tier, topTier)}</p>
              {stratum.hidden > 0 && (
                <p className="mt-1 font-mono text-[10px] text-lichen-dim/60">+{stratum.hidden} more</p>
              )}
            </div>
          ))}
        </div>

        {/* A wide rupture scrolls rather than shrinking to illegibility. */}
        <div className="relative min-w-0 flex-1 overflow-x-auto">
          <svg
            key={scenarioKey}
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="Rupture propagation from the point of failure up to finished goods"
            className="block"
          >
            {/* Strata bands. Alternating fills read as sedimentary layers. */}
            {strata.map((stratum, index) => (
              <g key={`band-${stratum.tier}`}>
                <rect
                  x={0}
                  y={stratum.y}
                  width={width}
                  height={BAND_HEIGHT}
                  fill={index % 2 === 0 ? "var(--color-crust)" : "var(--color-ground)"}
                />
                <line
                  x1={0}
                  x2={width}
                  y1={stratum.y}
                  y2={stratum.y}
                  stroke={stratum.tier === 0 ? "var(--color-magma-dim)" : "var(--color-rule)"}
                  strokeWidth={stratum.tier === 0 ? 1.5 : 1}
                />
              </g>
            ))}

            {/* Fractures. Drawn before the nodes so they pass behind them. */}
            {edges.map((edge, index) => {
              const child = placedById.get(edge.source);
              const parent = placedById.get(edge.target);
              if (!child || !parent) return null;

              const lit = !litNodes || (litNodes.has(edge.source) && litNodes.has(edge.target));
              const path = fracturePath(child, parent, edge);

              return (
                <path
                  key={`${edge.source}->${edge.target}-${index}`}
                  d={path}
                  fill="none"
                  pathLength={1}
                  stroke={
                    edge.kind === "REQUIRES"
                      ? "var(--color-sulphur)"
                      : child.emphasis === "direct" || child.emphasis === "origin"
                        ? "var(--color-magma)"
                        : "var(--color-rule-bright)"
                  }
                  strokeWidth={lit ? 1.25 : 1}
                  strokeOpacity={lit ? (edge.kind === "REQUIRES" ? 0.75 : 0.55) : 0.12}
                  className="fracture transition-[stroke-opacity] duration-200"
                  style={
                    {
                      "--fracture-length": 1,
                      "--fracture-delay": `${(topTier - Math.max(child.tier, 0)) * 70}ms`,
                    } as React.CSSProperties
                  }
                />
              );
            })}

            {/* Nodes. */}
            {strata.map((stratum) =>
              stratum.nodes.map((node) => {
                const lit = !litNodes || litNodes.has(node.id);
                const interactive = node.kind === "Part" || node.kind === "Product";
                const palette = NODE_PALETTE[node.emphasis];

                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    onMouseEnter={() => setHovered(node.id)}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => interactive && open(node)}
                    onKeyDown={(event) => {
                      if (interactive && (event.key === "Enter" || event.key === " ")) {
                        event.preventDefault();
                        open(node);
                      }
                    }}
                    tabIndex={interactive ? 0 : -1}
                    role={interactive ? "link" : undefined}
                    aria-label={interactive ? `${node.label}. ${node.meta ?? ""}` : undefined}
                    className={`settle transition-opacity duration-200 ${interactive ? "cursor-pointer" : ""}`}
                    style={
                      {
                        opacity: lit ? 1 : 0.22,
                        "--settle-delay": `${(topTier - node.tier) * 70}ms`,
                      } as React.CSSProperties
                    }
                  >
                    <rect
                      width={node.width}
                      height={NODE_HEIGHT}
                      rx={2}
                      fill={palette.fill}
                      stroke={palette.stroke}
                      strokeWidth={node.emphasis === "origin" ? 1.5 : 1}
                    />
                    {node.emphasis === "origin" && (
                      <rect width={3} height={NODE_HEIGHT} rx={1} fill="var(--color-magma)" />
                    )}
                    <text x={11} y={19} className="font-sans" fontSize={11.5} fill={palette.text}>
                      {truncate(node.label, node.width)}
                    </text>
                    {node.meta && (
                      <text x={11} y={33} className="font-mono" fontSize={9.5} fill={palette.meta}>
                        {truncate(node.meta, node.width)}
                      </text>
                    )}
                  </g>
                );
              }),
            )}
          </svg>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-rule px-4 py-3">
        <span className="sr-only">Scroll the diagram horizontally to see every node.</span>
        <Legend swatch="var(--color-magma)" label="Supply removed" />
        <Legend swatch="var(--color-rule-bright)" label="Carries the damage upward" />
        <Legend swatch="var(--color-sulphur)" label="Reached through a raw material" />
        <p className="ml-auto text-[11px] text-lichen-dim">
          {graph.truncated
            ? "Diagram shows the strongest paths. The tables below are complete."
            : "Hover to isolate a chain. Click a box to open it."}
        </p>
      </div>
    </div>
  );
}

const NODE_PALETTE: Record<GraphNode["emphasis"], { fill: string; stroke: string; text: string; meta: string }> = {
  origin: {
    fill: "var(--color-magma-dim)",
    stroke: "var(--color-magma)",
    text: "var(--color-bone)",
    meta: "var(--color-magma)",
  },
  direct: {
    fill: "var(--color-shelf)",
    stroke: "var(--color-magma-dim)",
    text: "var(--color-bone)",
    meta: "var(--color-magma)",
  },
  indirect: {
    fill: "var(--color-shelf)",
    stroke: "var(--color-rule-bright)",
    text: "var(--color-lichen)",
    meta: "var(--color-lichen-dim)",
  },
  product: {
    fill: "var(--color-crust)",
    stroke: "var(--color-bone)",
    text: "var(--color-bone)",
    meta: "var(--color-magma)",
  },
};

/**
 * An angular path from the top of the lower box to the bottom of the upper one.
 *
 * Deliberately not a bezier. A smooth curve says "flow"; this diagram is about
 * a break travelling through material, so the line leaves vertically, jogs once
 * at an offset that is stable for a given pair of nodes, and arrives vertically.
 */
function fracturePath(child: Placed, parent: Placed, edge: GraphEdge): string {
  const x1 = child.x + child.width / 2;
  const y1 = child.y;
  const x2 = parent.x + parent.width / 2;
  const y2 = parent.y + NODE_HEIGHT;

  const stub = 12;
  const midY = (y1 + y2) / 2 + kink(`${edge.source}->${edge.target}`) * 0.35;
  const midX = (x1 + x2) / 2 + kink(edge.target + edge.source);

  return `M ${x1} ${y1} L ${x1} ${y1 - stub} L ${midX} ${midY} L ${x2} ${y2 + stub} L ${x2} ${y2}`;
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <span className="flex items-center gap-2">
      <span className="h-px w-5" style={{ background: swatch }} aria-hidden />
      <span className="text-[11px] text-lichen">{label}</span>
    </span>
  );
}
