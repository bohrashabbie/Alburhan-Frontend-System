"use client";

import { type ReactNode, useState } from "react";

import { Badge, Button, EmptyState, ErrorBanner, Loading, Modal, PageHeader, SearchField, SelectField, TextField } from "@/components/ui";
import { withQuery } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useResource } from "@/lib/hooks";
import { decimalsOf, formatAmount } from "@/lib/money";
import type { LegacyDocument, LegacyDocuments } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

const label = (key: string) => key.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase());

const trim = (value: number) => String(Math.round(value * 1000) / 1000);

/** One document of the previous system: its facts, payments and product lines. */
export function LegacyDetails({ doc: open, onClose, children }: { doc: LegacyDocument | null; onClose: () => void; children?: ReactNode }) {
  const { company, locale, t } = useWorkspace();
  const decimals = decimalsOf(company.currency);
  return (
    <Modal open={open !== null} wide onClose={onClose} title={open ? `${open.number || t("Document")}` : ""}>
        {open ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            {([["Date", open.date ? formatDate(open.date, locale) : ""], ["Customer / supplier", open.party], ["Phone", open.phone], ["Warehouse", open.warehouse], ["Status", open.status], ["Payment status", open.payment_status], ...(Array.isArray(open.details.lines) ? [] : [["Total", open.total], ["Paid", open.paid], ["Due", open.due]])] as [string, string | null][])
              .filter(([, value]) => value)
              .map(([name, value]) => (<div key={name} className="contents"><dt className="text-ink-soft">{t(name)}</dt><dd className="font-medium break-words">{value}</dd></div>))}
            {Object.entries(open.details).filter(([name, value]) => value !== "" && value !== null && !Array.isArray(value) && !(Array.isArray(open.details.lines) && ["order_discount", "shipping", "items"].includes(name))).map(([name, value]) => (
              <div key={name} className="contents"><dt className="text-ink-soft">{label(name)}</dt><dd className="break-words whitespace-pre-wrap">{String(value)}</dd></div>
            ))}
          </dl>
        ) : null}
        {open && Array.isArray(open.details.lines) ? (
          <div className="mt-5 overflow-x-auto rounded-xl border border-line">
            <table className="w-full text-sm">
              <thead className="border-b border-line bg-surface-muted/60 text-xs tracking-wide text-ink-soft uppercase">
                <tr><th className="px-3 py-2 text-start font-medium">#</th><th className="px-3 py-2 text-start font-medium">{t("Product")}</th><th className="px-3 py-2 text-end font-medium">{t("Qty")}</th><th className="px-3 py-2 text-start font-medium">{t("Unit")}</th><th className="px-3 py-2 text-end font-medium">{t("Unit Price")}</th><th className="px-3 py-2 text-end font-medium">{t("Discount")}</th><th className="px-3 py-2 text-end font-medium">{t("Subtotal")}</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {open.details.lines.map((line, index) => (
                  <tr key={index}><td className="px-3 py-2 text-ink-soft tabular-nums">{index + 1}</td><td className="px-3 py-2">{String(line[0] ?? "")}</td><td className="px-3 py-2 text-end tabular-nums">{String(line[1] ?? "")}</td><td className="px-3 py-2">{String(line[2] ?? "")}</td><td className="px-3 py-2 text-end tabular-nums">{Number(line[1]) ? formatAmount(String(Number(line[4] ?? 0) / Number(line[1])), decimals) : "—"}</td><td className="px-3 py-2 text-end tabular-nums">{Number(line[3]) ? formatAmount(String(line[3]), decimals) : "0"}</td><td className="px-3 py-2 text-end font-medium tabular-nums">{formatAmount(String(line[4] ?? 0), decimals)}</td></tr>
                ))}
              </tbody>
              <tfoot className="border-t border-line-strong font-semibold">
                <tr className="border-b border-line"><td className="px-3 py-2" colSpan={2}>{t("Total")}</td><td className="px-3 py-2 text-end tabular-nums">{trim(open.details.lines.reduce((sum, line) => sum + Number(line[1] ?? 0), 0))}</td><td colSpan={2} /><td className="px-3 py-2 text-end tabular-nums">{formatAmount(String(open.details.lines.reduce((sum, line) => sum + Number(line[3] ?? 0), 0)), decimals)}</td><td className="px-3 py-2 text-end tabular-nums">{formatAmount(String(open.details.lines.reduce((sum, line) => sum + Number(line[4] ?? 0), 0)), decimals)}</td></tr>
                {open.total !== null ? (
                  <>
                    <tr className="border-b border-line"><td className="px-3 py-2" colSpan={6}>{t("Discount")}</td><td className="px-3 py-2 text-end tabular-nums">{formatAmount(String(open.details.order_discount ?? 0), decimals)}</td></tr>
                    <tr className="border-b border-line"><td className="px-3 py-2" colSpan={6}>{t("Shipping Cost")}</td><td className="px-3 py-2 text-end tabular-nums">{formatAmount(String(open.details.shipping ?? 0), decimals)}</td></tr>
                    <tr className="border-b border-line bg-surface-muted/60 text-base"><td className="px-3 py-2.5" colSpan={6}>{t("Grand Total")}</td><td className="px-3 py-2.5 text-end tabular-nums">{formatAmount(open.total, decimals)} {company.currency}</td></tr>
                    {open.paid !== null ? <tr className="border-b border-line"><td className="px-3 py-2" colSpan={6}>{t("Paid Amount")}</td><td className="px-3 py-2 text-end tabular-nums">{formatAmount(open.paid, decimals)}</td></tr> : null}
                    {open.due !== null ? <tr><td className="px-3 py-2" colSpan={6}>{t("Due")}</td><td className={`px-3 py-2 text-end tabular-nums ${Number(open.due) > 0 ? "text-warning" : ""}`}>{formatAmount(open.due, decimals)}</td></tr> : null}
                  </>
                ) : null}
              </tfoot>
            </table>
          </div>
        ) : open && ["sale", "purchase", "quotation", "sale_return"].includes(open.kind) ? (
          <p className="mt-4 text-sm text-ink-soft">{t("The product lines of this document have not been brought over yet.")}</p>
        ) : null}
        {children}
      </Modal>
  );
}

/** Documents made in the previous system: history to look up, outside the live books. */
export function PreviousSystem({ only }: { only?: "sale" | "sale_return" }) {
  const { company, locale, t } = useWorkspace();
  const [chosenKind, setKind] = useState("");
  const kind = only ?? chosenKind;
  const [store, setStore] = useState("");
  const [payment, setPayment] = useState("");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<LegacyDocument | null>(null);
  const list = useResource<LegacyDocuments>(withQuery("/reports/legacy-documents", { company: company.id, kind: kind || undefined, warehouse: store || undefined, payment_status: payment || undefined, search: search.trim() || undefined, date_from: from || undefined, date_to: to || undefined, page }));
  const decimals = decimalsOf(company.currency);
  const amount = (value: string | null) => (value === null ? <span className="text-ink-faint">—</span> : formatAmount(value, decimals));
  const r = list.data;
  // Kept from the last answer, so the list of stores stays put while a new page loads.
  const [stores, setStores] = useState<{ name: string; count: number }[]>([]);
  if (r && !store && r.warehouses.length !== stores.length) setStores(r.warehouses);
  const cell = "px-4 py-2.5 text-end tabular-nums";
  const reset = () => setPage(1);

  return (
    <>
      <PageHeader title={t(only === "sale_return" ? "Old system returns" : only ? "Old system sales" : "Previous system")} description={t(only === "sale_return" ? "Returns made in the old system. Search by return number, invoice number, customer or phone; open one to see its products." : only ? "Sales made in the old system, before the move. Open one to see its products and payment." : "Invoices, quotations, purchases and other documents made before the move. They are kept to look up; they change neither stock nor the accounts.")} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr_1fr]">
        <SearchField label={t("Search")} placeholder={t("Invoice number, customer name or phone")} value={search} onChange={(e) => { setSearch(e.target.value); reset(); }} />
        {only ? null : (
          <SelectField label={t("Type")} value={kind} onChange={(e) => { setKind(e.target.value); reset(); }}>
            <option value="">{t("All")}</option>
            {(r?.kinds ?? []).map((item) => <option key={item.kind} value={item.kind}>{t(item.label)} ({item.count})</option>)}
          </SelectField>
        )}
        <SelectField label={t("Showroom or store")} value={store} onChange={(e) => { setStore(e.target.value); reset(); }}>
          <option value="">{t("All")}</option>
          {stores.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
        </SelectField>
        <SelectField label={t("Payment status")} value={payment} onChange={(e) => { setPayment(e.target.value); reset(); }}>
          <option value="">{t("All")}</option>
          {["Paid", "Pending", "Due", "Partial"].map((item) => <option key={item} value={item}>{t(item)}</option>)}
        </SelectField>
        <TextField label={t("From")} type="date" value={from} onChange={(e) => { setFrom(e.target.value); reset(); }} />
        <TextField label={t("To")} type="date" value={to} onChange={(e) => { setTo(e.target.value); reset(); }} />
      </div>
      <ErrorBanner error={list.error} />
      {!r ? (list.error ? null : <Loading label={t("Loading…")} />) : r.count === 0 ? (
        <EmptyState title={t("Nothing found")} description={t("Try another type, date or search.")} />
      ) : (
        <>
          <p className="mb-3 text-sm text-ink-soft">
            {r.count.toLocaleString()} {t("documents")} · {t("Total")} <span className="font-medium text-ink tabular-nums">{formatAmount(r.total, decimals)}</span>
            {Number(r.due) ? <> · {t("Due")} <span className="font-medium text-warning tabular-nums">{formatAmount(r.due, decimals)}</span></> : null}
          </p>
          <div className="list-scroll rounded-xl border border-line bg-surface">
            <table className="w-full min-w-[60rem] text-sm">
              <thead className="border-b border-line bg-surface-muted/60 text-xs tracking-wide text-ink-soft uppercase">
                <tr>
                  <th className="px-4 py-2.5 text-start font-medium">{t("Date")}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{t("Type")}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{t("Reference")}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{t("Customer / supplier")}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{t("Showroom or store")}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{t("Status")}</th>
                  <th className="px-4 py-2.5 text-end font-medium">{t("Total")}</th>
                  <th className="px-4 py-2.5 text-end font-medium">{t("Paid")}</th>
                  <th className="px-4 py-2.5 text-end font-medium">{t("Due")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {r.results.map((row) => (
                  <tr key={row.id} onClick={() => setOpen(row)} className="cursor-pointer hover:bg-surface-muted/50">
                    <td className="px-4 py-2.5 whitespace-nowrap">{row.date ? formatDate(row.date, locale) : "—"}</td>
                    <td className="px-4 py-2.5">{t(r.kinds.find((item) => item.kind === row.kind)?.label ?? row.kind)}</td>
                    <td className="px-4 py-2.5 font-mono text-xs">{row.number || "—"}</td>
                    <td className="max-w-[16rem] px-4 py-2.5"><span className="block truncate">{row.party || "—"}</span>{row.phone && row.phone !== row.party ? <span className="block text-xs text-ink-soft tabular-nums">{row.phone}</span> : null}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-ink-soft">{row.warehouse || "—"}</td>
                    <td className="px-4 py-2.5">{row.status ? <Badge tone="neutral">{row.status}</Badge> : null} {row.payment_status ? <Badge tone={/due|pending|partial/i.test(row.payment_status) ? "warning" : "neutral"}>{row.payment_status}</Badge> : null}</td>
                    <td className={`${cell} font-medium`}>{amount(row.total)}</td>
                    <td className={cell}>{amount(row.paid)}</td>
                    <td className={`${cell} ${Number(row.due) > 0 ? "text-warning" : ""}`}>{amount(row.due)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {r.pages > 1 ? (
            <div className="mt-3 flex items-center justify-end gap-2 text-sm">
              <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t("Previous")}</Button>
              <span className="text-ink-soft tabular-nums">{page} / {r.pages}</span>
              <Button variant="secondary" disabled={page >= r.pages} onClick={() => setPage(page + 1)}>{t("Next")}</Button>
            </div>
          ) : null}
        </>
      )}
      <LegacyDetails doc={open} onClose={() => setOpen(null)} />
    </>
  );
}
