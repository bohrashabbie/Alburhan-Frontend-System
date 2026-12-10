"use client";

import { Flame, Megaphone, PackageX, Snail, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { AskShowroom, StockNeed, Trend, useProductMovement } from "@/components/product-movement";
import { Badge, Button, EmptyState, ErrorBanner, Loading, PageHeader } from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/format";
import type { FastSeller, SlowSeller } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

type Tab = "reorder" | "fast" | "slow";
type Target = { kind: "reorder"; row: FastSeller } | { kind: "clearance"; row: SlowSeller };

function Places({ row }: { row: FastSeller | SlowSeller }) {
  if (!row.places.length) return <span className="text-ink-faint">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {row.places.slice(0, 4).map((place) => (
        <span key={place.warehouse} className="rounded-md bg-surface-muted px-1.5 py-0.5 text-xs whitespace-nowrap text-ink-soft">{place.name} <b className="text-ink">{place.quantity}</b></span>
      ))}
      {row.places.length > 4 ? <span className="text-xs text-ink-faint">+{row.places.length - 4}</span> : null}
    </span>
  );
}

export default function ProductMovementPage() {
  const { company, locale, t } = useWorkspace();
  const params = useSearchParams();
  const [days, setDays] = useState(30);
  const [tab, setTab] = useState<Tab>(params.get("tab") === "slow" ? "slow" : "reorder");
  const [target, setTarget] = useState<Target | null>(null);
  const movement = useProductMovement(days, 100);
  const data = movement.data;
  const money = (value: string) => formatMoney(value, company.currency, locale);
  const th = "px-4 py-2.5 text-start font-medium";

  const tiles: [Tab, typeof Flame, string, string, string][] = data ? [
    ["reorder", PackageX, t("Reorder now"), String(data.summary.to_reorder), t("fast sellers running out")],
    ["fast", TrendingUp, t("Selling fast"), String(data.summary.selling), t("products sold in this time")],
    ["slow", Snail, t("Not selling"), String(data.summary.not_selling), `${money(data.summary.not_selling_value)} ${t("held in stock")}`],
  ] : [];
  const tileTone: Record<Tab, string> = { reorder: "bg-accent text-white", fast: "bg-gold text-white", slow: "bg-panel text-white" };
  const fastRows = data ? (tab === "reorder" ? data.alerts : data.fast) : [];

  return (
    <>
      <PageHeader title={t("Fast and slow sellers")} description={t("What sells the most and must be reordered, and what sits in stock without selling.")} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-sm text-ink-soft">{t("Looking at the last")}</span>
        {[7, 30, 90].map((n) => (
          <button key={n} type="button" onClick={() => setDays(n)} className={`h-10 rounded-full px-4 text-sm font-semibold transition-colors ${days === n ? "bg-panel text-white" : "border border-line-strong bg-surface text-ink hover:bg-surface-muted"}`}>{n} {t("days")}</button>
        ))}
      </div>
      <ErrorBanner error={movement.error} />
      {!data ? (movement.error ? null : <Loading label={t("Loading…")} />) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {tiles.map(([key, Icon, label, value, hint]) => (
              <button key={key} type="button" onClick={() => setTab(key)} aria-pressed={tab === key} className={`flex items-center gap-4 rounded-2xl p-5 text-start shadow-sm transition-transform hover:-translate-y-0.5 ${tab === key ? tileTone[key] : "border border-line bg-surface"}`}>
                <span className={`flex size-12 shrink-0 items-center justify-center rounded-xl ${tab === key ? "bg-white/15" : "bg-surface-muted text-panel"}`}><Icon aria-hidden className="size-6" strokeWidth={1.8} /></span>
                <span className="min-w-0">
                  <span className="block text-2xl font-bold tabular-nums">{value}</span>
                  <span className="block text-sm font-semibold">{label}</span>
                  <span className={`block truncate text-xs ${tab === key ? "text-white/80" : "text-ink-soft"}`}>{hint}</span>
                </span>
              </button>
            ))}
          </div>

          <div className="mt-4 overflow-x-auto rounded-2xl border border-line bg-surface">
            {tab === "slow" ? (
              data.slow.length === 0 ? <EmptyState title={t("Everything in stock is selling.")} description={t("No product sat without a sale in this time.")} /> : (
                <table className="w-full min-w-[52rem] text-sm">
                  <thead className="border-b border-line bg-surface-muted text-xs tracking-wide text-ink-soft uppercase">
                    <tr><th className={th}>{t("Product")}</th><th className={th}>{t("Where it is")}</th><th className="px-4 py-2.5 text-end font-medium">{t("In stock")}</th><th className="px-4 py-2.5 text-end font-medium">{t("Value")}</th><th className={th}>{t("Last sale")}</th><th className="px-4 py-2.5" /></tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.slow.map((row) => (
                      <tr key={row.product} className="hover:bg-surface-muted/50">
                        <td className="px-4 py-2.5"><Link href={`/inventory/items/${row.product}`} className="font-medium hover:underline">{row.name}</Link><span className="block font-mono text-xs text-ink-soft">{row.sku}{row.brand ? ` · ${row.brand}` : ""}</span></td>
                        <td className="px-4 py-2.5"><Places row={row} /></td>
                        <td className="px-4 py-2.5 text-end font-semibold tabular-nums">{row.stock}</td>
                        <td className="px-4 py-2.5 text-end tabular-nums">{money(row.value)}</td>
                        <td className="px-4 py-2.5 whitespace-nowrap">{row.last_sold ? <>{formatDate(row.last_sold, locale)}<span className="block text-xs text-ink-soft">{row.days_idle} {t("days ago")}</span></> : <span className="text-ink-soft">{t("never sold here")}</span>}</td>
                        <td className="px-4 py-2.5 text-end">{row.asked ? <Badge tone="neutral">{t("Asked")}</Badge> : <Button variant="secondary" className="!h-9 !px-3 !text-sm" onClick={() => setTarget({ kind: "clearance", row })}><Megaphone aria-hidden className="size-4" />{t("Tell showroom")}</Button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            ) : fastRows.length === 0 ? (
              <EmptyState title={t(tab === "reorder" ? "Nothing to reorder" : "No sales in this time")} description={t(tab === "reorder" ? "Every fast seller has enough stock." : "Choose a longer time.")} />
            ) : (
              <table className="w-full min-w-[56rem] text-sm">
                <thead className="border-b border-line bg-surface-muted text-xs tracking-wide text-ink-soft uppercase">
                  <tr><th className={th}>#</th><th className={th}>{t("Product")}</th><th className="px-4 py-2.5 text-end font-medium">{t("Sold")}</th><th className="px-4 py-2.5 text-end font-medium">{t("Sales")}</th><th className="px-4 py-2.5 text-end font-medium">{t("In stock")}</th><th className={th}>{t("Where it is")}</th><th className={th}>{t("Stock")}</th><th className="px-4 py-2.5" /></tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {fastRows.map((row, index) => (
                    <tr key={row.product} className="hover:bg-surface-muted/50">
                      <td className="px-4 py-2.5 text-ink-soft tabular-nums">{index + 1}</td>
                      <td className="px-4 py-2.5"><Link href={`/inventory/items/${row.product}`} className="font-medium hover:underline">{row.name}</Link><span className="block font-mono text-xs text-ink-soft">{row.sku}{row.brand ? ` · ${row.brand}` : ""}</span></td>
                      <td className="px-4 py-2.5 text-end font-semibold whitespace-nowrap tabular-nums">{row.sold} <Trend row={row} /><span className="block text-xs font-normal text-ink-soft">{t("before")}: {row.sold_before}</span></td>
                      <td className="px-4 py-2.5 text-end tabular-nums">{money(row.amount)}</td>
                      <td className="px-4 py-2.5 text-end font-semibold tabular-nums">{row.stock}</td>
                      <td className="px-4 py-2.5"><Places row={row} /></td>
                      <td className="px-4 py-2.5 whitespace-nowrap"><StockNeed row={row} /></td>
                      <td className="px-4 py-2.5 text-end">{row.asked ? <Badge tone="neutral">{t("Asked")}</Badge> : <Button variant={row.status === "ok" ? "secondary" : "primary"} className="!h-9 !px-3 !text-sm" onClick={() => setTarget({ kind: "reorder", row })}>{t("Reorder")}{Number(row.suggested) > 0 ? ` ${row.suggested}` : ""}</Button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <p className="mt-3 text-xs text-ink-soft">{t("Counted from invoices and till sales made in this system. A fast seller is flagged when its stock covers fewer than")} {data.low_cover_days} {t("days of sales.")}</p>
        </>
      )}
      <AskShowroom target={target} onClose={() => setTarget(null)} onSent={() => movement.mutate()} />
    </>
  );
}
