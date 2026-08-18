"use client";

import Link from "next/link";
import { use, useState } from "react";
import { Panel, ScrollArea, StateBlock, Stat, Tag, Td, Th } from "@/components/ui";
import { useApi } from "@/lib/client/api";
import { count, days, money, moneyExact, quantity } from "@/lib/format";
import type { BomLine, CriticalPath, ProductDetail } from "@/lib/domain/types";

const DEPTHS: { value: number; label: string }[] = [
  { value: 1, label: "Top level" },
  { value: 2, label: "2 levels" },
  { value: 3, label: "3 levels" },
  { value: 6, label: "Full explosion" },
];

interface Payload {
  detail: ProductDetail;
  bom: BomLine[];
  criticalPaths: CriticalPath[];
}

export default function ProductPage({ params }: { params: Promise<{ sku: string }> }) {
  // Client components unwrap the params promise with React's `use` hook.
  const { sku } = use(params);
  const [depth, setDepth] = useState(2);

  const product = useApi<Payload>(`/api/products/${encodeURIComponent(sku)}?depth=${depth}`);

  if (product.error) {
    return (
      <Panel className="mt-6">
        <StateBlock
          state="error"
          title={product.error.code === "NOT_FOUND" ? "No such product" : "Could not load this product"}
          message={product.error.message}
          action={
            <Link href="/products" className="font-mono text-[11px] uppercase tracking-[0.1em] text-lichen hover:text-bone">
              Back to products
            </Link>
          }
        />
      </Panel>
    );
  }

  const detail = product.data?.detail;
  const bom = product.data?.bom ?? [];

  return (
    <div className="space-y-6">
      <header className="pt-2">
        <Link href="/products" className="eyebrow hover:text-lichen">
          ← Products
        </Link>
        <h1 className="display mt-2 text-[28px] leading-tight">{detail?.name ?? sku}</h1>
        {detail && (
          <p className="mt-2 font-mono text-[12px] text-lichen-dim">
            {detail.sku} · {detail.category} · launched {detail.launchYear}
          </p>
        )}
      </header>

      <Panel bodyClassName="grid gap-6 p-5 sm:grid-cols-2 lg:grid-cols-5">
        {product.loading && !detail ? (
          <div className="lg:col-span-5">
            <StateBlock state="loading" title="Exploding the bill of materials" />
          </div>
        ) : detail ? (
          <>
            <Stat label="Monthly revenue" value={money(detail.monthlyRevenueUsd)} />
            <Stat label="Units / month" value={count(detail.unitsPerMonth)} hint={`${moneyExact(detail.msrpUsd)} each`} />
            <Stat label="Distinct parts" value={count(detail.distinctParts)} hint="All levels combined" />
            <Stat
              label="Material cost"
              value={moneyExact(detail.bomCostUsd)}
              hint={`${Math.round((detail.bomCostUsd / detail.msrpUsd) * 100)}% of retail price`}
            />
            <Stat
              label="Single points"
              value={count(detail.soleSourcedParts)}
              tone={detail.soleSourcedParts > 0 ? "loss" : "intact"}
              hint="Parts with exactly one plant"
            />
          </>
        ) : null}
      </Panel>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        {/* ------------------------------------------------------------- BOM */}
        <Panel
          eyebrow="Quantities multiplied along every path, then summed across paths"
          title="Bill of materials"
          bodyClassName=""
          action={
            <div className="flex rounded-xs border border-rule p-0.5">
              {DEPTHS.map((option) => (
                <button
                  key={option.value}
                  onClick={() => setDepth(option.value)}
                  aria-pressed={depth === option.value}
                  className={`rounded-xs px-2 py-1 font-mono text-[10px] uppercase tracking-[0.08em] transition-colors ${
                    depth === option.value ? "bg-shelf text-bone" : "text-lichen-dim hover:text-lichen"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          }
        >
          {product.loading ? (
            <StateBlock state="loading" title="Walking the bill of materials" />
          ) : bom.length === 0 ? (
            <StateBlock state="empty" title="No parts at this depth" message="Try a deeper explosion." />
          ) : (
            <ScrollArea className="max-h-[640px] overflow-y-auto">
              <table className="w-full min-w-[620px] border-collapse">
                <thead className="sticky top-0 bg-crust">
                  <tr>
                    <Th>Part</Th>
                    <Th align="right">Qty / unit</Th>
                    <Th align="right">Unit cost</Th>
                    <Th align="right">Extended</Th>
                    <Th align="right">Plants</Th>
                  </tr>
                </thead>
                <tbody>
                  {bom.map((line) => (
                    <tr key={line.partNumber} className="transition-colors hover:bg-shelf/60">
                      <Td>
                        <div className="flex items-center gap-2">
                          {/* Indentation encodes the level, so the hierarchy is visible without a tree widget. */}
                          <span
                            className="inline-block shrink-0 border-l border-rule-bright"
                            style={{ marginLeft: (line.level - 1) * 12, height: 12 }}
                            aria-hidden
                          />
                          <Link href={`/parts/${encodeURIComponent(line.partNumber)}`} className="truncate hover:underline">
                            {line.name}
                          </Link>
                        </div>
                        <p className="mt-1 pl-3 font-mono text-[10px] text-lichen-dim">
                          L{line.level} · {line.partNumber}
                        </p>
                      </Td>
                      <Td align="right" mono>
                        {quantity(line.qtyPerProduct)}
                      </Td>
                      <Td align="right" mono className="text-lichen">
                        {moneyExact(line.standardCostUsd)}
                      </Td>
                      <Td align="right" mono>
                        {moneyExact(line.extendedCostUsd)}
                      </Td>
                      <Td align="right">
                        {line.sourceCount === 1 ? (
                          <Tag tone="loss">1</Tag>
                        ) : (
                          <span className="font-mono text-[12px] text-copper">{line.sourceCount}</span>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollArea>
          )}
        </Panel>

        {/* --------------------------------------------------- Critical path */}
        <Panel
          eyebrow="Longest cumulative lead time, fastest plant at each step"
          title="Critical path"
          bodyClassName="p-0"
        >
          {product.loading ? (
            <StateBlock state="loading" title="Summing lead times along every chain" />
          ) : (product.data?.criticalPaths.length ?? 0) === 0 ? (
            <StateBlock state="empty" title="No lead-time data" />
          ) : (
            <>
              <p className="border-b border-rule px-4 py-3 text-[12px] leading-relaxed text-lichen">
                Shortening anything off this chain changes nothing. The first row is what actually sets how long it takes
                to build one of these from raw materials.
              </p>
              <ol className="divide-y divide-rule/60">
                {(product.data?.criticalPaths ?? []).map((path, index) => (
                  <li key={index} className="px-4 py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-lichen-dim">
                        {index === 0 ? "Critical" : `Alt ${index}`}
                      </span>
                      <span className={`font-mono text-[15px] tabular-nums ${index === 0 ? "text-magma" : "text-lichen"}`}>
                        {days(path.cumulativeLeadTimeDays)}
                      </span>
                    </div>
                    <ol className="mt-2 space-y-1">
                      {path.chain.map((step, stepIndex) => (
                        <li key={step.partNumber} className="flex items-baseline gap-2 text-[12px]">
                          <span className="shrink-0 font-mono text-[10px] text-lichen-dim">
                            {stepIndex === 0 ? "└" : "  ".repeat(stepIndex) + "└"}
                          </span>
                          <Link
                            href={`/parts/${encodeURIComponent(step.partNumber)}`}
                            className="min-w-0 flex-1 truncate text-lichen hover:text-bone hover:underline"
                          >
                            {step.name}
                          </Link>
                          <span className="shrink-0 font-mono text-[11px] tabular-nums text-lichen-dim">
                            {days(step.leadTimeDays)}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </li>
                ))}
              </ol>
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}
