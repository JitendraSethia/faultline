"use client";

import Link from "next/link";
import { use } from "react";
import { Panel, ScrollArea, StateBlock, Stat, SupplyBar, Tag, Td, Th } from "@/components/ui";
import { useApi } from "@/lib/client/api";
import { days, money, moneyExact, percent, quantity } from "@/lib/format";
import type { PartDetail } from "@/lib/domain/types";

/**
 * One part, from every direction: who builds it, what it needs, what needs it,
 * and what could stand in for it.
 */
export default function PartPage({ params }: { params: Promise<{ partNumber: string }> }) {
  const { partNumber } = use(params);
  const part = useApi<PartDetail>(`/api/parts/${encodeURIComponent(partNumber)}`);

  if (part.error) {
    return (
      <Panel className="mt-6">
        <StateBlock
          state="error"
          title={part.error.code === "NOT_FOUND" ? "No such part" : "Could not load this part"}
          message={part.error.message}
          action={
            <Link href="/risks" className="font-mono text-[11px] uppercase tracking-[0.1em] text-lichen hover:text-bone">
              Back to the risk register
            </Link>
          }
        />
      </Panel>
    );
  }

  if (part.loading || !part.data) {
    return (
      <Panel className="mt-6">
        <StateBlock state="loading" title="Loading the part" />
      </Panel>
    );
  }

  const data = part.data;
  const owners = new Set(data.sources.map((source) => source.ultimateOwnerId));
  const regions = new Set(data.sources.map((source) => source.regionCode));
  const soleSource = data.sources.length === 1;
  const hiddenConcentration = data.sources.length > 1 && owners.size === 1;
  const geographicConcentration = data.sources.length > 1 && regions.size === 1;
  const revenueBehind = data.products.reduce((total, product) => total + product.monthlyRevenueUsd, 0);

  return (
    <div className="space-y-6">
      <header className="pt-2">
        <p className="eyebrow">{data.category}</p>
        <h1 className="display mt-2 text-[28px] leading-tight">{data.name}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="font-mono text-[12px] text-lichen-dim">{data.partNumber}</span>
          {soleSource && <Tag tone="loss">single point of failure</Tag>}
          {hiddenConcentration && <Tag tone="loss">one owner behind every plant</Tag>}
          {geographicConcentration && <Tag tone="caution">every plant in one region</Tag>}
        </div>
      </header>

      <Panel bodyClassName="grid gap-6 p-5 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Standard cost" value={moneyExact(data.standardCostUsd)} />
        <Stat
          label="Plants that can build it"
          value={data.sources.length}
          tone={soleSource ? "loss" : "intact"}
          hint={`${owners.size} ultimate owner${owners.size === 1 ? "" : "s"}, ${regions.size} region${regions.size === 1 ? "" : "s"}`}
        />
        <Stat label="Products above it" value={data.products.length} />
        <Stat label="Revenue behind it" value={money(revenueBehind)} hint="Monthly, all products combined" />
      </Panel>

      {(soleSource || hiddenConcentration || geographicConcentration) && (
        <div className="rounded-sm border border-magma-dim bg-magma-dim/15 px-4 py-3">
          <p className="text-[13px] leading-relaxed text-bone">
            {soleSource
              ? `Only ${data.sources[0]?.facilityName} can build this part. Requalifying a second plant takes about ${data.sources[0]?.requalificationWeeks} weeks, so the recovery options below are the whole plan.`
              : hiddenConcentration
                ? `This part reads as multi-sourced, but ${data.sources.map((source) => source.supplierName).join(" and ")} both roll up to ${data.sources[0]?.ultimateOwnerName}. One decision at that level removes every source.`
                : `Every plant that builds this part is in ${data.sources[0]?.regionName}. Independent owners do not help against a regional event.`}
          </p>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Panel eyebrow="Who builds it, and how much each one carries" title="Sources" bodyClassName="">
            <ScrollArea>
              <table className="w-full min-w-[720px] border-collapse">
                <thead>
                  <tr>
                    <Th>Plant</Th>
                    <Th>Ultimate owner</Th>
                    <Th align="right">Share</Th>
                    <Th align="right">Lead time</Th>
                    <Th align="right">Unit cost</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.sources.map((source) => (
                    <tr key={source.facilityId} className="transition-colors hover:bg-shelf/60">
                      <Td>
                        <Link
                          href={`/simulate?kind=facility&id=${encodeURIComponent(source.facilityId)}`}
                          className="hover:underline"
                        >
                          {source.facilityName}
                        </Link>
                        <p className="mt-1 text-[11px] text-lichen-dim">
                          {source.supplierName} · {source.regionName}, {source.country}
                        </p>
                      </Td>
                      <Td>
                        <span className={source.ultimateOwnerName !== source.supplierName ? "text-sulphur" : ""}>
                          {source.ultimateOwnerName}
                        </span>
                      </Td>
                      <Td align="right">
                        <span className="font-mono text-[12px]">{percent(source.sharePct)}</span>
                        <SupplyBar lostPct={source.sharePct} className="mt-1.5" />
                      </Td>
                      <Td align="right" mono>
                        {days(source.leadTimeDays)}
                      </Td>
                      <Td align="right" mono>
                        {moneyExact(source.unitCostUsd)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollArea>
          </Panel>

          <Panel
            eyebrow="Approved substitutes and where they could be built"
            title="Recovery options"
            bodyClassName={data.alternates.length ? "divide-y divide-rule/60 p-0" : ""}
          >
            {data.alternates.length === 0 ? (
              <StateBlock
                state="empty"
                title="No approved substitute"
                message="Nothing in the catalogue is qualified to replace this part. Recovery means new tooling or a redesign, not a purchase order."
              />
            ) : (
              data.alternates.map((option) => (
                <article key={option.partNumber} className="px-4 py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <Link href={`/parts/${encodeURIComponent(option.partNumber)}`} className="text-[13px] hover:underline">
                      {option.name}
                    </Link>
                    <div className="flex items-center gap-2">
                      {option.qualified ? <Tag tone="intact">qualified</Tag> : <Tag tone="caution">not qualified</Tag>}
                      <span className={`font-mono text-[12px] ${option.costDeltaPct > 0 ? "text-magma" : "text-copper"}`}>
                        {option.costDeltaPct > 0 ? "+" : ""}
                        {Math.round(option.costDeltaPct)}% cost
                      </span>
                    </div>
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-lichen">{option.performanceNote}</p>
                  {option.sources.length > 0 && (
                    <p className="mt-2 text-[11px] text-lichen-dim">
                      Built at {option.sources.map((source) => `${source.facilityName} (${source.regionName})`).join(", ")}
                    </p>
                  )}
                </article>
              ))
            )}
          </Panel>
        </div>

        <div className="space-y-6">
          {data.materials.length > 0 && (
            <Panel eyebrow="What it consumes" title="Raw materials" bodyClassName="">
              <ScrollArea>
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      <Th>Material</Th>
                      <Th align="right">Per unit</Th>
                      <Th align="right">Criticality</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.materials.map((material) => (
                      <tr key={material.materialId}>
                        <Td>{material.name}</Td>
                        <Td align="right" mono>
                          {quantity(material.gramsPerUnit)} g
                        </Td>
                        <Td align="right" mono className={material.criticality >= 80 ? "text-magma" : "text-lichen"}>
                          {Math.round(material.criticality)}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollArea>
            </Panel>
          )}

          <Panel eyebrow="Where it ends up" title="Products above this part" bodyClassName="divide-y divide-rule/60 p-0">
            {data.products.length === 0 ? (
              <StateBlock state="empty" title="Not in any product" message="This part is in the catalogue but no bill of materials references it." />
            ) : (
              data.products.map((product) => (
                <Link
                  key={product.sku}
                  href={`/products/${encodeURIComponent(product.sku)}`}
                  className="flex items-baseline justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-shelf/60"
                >
                  <span className="min-w-0 truncate text-[13px]">{product.name}</span>
                  <span className="shrink-0 font-mono text-[11px] text-lichen-dim">
                    {product.hops} {product.hops === 1 ? "level" : "levels"} · {money(product.monthlyRevenueUsd)}
                  </span>
                </Link>
              ))
            )}
          </Panel>

          {(data.usedIn.length > 0 || data.children.length > 0) && (
            <Panel eyebrow="Immediate neighbours" title="One level either way" bodyClassName="grid gap-4 p-4 sm:grid-cols-2">
              <div>
                <p className="stratum-label mb-2">Goes into</p>
                <ul className="space-y-1">
                  {data.usedIn.length === 0 && <li className="text-[12px] text-lichen-dim">Nothing</li>}
                  {data.usedIn.map((neighbour) => (
                    <li key={neighbour.partNumber} className="text-[12px]">
                      <Link href={`/parts/${encodeURIComponent(neighbour.partNumber)}`} className="text-lichen hover:text-bone hover:underline">
                        {neighbour.name}
                      </Link>
                      <span className="ml-1.5 font-mono text-[10px] text-lichen-dim">×{quantity(neighbour.qtyPerUnit)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="stratum-label mb-2">Made from</p>
                <ul className="space-y-1">
                  {data.children.length === 0 && <li className="text-[12px] text-lichen-dim">Nothing — this is a leaf</li>}
                  {data.children.map((neighbour) => (
                    <li key={neighbour.partNumber} className="text-[12px]">
                      <Link href={`/parts/${encodeURIComponent(neighbour.partNumber)}`} className="text-lichen hover:text-bone hover:underline">
                        {neighbour.name}
                      </Link>
                      <span className="ml-1.5 font-mono text-[10px] text-lichen-dim">×{quantity(neighbour.qtyPerUnit)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
