"use client";

import { BarChart3, type LucideIcon, ShoppingBag, ShoppingCart, TrendingDown, TrendingUp, Trophy, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Donut, Spark, TrendLines } from "@/components/charts";
import { Badge, Segmented } from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/format";
import type { BestSeller, Dashboard, DashboardPeriod, RecentDocument } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

export function Panel({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-2xl border border-line bg-surface p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A row of choices where one is on, like the period buttons at the top of the dashboard. */
function Choice<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (next: T) => void }) {
  return <Segmented value={value} options={options} onChange={onChange} />;
}

function Figure({ icon: Icon, label, hint, value, chip, bad }: { icon: LucideIcon; label: string; hint: string; value: string; chip: string; bad?: boolean }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-5 transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-18px_rgb(74_20_24/0.3)]">
      <div className="flex items-center gap-3">
        <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${chip}`}><Icon aria-hidden className="size-5" strokeWidth={1.9} /></span>
        <span className="text-sm font-semibold text-ink-soft">{label}</span>
      </div>
      <p className={`mt-4 truncate text-[26px] leading-none font-bold tracking-tight tabular-nums ${bad ? "text-danger" : ""}`}>{value}</p>
      <p className="mt-2 text-xs text-ink-faint">{hint}</p>
    </div>
  );
}

const STATUS_TONE: Record<string, "success" | "warning" | "danger" | "neutral"> = {
  paid: "success", posted: "warning", partially_paid: "warning", received: "success", partial: "warning",
  sent: "neutral", accepted: "success", invoiced: "success", cancelled: "danger", expired: "danger", closed: "neutral", draft: "neutral",
};

function Sellers({ rows, show, money }: { rows: BestSeller[]; show: "quantity" | "amount"; money: (value: string) => string }) {
  const { t } = useWorkspace();
  if (!rows.length) return <p className="text-sm text-ink-soft">{t("No sales yet.")}</p>;
  const top = Math.max(...rows.map((row) => Number(show === "quantity" ? row.quantity : row.amount)), 1);
  return (
    <ol className="space-y-1 text-sm">
      {rows.map((row, index) => (
        <li key={row.product} className="relative flex items-center gap-3 overflow-hidden rounded-xl px-2 py-2.5">
          <span aria-hidden className="absolute inset-y-0 start-0 rounded-xl bg-accent-soft" style={{ width: `${(Number(show === "quantity" ? row.quantity : row.amount) / top) * 100}%` }} />
          <span className="relative flex size-6 shrink-0 items-center justify-center rounded-full bg-surface text-xs font-bold text-link">{index + 1}</span>
          <Link href={`/inventory/items/${row.product}`} className="relative min-w-0 flex-1 hover:underline">
            <span className="block truncate font-medium">{row.name}</span>
            <span className="block truncate font-mono text-xs text-ink-soft">{row.sku}</span>
          </Link>
          <span className="relative shrink-0 font-bold tabular-nums">{show === "quantity" ? row.quantity : money(row.amount)}</span>
        </li>
      ))}
    </ol>
  );
}

/** The month against each shop's target. A shop sees its own; the office sees them all. */
function MonthTargets({ rows, money }: { rows: Dashboard["sales"]["targets"]; money: (value: string | number) => string }) {
  const { locale, t } = useWorkspace();
  return (
    <ul className="mt-4 space-y-3">
      {rows.map((row) => {
        const left = Number(row.target) - Number(row.sold);
        return (
          <li key={row.branch} className="text-sm tabular-nums">
            <div className="flex flex-wrap justify-between gap-x-4">
              <span>
                <span className="text-white/70">{rows.length > 1 ? (locale === "ar" && row.name_ar) || row.name : t("Target of the month")}</span>{" "}
                <b>{rows.length > 1 ? `${money(row.sold)} / ${money(row.target)}` : money(row.target)}</b>
              </span>
              <span className="text-white/80">{left <= 0 ? `${t("Target reached")} · ` : rows.length > 1 ? "" : `${t("Still to sell")} ${money(left)} · `}<b className="text-white">{row.percent}%</b></span>
            </div>
            <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-white/15"><span className="block h-2 rounded-full bg-gold" style={{ width: `${Math.max(0, Math.min(Number(row.percent), 100))}%` }} /></span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The home page staff know from their previous system: four totals with a period switch, money
 * in and out by month, this month at a glance, bought against sold through the year, the latest
 * documents and the best sellers.
 */
export function BusinessOverview({ data }: { data: Dashboard }) {
  const { can, company, locale, t } = useWorkspace();
  const [period, setPeriod] = useState<DashboardPeriod>("week");
  const [tab, setTab] = useState<keyof Dashboard["recent"]>("sales");
  const money = (value: string | number) => formatMoney(value, company.currency, locale);
  const totals = data.periods[period];
  const monthName = new Intl.DateTimeFormat(locale === "ar" ? "ar-KW-u-nu-latn" : "en-GB", { month: "short" });
  const longMonth = new Intl.DateTimeFormat(locale === "ar" ? "ar-KW-u-nu-latn" : "en-GB", { month: "long", year: "numeric" });
  const label = (month: string) => monthName.format(new Date(`${month}-01T00:00:00`));
  const hint = (month: string) => longMonth.format(new Date(`${month}-01T00:00:00`));
  const recentHref: Record<keyof Dashboard["recent"], string> = {
    sales: "/sales/invoices", purchases: "/purchasing/orders", quotations: "/sales/quotations", payments: "/sales/receipts",
  };
  const rows: RecentDocument[] = data.recent[tab];
  const profit = Number(totals.profit);
  const change = data.sales.change_percent === null ? null : Math.round(Number(data.sales.change_percent));
  const bestMonth = data.yearly.reduce<Dashboard["yearly"][number] | null>((best, row) => (Number(row.sold) > Number(best?.sold ?? 0) ? row : best), null);
  const left = Number(data.month_mix.revenue) - Number(data.month_mix.purchase) - Number(data.month_mix.expense);
  const net = data.cash_flow.reduce((sum, row) => sum + Number(row.received) - Number(row.sent), 0);

  return (
    <>
      <section className="relative overflow-hidden rounded-3xl bg-panel p-6 text-white sm:p-7">
        <span aria-hidden className="absolute -end-16 -top-24 size-72 rounded-full bg-[#b3262d]/45 blur-3xl" />
        <span aria-hidden className="absolute -bottom-24 start-1/3 size-64 rounded-full bg-gold/20 blur-3xl" />
        <div className="relative grid items-end gap-6 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <p className="text-sm text-white/70">{t("Sales this month, after returns")}</p>
            <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">{money(data.sales.month)}</p>
            <p className="mt-2 text-sm text-white/80 tabular-nums">{t("Sales")} {money(data.sales.month_gross)} − {t("Returns")} {money(data.sales.month_returned)}</p>
            <MonthTargets rows={data.sales.targets} money={money} />
            <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-white/80">
              {change !== null ? (
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${change >= 0 ? "bg-gold/25 text-gold-soft" : "bg-danger/25 text-danger-soft"}`}>
                  {change >= 0 ? <TrendingUp aria-hidden className="size-3.5" /> : <TrendingDown aria-hidden className="size-3.5" />}
                  {Math.abs(change)}%
                </span>
              ) : null}
              <span>{change === null ? t("No sales last month to compare with.") : t(change >= 0 ? "more than last month" : "less than last month")} · {data.sales.month_count} {t(data.sales.month_count === 1 ? "invoice" : "invoices")}</span>
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href="/till" className="inline-flex h-11 items-center gap-2 rounded-xl bg-white px-4 text-sm font-bold text-ink transition-transform hover:-translate-y-0.5"><ShoppingCart aria-hidden className="size-4" />{t("Open the till")}</Link>
              {can("sales.invoice.create") ? <Link href="/sales/invoices?new=1" className="inline-flex h-11 items-center gap-2 rounded-xl bg-white/10 px-4 text-sm font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/15">{t("New invoice")}</Link> : null}
              <Link href="/purchasing/add" className="inline-flex h-11 items-center gap-2 rounded-xl bg-white/10 px-4 text-sm font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/15">{t("Add purchase")}</Link>
            </div>
          </div>
          <div>
            <p className="mb-1 text-end text-xs text-white/60">{t("Sales day by day")}</p>
            <div className="h-28"><Spark values={data.sales.series.map((point) => Number(point.amount))} height={112} /></div>
          </div>
        </div>
      </section>

      <div className="mt-5 mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{t("At a glance")}</h2>
        <Choice
          value={period}
          onChange={setPeriod}
          options={[["today", t("Today")], ["week", t("Last 7 days")], ["month", t("This month")], ["year", t("This year")]]}
        />
      </div>
      <div className={`grid gap-3 ${data.show_profit ? "sm:grid-cols-2 xl:grid-cols-4" : "sm:grid-cols-3"}`}>
        <Figure icon={BarChart3} label={t("Total sale")} hint={t("What customers bought")} value={money(totals.sale)} chip="bg-accent-soft text-link" />
        <Figure icon={Undo2} label={t("Sale return")} hint={t("What customers gave back")} value={money(totals.sale_return)} chip="bg-surface-muted text-ink" />
        <Figure icon={ShoppingBag} label={t("Total purchase")} hint={t("What we bought from suppliers")} value={money(totals.purchase)} chip="bg-surface-muted text-ink" />
        {data.show_profit ? <Figure icon={Trophy} label={t("Profit")} hint={t("Sales minus the cost of the goods")} value={money(totals.profit)} chip={profit < 0 ? "bg-danger-soft text-danger" : "bg-gold-soft text-gold-strong"} bad={profit < 0} /> : null}
      </div>

      <div className={`mt-4 grid gap-4 ${data.show_profit ? "xl:grid-cols-[2fr_1fr]" : ""}`}>
        <Panel title={t("Sold and bought, month by month")} action={<span className="text-xs text-ink-soft">{data.today.slice(0, 4)} · {company.currency}</span>}>
          {bestMonth ? <p className="-mt-2 mb-4 text-sm text-ink-soft">{t("Best month for sales")}: <b className="text-ink">{hint(bestMonth.month)}</b> · {money(bestMonth.sold)}</p> : null}
          <TrendLines
            title={t("Sold and bought, month by month")}
            names={[t("Sold amount"), t("Purchased amount")]}
            format={(v) => money(v)}
            points={data.yearly.map((p) => ({ label: label(p.month), hint: hint(p.month), first: Number(p.sold), second: Number(p.purchased) }))}
          />
        </Panel>
        {data.show_profit ? <Panel title={`${t("Where the money went")} · ${hint(data.today.slice(0, 7))}`}>
          <Donut
            caption={t(left < 0 ? "Short by" : "Left over")}
            centre={money(Math.abs(left))}
            format={(v) => money(v)}
            parts={[
              { label: t("Purchase"), value: Number(data.month_mix.purchase), colour: "#8a181c" },
              { label: t("Expense"), value: Number(data.month_mix.expense), colour: "#d6a447" },
              { label: t(left < 0 ? "Short by" : "Left over"), value: Math.max(left, 0), colour: "#c9aaa6" },
            ]}
          />
          <p className="mt-4 rounded-xl bg-surface-muted px-3 py-2 text-center text-sm text-ink-soft">{t("Revenue")} <b className="text-ink">{money(data.month_mix.revenue)}</b></p>
        </Panel> : null}
      </div>

      <div className="mt-4">
        <Panel title={t("Money in and money out")} action={<span className="text-xs text-ink-soft">{t("Last 7 months")} · {company.currency}</span>}>
          <p className="-mt-2 mb-4 text-sm text-ink-soft">{t(net >= 0 ? "More money came in than went out" : "More money went out than came in")}: <b className={net >= 0 ? "text-success" : "text-danger"}>{money(Math.abs(net))}</b></p>
          <TrendLines
            title={t("Money in and money out")}
            names={[t("Payment received"), t("Payment sent")]}
            format={(v) => money(v)}
            height={220}
            width={1200}
            points={data.cash_flow.map((p) => ({ label: label(p.month), hint: hint(p.month), first: Number(p.received), second: Number(p.sent) }))}
          />
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[3fr_2fr]">
        <Panel
          title={t("Recent transactions")}
          action={
            <Choice
              value={tab}
              onChange={setTab}
              options={[["sales", t("Sale")], ["purchases", t("Purchase")], ["quotations", t("Quotation")], ["payments", t("Payment")]]}
            />
          }
        >
          {rows.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs tracking-wide text-ink-soft uppercase">
                  <tr>
                    <th className="pb-2 text-start font-medium">{t("Date")}</th>
                    <th className="pb-2 text-start font-medium">{t("Reference")}</th>
                    <th className="pb-2 text-start font-medium">{tab === "purchases" ? t("Supplier") : t("Customer")}</th>
                    <th className="pb-2 text-start font-medium">{t("Status")}</th>
                    <th className="pb-2 text-end font-medium">{t("Grand total")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td className="py-2.5 whitespace-nowrap">{formatDate(row.date, locale)}</td>
                      <td className="py-2.5"><Link href={`${recentHref[tab]}?open=${row.id}`} className="font-mono text-xs text-link hover:underline">{row.number}</Link></td>
                      <td className="max-w-[14rem] truncate py-2.5">{row.party}</td>
                      <td className="py-2.5"><Badge tone={STATUS_TONE[row.status] ?? "neutral"}>{t(row.status_label)}</Badge></td>
                      <td className="py-2.5 text-end font-medium tabular-nums">{formatMoney(row.amount, row.currency, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-ink-soft">{t("Nothing here yet.")}</p>
          )}
        </Panel>
        <Panel title={t("Best seller this month")} action={<span className="text-xs text-ink-soft">{t("Top 5 by quantity")}</span>}>
          <Sellers rows={data.best_sellers.month_quantity} show="quantity" money={money} />
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Panel title={`${t("Best seller")} ${data.today.slice(0, 4)}`} action={<span className="text-xs text-ink-soft">{t("Top 5 by quantity")}</span>}>
          <Sellers rows={data.best_sellers.year_quantity} show="quantity" money={money} />
        </Panel>
        <Panel title={`${t("Best seller")} ${data.today.slice(0, 4)}`} action={<span className="text-xs text-ink-soft">{t("Top 5 by value")}</span>}>
          <Sellers rows={data.best_sellers.year_amount} show="amount" money={money} />
        </Panel>
      </div>
    </>
  );
}
