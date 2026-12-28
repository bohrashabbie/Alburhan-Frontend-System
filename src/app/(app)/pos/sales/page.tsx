"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Attachments } from "@/components/attachments";
import { DocumentList, Facts } from "@/components/document-list";
import { Button, Drawer, ErrorBanner, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import { onSubmit, useAction, useResource } from "@/lib/hooks";
import { formatTime, PosStatus, PrintButton, ReceiptLangToggle, ReceiptSlip, useReceiptLang } from "@/lib/pos";
import type { PosSale } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

function SaleDrawer({ sale: initial, onDone }: { sale: PosSale; onDone: () => void }) {
  const { company, locale, can, isAdmin, t } = useWorkspace();
  const [receiptLang, setReceiptLang] = useReceiptLang();
  const live = useResource<PosSale>(`/pos/sales/${initial.id}`);
  const sale = live.data ?? initial;
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState("");
  const action = useAction();
  const money = (value: string) => formatMoney(value, company.currency, locale);
  const voidSale = () =>
    action.run(async () => {
      await api.post(`/pos/sales/${sale.id}/void`, { reason });
      await live.mutate();
      setVoiding(false);
    });

  return (
    <Drawer open large wide onClose={onDone} title={sale.number} action={<PosStatus status={sale.status} />}>
      <div className="profile-section flex flex-col gap-5 pb-8">
        <Facts
          items={[
            [t("Showroom"), sale.register_name],
            [t("Cashier"), sale.cashier ?? "—"],
            [t("Date"), `${formatDate(sale.date, locale)} ${formatTime(sale.created_at, locale)}`],
          ]}
        />
        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          <div className="flex flex-col gap-4">
            <dl className="divide-y divide-line rounded-xl border border-line text-sm tabular-nums">
              <Row label={t("Total")} value={money(sale.total)} strong />
              <Row label={t("Paid")} value={money(sale.tendered)} />
              <Row label={t("Change")} value={money(sale.change_given)} />
            </dl>
            {isAdmin && sale.stock_sources?.some((source) => source.delivery !== sale.stock_sources?.[0]?.delivery) ? (
              <section className="rounded-xl border border-line text-sm">
                <h3 className="border-b border-line px-4 py-2.5 font-semibold">{t("Taken from stores")}</h3>
                <ul className="divide-y divide-line">
                  {sale.stock_sources.map((source, index) => (
                    <li key={`${source.product}-${source.warehouse}-${index}`} className="flex items-center justify-between gap-3 px-4 py-2">
                      <span className="min-w-0"><span className="font-mono text-xs">{source.sku}</span> · {source.warehouse_name}</span>
                      <span className="shrink-0 tabular-nums">{Number(source.quantity)} <span className="ms-2 font-mono text-xs text-ink-soft">{source.delivery}</span></span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {sale.status === "voided" ? (
              <section className="rounded-xl border border-danger/30 bg-danger-soft/40 px-4 py-3 text-sm">
                <div className="font-semibold text-danger">{t("Voided")} · {sale.credit_note_number}</div>
                <div className="mt-1 text-ink-soft">{sale.void_reason}</div>
                <div className="mt-1 text-xs text-ink-faint">{formatDate(sale.voided_at, locale)} {formatTime(sale.voided_at, locale)}</div>
              </section>
            ) : can("pos.sale.void") && sale.shift_status === "open" ? (
              <section className="rounded-xl border border-line p-4">
                {voiding ? (
                  <form onSubmit={onSubmit(voidSale)} className="flex flex-col gap-3">
                    <ErrorBanner error={action.error} />
                    <TextField label={t("Reason")} autoFocus required value={reason} onChange={(e) => setReason(e.target.value)} error={action.field("reason")} hint={t("Goods go back to stock and the money is refunded the way it was paid. Only while the shift is open.")} />
                    <div className="flex justify-end gap-2">
                      <Button variant="secondary" onClick={() => setVoiding(false)}>{t("Cancel")}</Button>
                      <Button variant="danger" type="submit" pending={action.pending} disabled={!reason.trim()}>{t("Void sale")}</Button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-ink-soft">{t("Made a mistake? Void the sale to return the goods and refund the customer.")}</p>
                    <div className="flex gap-2">
                      <span className="flex gap-2"><ReceiptLangToggle lang={receiptLang} onChange={setReceiptLang} /><PrintButton className="h-12" /></span>
                      <Button variant="danger" onClick={() => setVoiding(true)}>{t("Void")}</Button>
                    </div>
                  </div>
                )}
              </section>
            ) : (
              <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-4">
                <p className="text-sm text-ink-soft">{sale.shift_status === "closed" ? t("To take these goods back now, make a return under Sales.") : null}</p>
                <span className="flex gap-2"><ReceiptLangToggle lang={receiptLang} onChange={setReceiptLang} /><PrintButton className="h-12" /></span>
              </section>
            )}
          </div>
          <div className="print-area">
            <ReceiptSlip sale={sale} lang={receiptLang} />
          </div>
        </div>
        {sale.invoice ? <Attachments path="/sales/invoices" id={sale.invoice} resource="sales.invoice" /> : null}
      </div>
    </Drawer>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <dt className="text-ink-soft">{label}</dt>
      <dd className={strong ? "text-base font-bold" : "font-semibold"}>{value}</dd>
    </div>
  );
}

/** "New" on this list means: go to the till. */
function GoToTill() {
  const router = useRouter();
  useEffect(() => {
    router.push("/pos/till");
  }, [router]);
  return null;
}

export default function PosSalesPage() {
  const { company, locale, t } = useWorkspace();
  const money = (value: string) => formatMoney(value, company.currency, locale);
  return (
    <DocumentList<PosSale>
      title="Sales"
      description="Every till receipt. Each one is a posted invoice, delivery and receipt in Sales and Accounts."
      endpoint="/pos/sales"
      createPermission="pos.sale.create"
      newLabel="Sell"
      statuses={[["completed", "Completed"], ["voided", "Voided"]]}
      columns={[
        { label: "Receipt", render: (row) => <span className="font-medium">{row.number}</span> },
        { label: "Time", render: (row) => <span className="tabular-nums">{formatDate(row.date, locale)} {formatTime(row.created_at, locale)}</span> },
        { label: "Showroom", render: (row) => row.register_name },
        { label: "Customer", render: (row) => row.customer_name },
        { label: "Items", align: "end", render: (row) => row.lines.length },
        { label: "Total", align: "end", render: (row) => <span className="font-medium">{money(row.total)}</span> },
        { label: "Paid by", render: (row) => [...new Set(row.payments.filter((p) => Number(p.amount) > 0).map((p) => t(p.method_label)))].join(" + ") },
        { label: "Status", render: (row) => <PosStatus status={row.status} /> },
      ]}
      renderOpen={(open, close) => (open === "new" ? <GoToTill /> : <SaleDrawer sale={open} onDone={close} />)}
    />
  );
}
