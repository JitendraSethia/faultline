"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo } from "react";
import { StrataDiagram } from "@/components/strata-diagram";
import { Panel, ScrollArea, StateBlock, Stat, SupplyBar, Tag, Td, Th } from "@/components/ui";
import { useApi } from "@/lib/client/api";
import { count, days, money, percent } from "@/lib/format";
import type { FacilityOption, RegionOption } from "@/lib/queries/directory";
import type { Simulation } from "@/lib/domain/types";

interface Directory {
  facilities: FacilityOption[];
  regions: RegionOption[];
}

/**
 * The scenario is held in the URL rather than in component state, so a specific
 * rupture can be linked to, bookmarked, and put in a report. `useSearchParams`
 * needs a Suspense boundary because it opts the route into client rendering.
 */
export default function SimulatePage() {
  return (
    <Suspense fallback={<StateBlock state="loading" title="Loading scenarios" />}>
      <Simulator />
    </Suspense>
  );
}

function Simulator() {
  const router = useRouter();
  const params = useSearchParams();

  const kind = params.get("kind") === "region" ? "region" : "facility";
  const id = params.get("id");

  const directory = useApi<Directory>("/api/directory");
  const simulation = useApi<Simulation>(id ? `/api/simulate?kind=${kind}&id=${encodeURIComponent(id)}` : null);

  const setScenario = (nextKind: string, nextId: string) => {
    router.replace(nextId ? `/simulate?kind=${nextKind}&id=${encodeURIComponent(nextId)}` : "/simulate");
  };

  // Plants grouped by country so a 58-entry list is scannable.
  const facilityGroups = useMemo(() => {
    const groups = new Map<string, FacilityOption[]>();
    for (const facility of directory.data?.facilities ?? []) {
      const list = groups.get(facility.country);
      if (list) list.push(facility);
      else groups.set(facility.country, [facility]);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [directory.data]);

  const regionGroups = useMemo(() => {
    const groups = new Map<string, RegionOption[]>();
    for (const region of directory.data?.regions ?? []) {
      const list = groups.get(region.macroRegion);
      if (list) list.push(region);
      else groups.set(region.macroRegion, [region]);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [directory.data]);

  return (
    <div className="grid gap-6 lg:grid-cols-[336px_minmax(0,1fr)]">
      {/* ----------------------------------------------------------- Left rail */}
      <div className="space-y-6 lg:sticky lg:top-[73px] lg:self-start">
        <Panel eyebrow="Step 1" title="Choose what fails" bodyClassName="space-y-4 p-4">
          <div className="flex rounded-xs border border-rule p-0.5">
            {(["facility", "region"] as const).map((option) => (
              <button
                key={option}
                onClick={() => setScenario(option, "")}
                aria-pressed={kind === option}
                className={`flex-1 rounded-xs px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.1em] transition-colors ${
                  kind === option ? "bg-shelf text-bone" : "text-lichen-dim hover:text-lichen"
                }`}
              >
                {option === "facility" ? "A plant" : "A region"}
              </button>
            ))}
          </div>

          {directory.error ? (
            <StateBlock
              state="error"
              title="Cannot load the list of plants"
              message={directory.error.message}
              action={
                <button onClick={directory.reload} className="font-mono text-[11px] uppercase tracking-[0.1em] text-lichen hover:text-bone">
                  Try again
                </button>
              }
            />
          ) : directory.loading ? (
            <div className="h-9 animate-pulse rounded-xs bg-shelf" />
          ) : (
            <label className="block">
              <span className="sr-only">{kind === "facility" ? "Plant" : "Region"}</span>
              <select
                value={id ?? ""}
                onChange={(event) => setScenario(kind, event.target.value)}
                className="w-full rounded-xs border border-rule bg-shelf px-2.5 py-2 text-[13px] text-bone focus:border-rule-bright focus:outline-none"
              >
                <option value="">Select {kind === "facility" ? "a plant" : "a region"}…</option>
                {kind === "facility"
                  ? facilityGroups.map(([country, facilities]) => (
                      <optgroup key={country} label={country}>
                        {facilities.map((facility) => (
                          <option key={facility.facilityId} value={facility.facilityId}>
                            {facility.name} — {facility.partCount} parts
                          </option>
                        ))}
                      </optgroup>
                    ))
                  : regionGroups.map(([macro, regions]) => (
                      <optgroup key={macro} label={macro}>
                        {regions.map((region) => (
                          <option key={region.code} value={region.code}>
                            {region.name}, {region.country}
                          </option>
                        ))}
                      </optgroup>
                    ))}
              </select>
            </label>
          )}

          <p className="text-[12px] leading-relaxed text-lichen-dim">
            {kind === "facility"
              ? "Removes one plant. Parts it builds lose that plant's share of supply; anything still made elsewhere keeps that share."
              : "Removes every plant in the region and the world share of any raw material it supplies — the route that hits parts made nowhere near it."}
          </p>
        </Panel>

        {simulation.data && (
          <Panel eyebrow="Impact" title="What stops shipping" bodyClassName="space-y-5 p-4">
            <Stat
              label="Monthly revenue at risk"
              value={money(simulation.data.totals.monthlyRevenueAtRiskUsd)}
              tone="loss"
              hint={`${percent(simulation.data.totals.revenueSharePct, 1)} of the catalogue`}
            />
            <div className="grid grid-cols-2 gap-4">
              <Stat label="Products hit" value={count(simulation.data.totals.productCount)} />
              <Stat
                label="Parts affected"
                value={count(simulation.data.totals.totalPartCount)}
                hint={`${simulation.data.totals.directPartCount} made here directly`}
              />
            </div>
            {simulation.data.totals.soleSourcedPartCount > 0 && (
              <div className="border-l-2 border-magma pl-3">
                <p className="text-[13px] text-bone">
                  {simulation.data.totals.soleSourcedPartCount} part
                  {simulation.data.totals.soleSourcedPartCount === 1 ? " has" : "s have"} no other source at all.
                </p>
                <p className="mt-1 text-[12px] text-lichen">
                  Those cannot be recovered by shifting volume. They need a substitute part or a new qualification.
                </p>
              </div>
            )}
          </Panel>
        )}

        {simulation.data && (
          <Panel eyebrow="Context" title={simulation.data.target.name} bodyClassName="p-0">
            <dl className="divide-y divide-rule/60">
              {Object.entries(simulation.data.target.detail).map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-3 px-4 py-2">
                  <dt className="text-[12px] text-lichen">{label}</dt>
                  <dd className="font-mono text-[12px] tabular-nums text-bone">{value}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        )}
      </div>

      {/* ---------------------------------------------------------- Main column */}
      <div className="min-w-0 space-y-6">
        <Panel
          eyebrow={simulation.data ? `${simulation.data.target.kind} · ${simulation.data.target.subtitle}` : "Step 2"}
          title={simulation.data ? `Rupture profile — ${simulation.data.target.name}` : "Rupture profile"}
          bodyClassName="p-0"
        >
          {!id ? (
            <StateBlock
              state="empty"
              title="Pick something to take offline"
              message="Choose a plant or a region on the left. Faultline traces every part it feeds, follows those parts up through the bill of materials, and shows which finished goods stop."
            />
          ) : simulation.error ? (
            <StateBlock
              state="error"
              title={simulation.error.code === "NOT_FOUND" ? "No such plant or region" : "Could not run the scenario"}
              message={simulation.error.message}
              action={
                simulation.error.retryable ? (
                  <button
                    onClick={simulation.reload}
                    className="rounded-xs border border-rule-bright px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.1em] text-lichen hover:text-bone"
                  >
                    Try again
                  </button>
                ) : undefined
              }
            />
          ) : simulation.loading ? (
            <StateBlock state="loading" title="Propagating through the bill of materials" />
          ) : simulation.data && simulation.data.graph.nodes.length === 0 ? (
            <StateBlock
              state="empty"
              title="Nothing depends on this"
              message="No part in the catalogue is built here, and no material sourced here reaches a product. That is a genuinely safe single point."
            />
          ) : simulation.data ? (
            <StrataDiagram graph={simulation.data.graph} scenarioKey={`${kind}:${id}`} />
          ) : null}
        </Panel>

        {simulation.data && simulation.data.affectedProducts.length > 0 && (
          <Panel
            eyebrow="Every finished good the rupture reaches"
            title="Products affected"
            bodyClassName=""
            action={<span className="font-mono text-[11px] text-lichen-dim">{simulation.data.affectedProducts.length} of {simulation.data.totals.productCount}</span>}
          >
            <ScrollArea>
              <table className="w-full min-w-[760px] border-collapse">
                <thead>
                  <tr>
                    <Th>Product</Th>
                    <Th align="right">Supply gap</Th>
                    <Th align="right">Levels down</Th>
                    <Th align="right">Parts hit</Th>
                    <Th align="right">Monthly revenue</Th>
                    <Th align="right">At risk</Th>
                  </tr>
                </thead>
                <tbody>
                  {simulation.data.affectedProducts.map((product) => (
                    <tr key={product.sku} className="transition-colors hover:bg-shelf/60">
                      <Td>
                        <Link href={`/products/${encodeURIComponent(product.sku)}`} className="hover:underline">
                          {product.name}
                        </Link>
                        <p className="mt-1 truncate text-[11px] text-lichen-dim">
                          via {product.sampleParts.map((part) => part.name).slice(0, 2).join(", ")}
                          {product.sampleParts.length > 2 ? ` +${product.affectedPartCount - 2} more` : ""}
                        </p>
                      </Td>
                      <Td align="right">
                        <span className="font-mono text-[12px] text-magma">{percent(product.worstLostSharePct)}</span>
                        <SupplyBar lostPct={product.worstLostSharePct} className="mt-1.5" />
                      </Td>
                      <Td align="right" mono>
                        {product.nearestHops}
                      </Td>
                      <Td align="right" mono>
                        {count(product.affectedPartCount)}
                      </Td>
                      <Td align="right" mono>
                        {money(product.monthlyRevenueUsd)}
                      </Td>
                      <Td align="right" mono className="text-magma">
                        {money(product.revenueAtRiskUsd)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollArea>
          </Panel>
        )}

        <div className="grid gap-6 xl:grid-cols-2">
          {simulation.data && simulation.data.directParts.length > 0 && (
            <Panel eyebrow="Hit first" title="Parts that lose supply" bodyClassName="">
              <ScrollArea className="max-h-[520px] overflow-y-auto">
                <table className="w-full min-w-[420px] border-collapse">
                  <thead className="sticky top-0 bg-crust">
                    <tr>
                      <Th>Part</Th>
                      <Th align="right">Lost</Th>
                      <Th align="right">Left</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {simulation.data.directParts.map((part) => (
                      <tr key={part.partNumber} className="transition-colors hover:bg-shelf/60">
                        <Td>
                          <Link href={`/parts/${encodeURIComponent(part.partNumber)}`} className="hover:underline">
                            {part.name}
                          </Link>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[10px] text-lichen-dim">{part.partNumber}</span>
                            {part.soleSource && <Tag tone="loss">sole source</Tag>}
                            {part.viaMaterial && <Tag tone="caution">via {part.viaMaterial}</Tag>}
                          </div>
                        </Td>
                        <Td align="right" mono className="text-magma">
                          {percent(part.lostSharePct)}
                        </Td>
                        <Td align="right" mono className={part.remainingSharePct > 0 ? "text-copper" : "text-lichen-dim"}>
                          {percent(part.remainingSharePct)}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollArea>
            </Panel>
          )}

          {simulation.data && (
            <div className="space-y-6">
              {simulation.data.materials.length > 0 && (
                <Panel eyebrow="Comes out of the ground here" title="Raw materials" bodyClassName="">
                  <ScrollArea>
                    <table className="w-full min-w-[380px] border-collapse">
                      <thead>
                        <tr>
                          <Th>Material</Th>
                          <Th align="right">World share</Th>
                          <Th align="right">Parts</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {simulation.data.materials.map((material) => (
                          <tr key={material.materialId}>
                            <Td>{material.name}</Td>
                            <Td align="right" mono className={material.globalSharePct >= 60 ? "text-magma" : ""}>
                              {percent(material.globalSharePct)}
                            </Td>
                            <Td align="right" mono>
                              {material.partCount}
                            </Td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </ScrollArea>
                </Panel>
              )}

              {simulation.data.disruptionHistory.length > 0 && (
                <Panel eyebrow="It has happened here before" title="Disruption history" bodyClassName="divide-y divide-rule/60 p-0">
                  {simulation.data.disruptionHistory.map((event) => (
                    <article key={event.id} className="px-4 py-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="text-[13px] text-bone">{event.name}</h3>
                        <span className="shrink-0 font-mono text-[11px] text-lichen-dim">{event.year}</span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Tag>{event.disruptionType}</Tag>
                        <span className="font-mono text-[11px] text-lichen-dim">{days(event.downtimeDays)} impaired</span>
                      </div>
                      <p className="mt-2 text-[12px] leading-relaxed text-lichen">{event.summary}</p>
                    </article>
                  ))}
                </Panel>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
