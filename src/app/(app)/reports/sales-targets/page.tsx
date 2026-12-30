"use client";

import { useState } from "react";

import { TargetBar } from "@/components/target-bar";
import { EmptyState, ErrorBanner, Loading, PageHeader, TextField } from "@/components/ui";
import { withQuery } from "@/lib/api";
import { useResource } from "@/lib/hooks";
import { decimalsOf, formatAmount } from "@/lib/money";
import type { SalesTargets } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

/** "Daily sale objective" in the previous system: what each salesperson sold against their target. */
export default function SalesTargetsPage() {
  const { company, name, t } = useWorkspace();
  const [period, setPeriod] = useState(new Date().toLocaleDateString("en-CA").slice(0, 7));
  const [year, month] = period.split("-").map(Number);
  const report = useResource<SalesTargets>(year && month ? withQuery("/reports/sales-targets", { company: company.id, year, month }) : null);
  const decimals = decimalsOf(company.currency);
  const r = report.data;
  return (
    <>
      <PageHeader title={t("Sales target report")} description={`${t("What each salesperson invoiced in the month against their monthly target. Set a person's target under User → User list.")} ${company.currency}.`} />
      <div className="mb-4 max-w-xs"><TextField label={t("Month")} type="month" value={period} onChange={(e) => setPeriod(e.target.value)} /></div>
      <ErrorBanner error={report.error} />
      {r?.shops.length ? (
        <section className="mb-6">
          <h2 className="text-lg font-semibold">{t("Shops")}</h2>
          <p className="mb-3 text-sm text-ink-soft">{t("Sales less returns, in this month. Set a shop's target under Settings → Branches.")}</p>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {r.shops.map((shop) => (
              <div key={shop.branch} className="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
                <p className="font-medium">{name(shop)}</p>
                <p className="text-2xl font-bold tabular-nums">{formatAmount(shop.sold, decimals)}</p>
                <p className="text-sm text-ink-soft">{t("Sales")} <span className="tabular-nums">{formatAmount(shop.gross, decimals)}</span> − {t("Returns")} <span className="tabular-nums">{formatAmount(shop.returned, decimals)}</span></p>
                <p className="text-sm text-ink-soft">{t("Target")}: <span className="font-medium text-ink tabular-nums">{formatAmount(shop.target, decimals)}</span></p>
                <TargetBar percent={Number(shop.percent)} />
                <p className="text-sm text-ink-soft">{Number(shop.sold) >= Number(shop.target) ? t("Target reached") : <>{t("Still to sell")}: <span className="font-medium text-ink tabular-nums">{formatAmount(String(Number(shop.target) - Number(shop.sold)), decimals)}</span></>}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}
      {r?.shops.length ? <h2 className="mb-3 text-lg font-semibold">{t("Salespeople")}</h2> : null}
      {!r ? (report.error ? null : <Loading label={t("Loading…")} />) : r.rows.length === 0 ? (
        <EmptyState title={t("No salespeople to show")} description={Number(r.unassigned) ? `${t("Sales with no salesperson")}: ${formatAmount(r.unassigned, decimals)}` : t("Give people a monthly target, or put a salesperson on invoices.")} />
      ) : (
        <>
          <div className="list-scroll rounded-2xl border border-line bg-surface">
            <table className="w-full min-w-[40rem] text-sm">
              <thead className="border-b border-line bg-surface-muted/60 text-xs tracking-wide text-ink-soft uppercase">
                <tr><th className="px-4 py-2.5 text-start font-medium">{t("Salesperson")}</th><th className="px-4 py-2.5 text-end font-medium">{t("Invoices")}</th><th className="px-4 py-2.5 text-end font-medium">{t("Sold")}</th><th className="px-4 py-2.5 text-end font-medium">{t("Target")}</th><th className="w-[30%] px-4 py-2.5 text-start font-medium">{t("Reached")}</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {r.rows.map((row) => {
                  const percent = row.percent === null ? null : Number(row.percent);
                  return (
                    <tr key={row.user}>
                      <td className="px-4 py-3 font-medium">{row.name}</td>
                      <td className="px-4 py-3 text-end tabular-nums">{row.invoices}</td>
                      <td className="px-4 py-3 text-end font-semibold tabular-nums">{formatAmount(row.sold, decimals)}</td>
                      <td className="px-4 py-3 text-end tabular-nums">{Number(row.target) ? formatAmount(row.target, decimals) : <span className="text-ink-faint">—</span>}</td>
                      <td className="px-4 py-3">
                        {percent === null ? <span className="text-xs text-ink-faint">{t("No target set")}</span> : (
                          <TargetBar percent={percent} />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {Number(r.unassigned) ? <p className="mt-3 text-sm text-ink-soft">{t("Sales with no salesperson")}: <span className="font-medium text-ink tabular-nums">{formatAmount(r.unassigned, decimals)}</span></p> : null}
        </>
      )}
    </>
  );
}
