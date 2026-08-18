"use client";

import Link from "next/link";
import { useApi } from "@/lib/client/api";
import { Panel, RiskScore, ScrollArea, StateBlock, Stat, Tag, Td, Th } from "@/components/ui";
import { count, money } from "@/lib/format";
import type { ConcentrationFinding, Overview, RegionExposure, SoleSourceFinding } from "@/lib/domain/types";

/**
 * The overview opens with a finding, not a stat grid.
 *
 * A number like "756 nodes" tells a reader nothing about whether they should
 * care. The single worst concentration in the graph, written as a sentence,
 * tells them immediately - and it is computed live, so it changes when the data
 * changes rather than being a hard-coded headline.
 */
export default function OverviewPage() {
  const overview = useApi<Overview>("/api/overview");
  const risks = useApi<{ soleSource: SoleSourceFinding[]; concentration: ConcentrationFinding[] }>("/api/risks?limit=6");
  // Fetched separately from the counters: it is the slowest query in the app,
  // and there is no reason for the headline numbers to wait for it.
  const regions = useApi<RegionExposure[]>("/api/regions?limit=8");

  if (overview.error) {
    return (
      <Panel className="mt-8">
        <StateBlock
          state="error"
          title={overview.error.code === "CONFIG_MISSING" ? "Not connected to CognoDB yet" : "Cannot load the graph"}
          message={
            overview.error.code === "CONFIG_MISSING"
              ? "Copy .env.example to .env.local, paste the connection details from console.cognodb.com, then restart the dev server."
              : `${overview.error.message}${overview.error.retryable ? " Retrying may work." : ""}`
          }
          action={
            <button
              onClick={overview.reload}
              className="rounded-xs border border-rule-bright px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.1em] text-lichen hover:text-bone"
            >
              Try again
            </button>
          }
        />
      </Panel>
    );
  }

  const headline = risks.data?.soleSource[0] ?? null;

  return (
    <div className="space-y-6">
      {/* ---------------------------------------------------------------- Hero */}
      <section className="relative overflow-hidden rounded-sm border border-rule bg-crust">
        {/* Strata rule: a quiet echo of the diagram, not a gradient wash. */}
        <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-1/2 lg:block" aria-hidden>
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <div
              key={index}
              className="absolute left-0 right-0 border-t border-rule/70"
              style={{ top: `${12 + index * 16}%` }}
            />
          ))}
          <div className="absolute bottom-[12%] left-0 right-0 border-t border-magma-edge" />
        </div>

        <div className="relative max-w-3xl px-6 py-10 lg:px-8 lg:py-12">
          <p className="eyebrow">Where the stress is concentrated right now</p>

          {overview.loading || risks.loading ? (
            <div className="mt-4 space-y-3">
              <div className="h-9 w-3/4 animate-pulse rounded-xs bg-shelf" />
              <div className="h-9 w-2/3 animate-pulse rounded-xs bg-shelf" />
            </div>
          ) : headline ? (
            <>
              <h1 className="display mt-4 text-[30px] leading-[1.12] sm:text-[38px]">
                <span className="text-magma">{headline.facilityName}</span> is the only plant on earth that makes{" "}
                <Link
                  href={`/parts/${encodeURIComponent(headline.partNumber)}`}
                  className="underline decoration-rule-bright decoration-1 underline-offset-4 hover:decoration-bone"
                >
                  {headline.name}
                </Link>
                .
              </h1>
              <p className="mt-4 max-w-xl text-[14px] leading-relaxed text-lichen">
                It reaches {headline.productCount} of the {overview.data?.counts.products ?? 0} finished products in this
                catalogue, carrying {money(headline.revenueExposedUsd)} of monthly revenue. Requalifying a replacement
                takes about {headline.requalificationWeeks} weeks
                {headline.hasQualifiedAlternate ? ", though a qualified substitute part already exists." : "."}
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  href={`/simulate?kind=facility&id=${encodeURIComponent(headline.facilityId)}`}
                  className="rounded-xs border border-magma/60 bg-magma/15 px-3 py-2 font-mono text-[11px] uppercase tracking-[0.1em] text-magma transition-colors hover:bg-magma/25"
                >
                  Take this plant offline
                </Link>
                <Link
                  href="/risks"
                  className="rounded-xs border border-rule-bright px-3 py-2 font-mono text-[11px] uppercase tracking-[0.1em] text-lichen transition-colors hover:text-bone"
                >
                  See the full register
                </Link>
              </div>
            </>
          ) : (
            <h1 className="display mt-4 text-[30px] leading-[1.12]">
              No single-source parts in this dataset. Load the seed data to populate the graph.
            </h1>
          )}
        </div>
      </section>

      {/* ------------------------------------------------------------- Counters */}
      <Panel eyebrow="What is in the graph" title="Dataset" bodyClassName="grid gap-6 p-5 sm:grid-cols-3 lg:grid-cols-6">
        {overview.loading ? (
          <div className="sm:col-span-3 lg:col-span-6">
            <StateBlock state="loading" title="Counting nodes" />
          </div>
        ) : (
          <>
            <Stat label="Products" value={count(overview.data?.counts.products ?? 0)} />
            <Stat label="Parts" value={count(overview.data?.counts.parts ?? 0)} />
            <Stat label="Plants" value={count(overview.data?.counts.facilities ?? 0)} />
            <Stat label="Suppliers" value={count(overview.data?.counts.suppliers ?? 0)} />
            <Stat label="Regions" value={count(overview.data?.counts.regions ?? 0)} />
            <Stat
              label="Relationships"
              value={count(overview.data?.counts.relationships ?? 0)}
              hint={`Deepest bill of materials: ${overview.data?.deepestBomLevels ?? 0} levels`}
            />
          </>
        )}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        {/* ------------------------------------------------------ Region exposure */}
        <Panel
          eyebrow="Revenue x worst supply gap, the same weighting the simulator uses"
          title="Most exposed regions"
          bodyClassName=""
          action={
            <Link href="/simulate" className="font-mono text-[11px] uppercase tracking-[0.1em] text-lichen hover:text-bone">
              Simulate →
            </Link>
          }
        >
          {regions.error ? (
            <StateBlock
              state="error"
              title="Could not rank regions"
              message={regions.error.message}
              action={
                <button
                  onClick={regions.reload}
                  className="rounded-xs border border-rule-bright px-2.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.1em] text-lichen hover:text-bone"
                >
                  Try again
                </button>
              }
            />
          ) : regions.loading ? (
            <StateBlock state="loading" title="Weighting every region against the full bill of materials" />
          ) : (
            <ScrollArea>
              <table className="w-full min-w-[560px] border-collapse">
                <thead>
                  <tr>
                    <Th>Region</Th>
                    <Th align="right">Plants</Th>
                    <Th align="right">Materials</Th>
                    <Th align="right">Products</Th>
                    <Th align="right">Revenue exposed</Th>
                  </tr>
                </thead>
                <tbody>
                  {(regions.data ?? []).map((region) => (
                    <tr key={region.code} className="group transition-colors hover:bg-shelf/60">
                      <Td>
                        <Link href={`/simulate?kind=region&id=${encodeURIComponent(region.code)}`} className="block">
                          <span className="text-bone">{region.name}</span>
                          <span className="ml-2 text-[11px] text-lichen-dim">{region.country}</span>
                          <span className="mt-1 block">
                            <RiskScore
                              score={Math.max(region.geopoliticalRisk, region.naturalHazardRisk)}
                              label={region.geopoliticalRisk >= region.naturalHazardRisk ? "geopolitical" : "natural hazard"}
                            />
                          </span>
                        </Link>
                      </Td>
                      <Td align="right" mono>
                        {region.facilityCount}
                      </Td>
                      <Td align="right" mono>
                        {region.materialCount}
                      </Td>
                      <Td align="right" mono>
                        {region.productCount}
                      </Td>
                      <Td align="right" mono className="text-magma">
                        {money(region.revenueAtRiskUsd)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollArea>
          )}
        </Panel>

        {/* --------------------------------------------------- Concentration teaser */}
        <Panel
          eyebrow="Two vendors, one owner"
          title="Concentration findings"
          action={
            <Link href="/risks" className="font-mono text-[11px] uppercase tracking-[0.1em] text-lichen hover:text-bone">
              All findings →
            </Link>
          }
          bodyClassName="divide-y divide-rule/60"
        >
          {risks.loading ? (
            <StateBlock state="loading" title="Walking ownership chains" />
          ) : (risks.data?.concentration.length ?? 0) === 0 ? (
            <StateBlock
              state="empty"
              title="No concentration findings"
              message="Every part with more than one plant has genuinely independent owners and locations."
            />
          ) : (
            (risks.data?.concentration ?? []).slice(0, 5).map((finding) => (
              <div key={finding.partNumber} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <Link
                    href={`/parts/${encodeURIComponent(finding.partNumber)}`}
                    className="min-w-0 text-[13px] text-bone hover:underline"
                  >
                    {finding.name}
                  </Link>
                  <span className="shrink-0 font-mono text-[12px] tabular-nums text-magma">
                    {money(finding.revenueExposedUsd)}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {finding.sameOwner && <Tag tone="loss">same owner</Tag>}
                  {finding.sameRegion && <Tag tone="caution">same region</Tag>}
                  <span className="text-[11px] text-lichen-dim">
                    {finding.suppliers.join(" + ")} → {finding.ultimateOwners.join(", ")}
                  </span>
                </div>
              </div>
            ))
          )}
        </Panel>
      </div>

      <p className="px-1 text-[11px] leading-relaxed text-lichen-dim">
        Supplier and plant names in this dataset are fictional. Regions, raw materials, market shares and the historical
        disruptions are modelled on real ones. Revenue-at-risk assumes no inventory buffer, which is the conservative
        reading — see {" "}
        <Link href="/risks" className="underline decoration-rule-bright underline-offset-2 hover:text-lichen">
          the risk register
        </Link>{" "}
        for how each figure is derived.
      </p>
    </div>
  );
}
