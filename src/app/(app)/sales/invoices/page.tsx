"use client";

import { Banknote, Eye, FileText, Pencil, Trash2, Truck, Undo2, Wallet, Warehouse, XCircle, Printer } from "lucide-react";
import { useRouter } from "next/navigation";
import { Suspense, useState } from "react";

import { CustomerPicker } from "@/components/customer-picker";
import { DateAndTime, DocumentList, Facts } from "@/components/document-list";
import { type LineDraft, SalesLinesEditor, SalesLinesView, fromSalesLines, missing, newLine, toPayload, totals, useSalesDefaults } from "@/components/sales-lines";
import { LegacyDetails } from "@/components/previous-system";
import { PrintLink } from "@/components/print-link";
import { InvoiceReservation, ReserveField, useReserve } from "@/components/reserve-stock";
import { Button, Drawer, ErrorBanner, Loading, Menu, MenuDivider, MenuItem, Modal, SelectField, TextAreaField, TextField } from "@/components/ui";
import { api, withQuery } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { onSubmit, useAction, useResource } from "@/lib/hooks";
import { qty, useWarehouses } from "@/lib/inventory";
import { decimalsOf, formatAmount, fromMinor, toMinor } from "@/lib/money";
import { DeliveryStatus, SalesStatus, today } from "@/lib/sales";
import type { Currency, Customer, CustomerBalance, Invoice, InvoiceLine, LegacyDocument, Page, Receipt, TakenFrom } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

/** New and draft invoices; with `amend`, a posted invoice is changed in place: its goods come
 * back, it is booked again under its own number and the stores are updated. */
function Editor({ doc, amend = false, onDone }: { doc?: Invoice; amend?: boolean; onDone: () => void }) {
  const { company, branch, branches, can, isAdmin, name, t } = useWorkspace();
  const router = useRouter();
  const warehouses = useWarehouses();
  const currencies = useResource<Page<Currency>>("/organization/currencies?page_size=500&is_active=true");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [customerId, setCustomerId] = useState<number | null>(doc?.customer ?? null);
  const balance = useResource<CustomerBalance>(customerId ? `/sales/customers/${customerId}/balance` : null);
  const [branchId, setBranchId] = useState(doc ? String(doc.branch) : branch ? String(branch.id) : branches[0] ? String(branches[0].id) : "");
  const [warehouse, setWarehouse] = useState(doc?.warehouse ? String(doc.warehouse) : "");
  const [date, setDate] = useState(doc?.date ?? today());
  const [dueDate, setDueDate] = useState(doc?.due_date ?? "");
  const [currency, setCurrency] = useState(doc?.currency ?? company.currency);
  const [reference, setReference] = useState(doc?.reference ?? "");
  const [notes, setNotes] = useState(doc?.notes ?? "");
  const { settings, priceList } = useSalesDefaults(customer?.price_list);
  const groupDiscount = customer?.group_discount_percent ? String(Number(customer.group_discount_percent)) : "0";
  const defaultTax = settings ? String(Number(settings.default_tax_rate)) : "0";
  // The delivery charge has its own box and each line shows its own discount: the invoice
  // discount is spread over the lines only when the invoice is saved.
  const [lines, setLines] = useState<LineDraft[]>(() => {
    const goods = (doc?.lines ?? []).filter((line) => line.sku !== "SHIPPING").map((line) => ({ ...line, discount_percent: line.line_discount_percent ?? line.discount_percent }));
    return goods.length ? fromSalesLines(goods) : [newLine(defaultTax)];
  });
  const [discountType, setDiscountType] = useState<"flat" | "percent">(doc?.order_discount_type ?? "flat");
  const [discountValue, setDiscountValue] = useState(Number(doc?.order_discount_value) ? qty(doc?.order_discount_value ?? "0") : "");
  const [shipping, setShipping] = useState(Number(doc?.shipping) ? String(doc?.shipping) : "");
  const [staffNote, setStaffNote] = useState(doc?.staff_note ?? "");
  const save = useAction();
  const remove = useAction();
  const reserve = useReserve({ permission: "sales.invoice.freeze", held: doc?.frozen_warehouse, suggested: warehouse, show: !(amend && doc?.delivery_status === "delivered") });
  const decimals = decimalsOf(company.currency);
  const lineDecimals = decimalsOf(currency);
  const sums = totals(lines, lineDecimals);
  const valid = (text: string) => /^\d*\.?\d*$/.test(text.trim()) && Number(text) > 0;
  const off = !valid(discountValue) ? 0n : discountType === "percent" ? (sums.net * toMinor(discountValue, 2) + 5000n) / 10000n : toMinor(discountValue, lineDecimals);
  const ship = valid(shipping) ? toMinor(shipping, lineDecimals) : 0n;
  const taxAfter = sums.net > 0n ? (sums.tax * (sums.net - off)) / sums.net : 0n;
  const grand = sums.net - off + taxAfter + ship;
  const terms = { order_discount_type: discountType, order_discount_value: discountValue.trim() || "0", shipping: shipping.trim() || "0" };

  const payload = () => ({
    company: company.id, branch: Number(branchId), customer: customerId, date, due_date: dueDate || null, warehouse: warehouse ? Number(warehouse) : null,
    currency, reference, notes, staff_note: staffNote, ...terms, lines: toPayload(lines), ...reserve.payload,
  });
  // Kept when posting is refused after saving, so pressing Post again doesn't add a second draft.
  const [draft, setDraft] = useState<Invoice | null>(null);
  const saved = doc ?? draft;
  const check = () => { const problem = missing(customerId, lines); if (problem) throw problem; };
  const persist = async () => {
    check();
    const invoice = saved ? await api.patch<Invoice>(`/sales/invoices/${saved.id}`, payload()) : await api.post<Invoice>("/sales/invoices", payload());
    setDraft(invoice);
    return invoice;
  };
  const saveDraft = () => save.run(async () => { check(); if (amend && doc) await api.patch<Invoice>(`/sales/invoices/${doc.id}/amend`, payload()); else await persist(); onDone(); });
  const saveAndPost = () =>
    save.run(async () => {
      const invoice = await persist();
      await api.post(`/sales/invoices/${invoice.id}/post`);
      onDone();
    });
  // As on the previous system's Update Sale: a dummy bill is a copy of what is on the screen
  // (the invoice's own number as its reference) that books nothing; the invoice is not changed.
  const dummyBill = () => {
    const tab = window.open("", "_blank");
    return save.run(async () => {
      try {
        const made = await api.post<{ id: number }>("/sales/quotations", { company: company.id, branch: Number(branchId), customer: customerId, date, currency, reference: doc?.number ?? reference, notes, ...terms, lines: toPayload(lines), is_proforma: true });
        if (tab) tab.location.href = `/print/quotation/${made.id}`;
      } catch (error) {
        tab?.close();
        throw error;
      }
    });
  };
  const noteId = doc?.lines.flatMap((line) => (line as InvoiceLine).taken_from ?? []).find((row) => row.status === "posted")?.delivery;
  const deliveryNote = () => {
    if (noteId) window.open(`/print/delivery/${noteId}`, "_blank", "noopener");
    else if (doc) router.push(`/sales/deliveries?invoice=${doc.id}`);
  };
  const destroy = () =>
    remove.run(async () => {
      if (!doc || !window.confirm("Delete this draft invoice?")) return;
      await api.delete(`/sales/invoices/${doc.id}`);
      onDone();
    });

  const formId = "invoice-form";
  return (
    <Drawer
      open
      large
      wide
      onClose={onDone}
      title={amend && doc ? `${t("Edit")} ${doc.number}` : doc ? t("Draft invoice") : t("New invoice")}
      footer={
        <div className="flex items-center gap-2">
          {doc && isAdmin && !amend ? <Button variant="danger" pending={remove.pending} onClick={destroy}>{t("Delete")}</Button> : null}
          {amend ? <Button variant="secondary" pending={save.pending} onClick={dummyBill}><FileText aria-hidden className="size-4" />{t("Generate Dummy Bill")}</Button> : null}
          {amend ? <Button variant="secondary" onClick={deliveryNote}><Truck aria-hidden className="size-4" />{t("Generate Delivery Note")}</Button> : null}
          <span className="flex-1" />
          <Button variant="secondary" onClick={onDone}>{t("Cancel")}</Button>
          {amend ? <Button type="submit" form={formId} pending={save.pending}>{t("Save changes")}</Button> : <Button variant="secondary" type="submit" form={formId} pending={save.pending}>{t("Save draft")}</Button>}
          {!amend && can("sales.invoice.post") ? <Button pending={save.pending} onClick={saveAndPost}>{t("Post")}</Button> : null}
        </div>
      }
    >
      <form id={formId} onSubmit={onSubmit(saveDraft)} className="profile-section flex flex-col gap-5 pb-6">
        <ErrorBanner error={save.error ?? remove.error} />
        {amend ? <p className="rounded-xl bg-warning-soft px-4 py-3 text-sm font-medium text-warning">{t("You are changing a posted invoice. Stock and accounts are corrected when you save. What is already paid stays on the invoice.")}</p> : null}
        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            {doc && !customer ? (
              <TextField label={t("Customer")} value={doc.customer_name} disabled />
            ) : (
              <CustomerPicker label={t("Customer")} value={customer} error={save.field("customer")} onChange={(picked) => {
                setCustomer(picked);
                setCustomerId(picked?.id ?? null);
                // Lines not yet filled in take the group's discount straight away.
                const discount = picked?.group_discount_percent ? String(Number(picked.group_discount_percent)) : "0";
                setLines((current) => current.map((line) => (line.productId || Number(line.discount_percent) ? line : { ...line, discount_percent: discount })));
              }} />
            )}
            {balance.data ? (
              <p className="mt-1.5 text-sm text-ink-soft tabular-nums">
                {t("Amount due")}: <span className={Number(balance.data.amount_due) > 0 ? "font-medium text-warning" : "text-ink"}>{formatAmount(balance.data.amount_due, decimals)} {company.currency}</span>
                {Number(balance.data.advances) > 0 ? <> · {t("Advance")}: <span className="text-ink">{formatAmount(balance.data.advances, decimals)}</span></> : null}
                {Number(balance.data.credit_limit) > 0 ? <> · {t("Credit limit")}: {formatAmount(balance.data.credit_limit, decimals)}</> : null}
              </p>
            ) : null}
          </div>
          <SelectField label={t("Branch")} value={branchId} onChange={(e) => setBranchId(e.target.value)} error={save.field("branch")}>
            {branches.map((item) => <option key={item.id} value={item.id}>{name(item)}</option>)}
          </SelectField>
          <SelectField label={t("Deliver from")} value={warehouse} onChange={(e) => setWarehouse(e.target.value)} hint="Default warehouse for delivery notes.">
            <option value="">—</option>
            {warehouses.map((item) => <option key={item.id} value={item.id}>{name(item)}</option>)}
          </SelectField>
          <TextField label={t("Date")} type="date" required value={date} onChange={(e) => setDate(e.target.value)} error={save.field("date")} />
          <TextField label={t("Due date")} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} hint="Empty = from the customer's payment terms." />
          <SelectField label={t("Currency")} value={currency} onChange={(e) => setCurrency(e.target.value)} error={save.field("exchange_rate")}>
            {(currencies.data?.results ?? []).map((item) => <option key={item.code} value={item.code}>{item.code} · {name(item)}</option>)}
          </SelectField>
          <TextField label={t("Reference")} value={reference} onChange={(e) => setReference(e.target.value)} hint="Customer PO / LPO" />
        </div>
        <SalesLinesEditor warehouse={warehouse} lines={lines} onChange={setLines} currency={currency} priceListId={priceList?.id ?? null} defaultTax={defaultTax} defaultDiscount={groupDiscount} error={save.field("lines")} />
        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-3">
          <SelectField label={t("Discount Type")} value={discountType} onChange={(e) => setDiscountType(e.target.value as "flat" | "percent")}>
            <option value="flat">{t("Flat")}</option>
            <option value="percent">{t("Percentage")}</option>
          </SelectField>
          <TextField label={discountType === "percent" ? `${t("Discount Value")} (%)` : `${t("Discount Value")} (${currency})`} inputMode="decimal" placeholder="0" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} error={save.field("order_discount_value")} />
          <TextField label={`${t("Shipping Cost")} (${currency})`} inputMode="decimal" placeholder="0" value={shipping} onChange={(e) => setShipping(e.target.value)} error={save.field("shipping")} />
        </div>
        {off > 0n || ship > 0n ? (
          <dl className="ms-auto flex w-full max-w-sm flex-col gap-1.5 rounded-xl border border-line bg-surface-muted/40 px-4 py-3 text-sm tabular-nums">
            <div className="flex justify-between text-ink-soft"><dt>{t("Total")}</dt><dd>{formatAmount(fromMinor(sums.net + sums.tax, lineDecimals), lineDecimals)}</dd></div>
            {off > 0n ? <div className="flex justify-between text-ink-soft"><dt>{t("Discount")}</dt><dd>− {formatAmount(fromMinor(off + sums.tax - taxAfter, lineDecimals), lineDecimals)}</dd></div> : null}
            {ship > 0n ? <div className="flex justify-between text-ink-soft"><dt>{t("Shipping Cost")}</dt><dd>{formatAmount(fromMinor(ship, lineDecimals), lineDecimals)}</dd></div> : null}
            <div className="flex justify-between border-t border-line pt-1.5 text-base font-semibold"><dt>{t("Grand total")} · {currency}</dt><dd className={grand < 0n ? "text-danger" : ""}>{formatAmount(fromMinor(grand, lineDecimals), lineDecimals)}</dd></div>
          </dl>
        ) : null}
        <ReserveField reserve={reserve} error={save.field("reserve_at")} />
        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
          <TextAreaField label={t("Sale Note")} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <TextAreaField label={t("Staff Note")} value={staffNote} onChange={(e) => setStaffNote(e.target.value)} />
        </div>
      </form>
    </Drawer>
  );
}

function Viewer({ doc, onDone }: { doc: Invoice; onDone: () => void }) {
  const { can, locale, t } = useWorkspace();
  const router = useRouter();
  const [cancelDate, setCancelDate] = useState(today());
  const action = useAction();
  const decimals = decimalsOf(doc.currency);
  // Paid invoices still get delivered and can still be returned; only drafts and cancelled ones have no actions.
  const open = doc.status === "posted" || doc.status === "partially_paid" || doc.status === "paid";
  const money = (value: string) => `${formatAmount(value, decimals)} ${doc.currency}`;

  const cancel = () =>
    action.run(async () => {
      if (!window.confirm("Cancel this invoice? Its accounting entry will be reversed.")) return;
      await api.post(`/sales/invoices/${doc.id}/cancel`, { date: cancelDate });
      onDone();
    });

  return (
    <Drawer open large wide onClose={onDone} title={doc.number} action={<span className="flex items-center gap-2"><PrintLink kind="invoice" id={doc.id} /><SalesStatus status={doc.status} posted="Unpaid" /></span>}>
      <div className="profile-section flex flex-col gap-6 pb-6">
        <Facts items={[[t("Customer"), doc.customer_name], [t("Date"), <DateAndTime key="date" date={doc.date} at={doc.created_at} />], [t("Due date"), formatDate(doc.due_date, locale)], [t("Branch"), doc.branch_name]]} />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[[t("Total"), money(doc.total)], [t("Paid"), money(doc.amount_paid)], [t("Credited"), money(doc.amount_credited)], [t("Amount due"), money(doc.amount_due)]].map(([label, value], index) => (
            <div key={label} className={`rounded-xl border border-line p-3 ${index === 3 ? "bg-surface-muted/40" : ""}`}>
              <p className="text-xs text-ink-soft">{label}</p>
              <p className={`mt-0.5 font-semibold tabular-nums ${index === 3 && Number(doc.amount_due) > 0 ? "text-warning" : ""}`}>{value}</p>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-ink-soft">
          <span>{t("Delivery")}: <DeliveryStatus status={doc.delivery_status} /></span>
          {doc.quotation_number ? <span>{t("Quotation")}: <span className="font-mono text-ink">{doc.quotation_number}</span></span> : null}
          {doc.journal_number ? <span>{t("Journal entry")}: <span className="font-mono text-ink">{doc.journal_number}</span></span> : null}
          {doc.reference ? <span>{t("Reference")}: <span className="text-ink">{doc.reference}</span></span> : null}
        </div>
        {doc.notes ? <p className="text-[15px]">{doc.notes}</p> : null}
        {Number(doc.order_discount) > 0 || Number(doc.shipping) > 0 || doc.staff_note ? (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-ink-soft">
            {Number(doc.order_discount) > 0 ? <span>{t("Discount")}: <span className="text-ink tabular-nums">{money(doc.order_discount ?? "0")}{doc.order_discount_type === "percent" ? ` (${qty(doc.order_discount_value ?? "0")}%)` : ""}</span></span> : null}
            {Number(doc.shipping) > 0 ? <span>{t("Shipping Cost")}: <span className="text-ink tabular-nums">{money(doc.shipping ?? "0")}</span></span> : null}
            {doc.staff_note ? <span>{t("Staff Note")}: <span className="text-ink">{doc.staff_note}</span></span> : null}
          </div>
        ) : null}
        <InvoiceReservation doc={doc} onDone={onDone} />
        <StoresTaken lines={doc.lines} />
        <SalesLinesView
          lines={doc.lines}
          currency={doc.currency}
          under={(line) => <TakenCell line={line as InvoiceLine} />}
        />
        <ErrorBanner error={action.error} />
        {open ? (
          <div className="flex flex-wrap items-end justify-end gap-2 border-t border-line pt-5">
            {can("sales.invoice.cancel") && doc.status === "posted" && doc.delivery_status !== "delivered" && doc.delivery_status !== "partial" ? (
              <>
                <div className="w-40"><TextField label={t("Cancel on")} type="date" value={cancelDate} onChange={(e) => setCancelDate(e.target.value)} /></div>
                <Button variant="ghost" pending={action.pending} onClick={cancel}>
                  <XCircle aria-hidden className="size-4" />
                  {t("Cancel invoice")}
                </Button>
                <span className="flex-1" />
              </>
            ) : null}
            {can("sales.credit_note.create") ? (
              <Button variant="secondary" onClick={() => { onDone(); router.push(`/sales/credit-notes?invoice=${doc.id}`); }}>
                <Undo2 aria-hidden className="size-4" />
                {t("Return")}
              </Button>
            ) : null}
            {can("sales.delivery.create") && (doc.delivery_status === "pending" || doc.delivery_status === "partial") ? (
              <Button variant="secondary" onClick={() => { onDone(); router.push(`/sales/deliveries?invoice=${doc.id}`); }}>
                <Truck aria-hidden className="size-4" />
                {t("Deliver")}
              </Button>
            ) : null}
            {can("sales.receipt.create") && Number(doc.amount_due) > 0 ? (
              <Button onClick={() => { onDone(); router.push(`/sales/receipts?invoice=${doc.id}`); }}>
                <Banknote aria-hidden className="size-4" />
                {t("Record payment")}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}

/** What of a stock line has no store yet: sold, not delivered and not on a draft delivery note. */
function notYetTaken(line: InvoiceLine) {
  const placed = (line.taken_from ?? []).reduce((sum, row) => sum + Number(row.quantity), 0);
  return Math.max(0, Number(line.quantity) - Number(line.returned_quantity ?? "0") - placed);
}

/** The line's stores, one under the other: "Main Warehouse · 7", with the delivery note number. */
function TakenCell({ line }: { line: InvoiceLine }) {
  const { name, t } = useWorkspace();
  if (line.product_type !== "stock") return null;
  const rows = line.taken_from ?? [];
  const left = notYetTaken(line);
  if (!rows.length && left <= 0) return null;
  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-1">
      {rows.map((row) => (
        <span key={`${row.delivery}-${row.warehouse}`} title={`${row.delivery_number || t("Draft")} · ${row.delivery_date}`} className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${row.status === "posted" ? "bg-success-soft text-success" : "bg-warning-soft text-warning"}`}>
          <Warehouse aria-hidden className="size-3.5" />
          {name({ name: row.warehouse_name, name_ar: row.warehouse_name_ar })} · {qty(row.quantity)}
        </span>
      ))}
      {left > 0 ? <span className="text-xs font-medium whitespace-nowrap text-ink-soft">{t("Not taken yet")} · {qty(String(left))}</span> : null}
    </span>
  );
}

/** Per store: which products of this invoice come from it, how many, and on which delivery note. */
function StoresTaken({ lines }: { lines: InvoiceLine[] }) {
  const { locale, name, t } = useWorkspace();
  const stores = new Map<number, { name: string; items: { line: InvoiceLine; row: TakenFrom }[] }>();
  for (const line of lines) {
    for (const row of line.taken_from ?? []) {
      const store = stores.get(row.warehouse) ?? { name: name({ name: row.warehouse_name, name_ar: row.warehouse_name_ar }), items: [] };
      store.items.push({ line, row });
      stores.set(row.warehouse, store);
    }
  }
  const waiting = lines.filter((line) => line.product_type === "stock" && notYetTaken(line) > 0);
  if (stores.size === 0 && waiting.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-base font-semibold">{t("Taken from stores")}</h3>
        <span className="text-sm text-ink-soft">{stores.size} {t(stores.size === 1 ? "store used" : "stores used")}</span>
      </div>
      <div className="flex flex-col gap-3">
        {[...stores.entries()].map(([id, store]) => {
          const notes = new Map<number, TakenFrom>();
          for (const { row } of store.items) notes.set(row.delivery, row);
          const pieces = store.items.reduce((sum, { row }) => sum + Number(row.quantity), 0);
          return (
            <div key={id} className="overflow-hidden rounded-xl border border-line">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-surface-muted/50 px-4 py-2.5">
                <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-link"><Warehouse className="size-4.5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{store.name}</span>
                  <span className="block text-xs text-ink-soft">{store.items.length} {t(store.items.length === 1 ? "product" : "products")} · {qty(String(pieces))} {t("pcs")}</span>
                </span>
                <span className="flex flex-wrap gap-1.5">
                  {[...notes.values()].map((note) => (
                    <span key={note.delivery} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${note.status === "posted" ? "bg-success-soft text-success" : "bg-warning-soft text-warning"}`}>
                      <Truck aria-hidden className="size-3.5" />
                      <span className="font-mono">{note.delivery_number || t("Draft")}</span>
                      <span className="font-normal opacity-80">· {note.status === "posted" ? `${t("Taken")} ${formatDate(note.delivery_date, locale)}` : t("Draft delivery")}</span>
                    </span>
                  ))}
                </span>
              </div>
              <ul className="divide-y divide-line text-sm">
                {store.items.map(({ line, row }) => (
                  <li key={`${line.id}-${row.delivery}`} className="flex items-center gap-3 px-4 py-2">
                    <span className="w-44 shrink-0 truncate font-mono text-xs text-ink-soft" title={line.sku}>{line.sku}</span>
                    <span className="min-w-0 flex-1 font-medium">{line.product_name}</span>
                    <span className="shrink-0 text-end font-semibold whitespace-nowrap tabular-nums">{qty(row.quantity)} {line.uom}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {waiting.length ? (
          <div className="overflow-hidden rounded-xl border border-dashed border-line-strong">
            <div className="flex items-center gap-3 border-b border-line px-4 py-2.5">
              <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-ink-soft"><Truck className="size-4.5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{t("Not taken from a store yet")}</span>
                <span className="block text-xs text-ink-soft">{t("Make a delivery note to take these from a store.")}</span>
              </span>
            </div>
            <ul className="divide-y divide-line text-sm">
              {waiting.map((line) => (
                <li key={line.id} className="flex items-center gap-3 px-4 py-2">
                  <span className="w-44 shrink-0 truncate font-mono text-xs text-ink-soft" title={line.sku}>{line.sku}</span>
                  <span className="min-w-0 flex-1 font-medium">{line.product_name}</span>
                  <span className="shrink-0 text-end font-semibold whitespace-nowrap tabular-nums">{qty(String(notYetTaken(line)))} {line.uom}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}

const ITEM = "flex items-center gap-2.5";
const METHOD_NAME: Record<string, string> = { cash: "Cash", knet: "KNET", card: "Card", bank_transfer: "Bank transfer", cheque: "Cheque", link: "Link" };

/** The row's Action menu, as in the previous system: print, view, edit, payments, delete. */
/** A row of the invoice list: one of this system's invoices, or one made in the previous system
 * (`source: "old"`, a minus id). An old one that was unpaid at the move names the invoice here
 * that takes its payment (`live_invoice`). */
type Row = Invoice & { source?: "new" | "old"; live_invoice?: number | null; sale_status?: string; details?: LegacyDocument["details"] };
const asLegacy = (row: Row): LegacyDocument => ({ id: -row.id, kind: "sale", number: row.number, date: row.date, party: row.customer_name, phone: row.customer_phone ?? "", warehouse: row.branch_name, status: row.sale_status ?? "", payment_status: "", total: row.total, paid: row.amount_paid, due: row.amount_due, details: row.details ?? {} });

function RowActions({ row, open, reload, onPayments, onEdit }: { row: Row; open: () => void; reload: () => void; onPayments: () => void; onEdit: () => void }) {
  const { can, isAdmin, t } = useWorkspace();
  const router = useRouter();
  const { company } = useWorkspace();
  if (row.source === "old") {
    const destroyOld = async () => {
      if (!window.confirm(`${row.number} ${t("Delete this old invoice? It is removed from the list for good.")}`)) return;
      try {
        await api.delete(`/sales/invoices/old/${-row.id}?company=${company.id}`);
        reload();
      } catch (error) {
        window.alert((error as { message?: string }).message ?? t("Could not delete this invoice."));
      }
    };
    const printOld = (query = "") => window.open(`/print/old/${-row.id}?n=${encodeURIComponent(row.number)}${query}`, "_blank", "noopener");
    return (
      <Menu label={t("Action")} align="end" ariaLabel={`${t("Action")} ${row.number}`} className="h-8 px-3 text-[13px]">
        <MenuItem onClick={() => printOld()}><span className={ITEM}><FileText aria-hidden className="size-4" />{t("Generate Invoice")}</span></MenuItem>
        <MenuItem onClick={() => printOld("&lang=ar")}><span className={ITEM}><FileText aria-hidden className="size-4" />{t("Generate Invoice (Ar)")}</span></MenuItem>
        <MenuItem onClick={open}><span className={ITEM}><Eye aria-hidden className="size-4" />{t("View")}</span></MenuItem>
        {isAdmin ? <MenuItem onClick={onEdit}><span className={ITEM}><Pencil aria-hidden className="size-4" />{t("Edit")}</span></MenuItem> : null}
        <MenuItem onClick={onPayments}><span className={ITEM}><Wallet aria-hidden className="size-4" />{t("View Payment")}</span></MenuItem>
        {row.live_invoice && Number(row.amount_due) > 0 && can("sales.receipt.create") ? (
          <MenuItem onClick={() => router.push(`/sales/receipts?invoice=${row.live_invoice}`)}><span className={ITEM}><Banknote aria-hidden className="size-4" />{t("Add Payment")}</span></MenuItem>
        ) : null}
        {isAdmin ? (
          <>
            <MenuDivider />
            <MenuItem onClick={destroyOld}><span className={`${ITEM} text-danger`}><Trash2 aria-hidden className="size-4" />{t("Delete")}</span></MenuItem>
          </>
        ) : null}
      </Menu>
    );
  }
  const draft = row.status === "draft";
  const print = (query = "") => window.open(`/print/invoice/${row.id}${query}`, "_blank", "noopener");
  const destroy = async () => {
    const message = draft ? t("Delete this draft invoice?") : t("Delete this invoice? Goods delivered on it come back into stock, and it is cancelled.");
    if (!window.confirm(`${row.number || ""} ${message}`.trim())) return;
    try {
      if (draft) await api.delete(`/sales/invoices/${row.id}`);
      else await api.post(`/sales/invoices/${row.id}/remove`);
      reload();
    } catch (error) {
      window.alert((error as { message?: string }).message ?? t("Could not delete this invoice."));
    }
  };
  return (
    <Menu label={t("Action")} align="end" ariaLabel={`${t("Action")} ${row.number}`} className="h-8 px-3 text-[13px]">
      {!draft ? <MenuItem onClick={() => print()}><span className={ITEM}><FileText aria-hidden className="size-4" />{t("Generate Invoice")}</span></MenuItem> : null}
      {!draft ? <MenuItem onClick={() => print("?lang=ar")}><span className={ITEM}><FileText aria-hidden className="size-4" />{t("Generate Invoice (Ar)")}</span></MenuItem> : null}
      <MenuItem onClick={open}><span className={ITEM}><Eye aria-hidden className="size-4" />{t("View")}</span></MenuItem>
      {!draft && row.status !== "cancelled" && !Number(row.amount_credited) && can("sales.invoice.update") ? <MenuItem onClick={onEdit}><span className={ITEM}><Pencil aria-hidden className="size-4" />{t("Edit")}</span></MenuItem> : null}
      {draft && can("sales.invoice.update") ? <MenuItem onClick={open}><span className={ITEM}><Pencil aria-hidden className="size-4" />{t("Edit")}</span></MenuItem> : null}
      {!draft ? <MenuItem onClick={onPayments}><span className={ITEM}><Wallet aria-hidden className="size-4" />{t("View Payment")}</span></MenuItem> : null}
      {!draft && row.status !== "cancelled" && Number(row.amount_due) > 0 && can("sales.receipt.create") ? (
        <MenuItem onClick={() => router.push(`/sales/receipts?invoice=${row.id}`)}><span className={ITEM}><Banknote aria-hidden className="size-4" />{t("Add Payment")}</span></MenuItem>
      ) : null}
      {isAdmin && row.status !== "cancelled" ? (
        <>
          <MenuDivider />
          <MenuItem onClick={destroy}><span className={`${ITEM} text-danger`}><Trash2 aria-hidden className="size-4" />{t("Delete")}</span></MenuItem>
        </>
      ) : null}
    </Menu>
  );
}

/** What has been paid against one invoice. */
/** Correct an invoice of the previous system (administrators): who it was for, the date, the
 * note. It is history; stock and accounts are not touched. */
function OldEditor({ row, onDone }: { row: Row; onDone: (changed: boolean) => void }) {
  const { company, t } = useWorkspace();
  const [party, setParty] = useState(row.customer_name);
  const [phone, setPhone] = useState(row.customer_phone ?? "");
  const [date, setDate] = useState(row.date ?? "");
  const [note, setNote] = useState(typeof row.details?.sale_note === "string" ? row.details.sale_note : "");
  const save = useAction();
  const submit = () => save.run(async () => { await api.patch(`/sales/invoices/old/${-row.id}?company=${company.id}`, { party, phone, date, note }); onDone(true); });
  return (
    <Modal open onClose={() => onDone(false)} title={`${t("Edit")} ${row.number}`}>
      <form onSubmit={onSubmit(submit)} className="flex flex-col gap-4">
        <ErrorBanner error={save.error} />
        <TextField label={t("Customer")} value={party} onChange={(e) => setParty(e.target.value)} />
        <TextField label={t("Phone")} value={phone} onChange={(e) => setPhone(e.target.value)} />
        <TextField label={t("Date")} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <TextAreaField label={t("Notes")} value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => onDone(false)}>{t("Cancel")}</Button>
          <Button type="submit" pending={save.pending}>{t("Save changes")}</Button>
        </div>
      </form>
    </Modal>
  );
}

/** Payments of an invoice made in the previous system, as that system recorded them; what is
 * still owed is paid here against the invoice that carries the debt. */
function OldPayments({ row, onClose }: { row: Row; onClose: () => void }) {
  const { can, t } = useWorkspace();
  const router = useRouter();
  const decimals = decimalsOf(row.currency);
  const taken = String(row.details?.payments ?? "").split("\n").map((text) => text.trim()).filter(Boolean);
  const owed = Number(row.amount_due) > 0;
  return (
    <Modal open onClose={onClose} title={`${t("Payments")} · ${row.number}`}>
      <div className="flex flex-col gap-4">
        {taken.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-soft">{t("No payment has been taken for this invoice yet.")}</p>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line text-sm">
            {taken.map((text, index) => <li key={index} className="px-3 py-2.5 tabular-nums">{text}</li>)}
          </ul>
        )}
        <dl className="grid grid-cols-3 gap-3 text-sm">
          {[[t("Total"), row.total], [t("Paid"), row.amount_paid], [t("Amount due"), row.amount_due]].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-line p-3">
              <dt className="text-xs text-ink-soft">{label}</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">{formatAmount(value, decimals)} {row.currency}</dd>
            </div>
          ))}
        </dl>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t("Close")}</Button>
          {row.live_invoice && owed && can("sales.receipt.create") ? (
            <Button onClick={() => router.push(`/sales/receipts?invoice=${row.live_invoice}`)}><Banknote aria-hidden className="size-4" />{t("Add Payment")}</Button>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}

function Payments({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const { company, can, locale, t } = useWorkspace();
  const router = useRouter();
  const receipts = useResource<Page<Receipt>>(withQuery("/sales/receipts", { company: company.id, invoice: invoice.id, page_size: 100 }));
  const decimals = decimalsOf(invoice.currency);
  const rows = (receipts.data?.results ?? []).filter((receipt) => receipt.status === "posted");
  return (
    <Modal open onClose={onClose} title={`${t("Payments")} · ${invoice.number}`}>
      <div className="flex flex-col gap-4">
        <ErrorBanner error={receipts.error} />
        {!receipts.data ? (receipts.error ? null : <Loading />) : rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-sm text-ink-soft">{t("No payment has been taken for this invoice yet.")}</p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-line">
            <table className="w-full text-sm">
              <thead className="border-b border-line bg-surface-muted/60 text-xs tracking-wide text-ink-soft uppercase">
                <tr>
                  <th scope="col" className="px-3 py-2.5 text-start font-medium">{t("Date")}</th>
                  <th scope="col" className="px-3 py-2.5 text-start font-medium">{t("Number")}</th>
                  <th scope="col" className="px-3 py-2.5 text-start font-medium">{t("Paid By")}</th>
                  <th scope="col" className="px-3 py-2.5 text-end font-medium">{t("Amount")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((receipt) => {
                  const paid = receipt.allocations.filter((item) => item.invoice === invoice.id).reduce((sum, item) => sum + Number(item.amount), 0);
                  return (
                    <tr key={receipt.id}>
                      <td className="px-3 py-2.5 tabular-nums">{formatDate(receipt.date, locale)}</td>
                      <td className="px-3 py-2.5 font-mono text-xs">{receipt.number || t("Draft")}</td>
                      <td className="px-3 py-2.5">{t(METHOD_NAME[receipt.method] ?? receipt.method)}</td>
                      <td className="px-3 py-2.5 text-end font-medium tabular-nums">{formatAmount(String(paid), decimals)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <dl className="grid grid-cols-3 gap-3 text-sm">
          {[[t("Total"), invoice.total], [t("Paid"), invoice.amount_paid], [t("Amount due"), invoice.amount_due]].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-line p-3">
              <dt className="text-xs text-ink-soft">{label}</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">{formatAmount(value, decimals)} {invoice.currency}</dd>
            </div>
          ))}
        </dl>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t("Close")}</Button>
          {invoice.status !== "cancelled" && Number(invoice.amount_due) > 0 && can("sales.receipt.create") ? (
            <Button onClick={() => router.push(`/sales/receipts?invoice=${invoice.id}`)}><Banknote aria-hidden className="size-4" />{t("Add Payment")}</Button>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}

function InvoicesList() {
  const { t } = useWorkspace();
  const [paidBy, setPaidBy] = useState("");
  const [payments, setPayments] = useState<Row | null>(null);
  const [editing, setEditing] = useState<{ row: Row; reload: () => void } | null>(null);
  return (
    <>
      <DocumentList<Row>
        title="Invoices"
        description="Every invoice, the previous system's included. Search by invoice number, customer name or phone."
        endpoint="/sales/invoices/all"
        openEndpoint="/sales/invoices"
        createPermission="sales.invoice.create"
        newLabel="New invoice"
        statuses={[["draft", "Draft"], ["posted", "Unpaid"], ["partially_paid", "Partly paid"], ["paid", "Paid"], ["cancelled", "Cancelled"]]}
        showroomFilter
        query={{ paid_by: paidBy || undefined }}
        extraFilters={
          <SelectField label={t("Paid by")} value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
            <option value="">{t("All")}</option>
            {[["cash", "Cash"], ["knet", "KNET"], ["link", "Link"], ["card", "Card"], ["bank_transfer", "Bank transfer"], ["cheque", "Cheque"]].map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
          </SelectField>
        }
        columns={[
          { label: "Date", render: (row) => <DateAndTime date={row.date} at={row.source === "old" ? null : row.created_at} /> },
          { label: "Number", render: (row) => <span className="font-mono text-xs">{row.number || "—"}</span> },
          { label: "Showroom", render: (row) => row.branch_name },
          { label: "Customer", render: (row) => <span><span className="block font-medium">{row.customer_name}</span>{row.customer_phone ? <span className="block text-xs text-ink-soft tabular-nums">{row.customer_phone}</span> : null}</span> },
          { label: "Total", render: (row) => `${formatAmount(row.total, decimalsOf(row.currency))} ${row.currency}`, align: "end", sum: (row) => Number(row.total) * Number(row.exchange_rate ?? 1), sumKey: "total" },
          { label: "Returned", render: (row) => (Number(row.amount_credited) ? formatAmount(row.amount_credited, decimalsOf(row.currency)) : <span className="text-ink-faint">—</span>), align: "end", sum: (row) => Number(row.amount_credited) * Number(row.exchange_rate ?? 1), sumKey: "returned" },
          { label: "Paid", render: (row) => (row.status === "draft" ? <span className="text-ink-faint">—</span> : formatAmount(row.amount_paid, decimalsOf(row.currency))), align: "end", sum: (row) => Number(row.amount_paid) * Number(row.exchange_rate ?? 1), sumKey: "paid" },
          { label: "Amount due", render: (row) => <span className={Number(row.amount_due) > 0 && row.status !== "draft" ? "font-medium text-warning" : ""}>{formatAmount(row.amount_due, decimalsOf(row.currency))}</span>, align: "end", sum: (row) => (row.status === "draft" || row.status === "cancelled" ? 0 : Number(row.amount_due) * Number(row.exchange_rate ?? 1)), sumKey: "due" },
          { label: "Delivery", render: (row) => (row.source === "old" ? <span className="text-ink-faint">—</span> : <DeliveryStatus status={row.delivery_status} />) },
          { label: "Status", render: (row) => <SalesStatus status={row.status} posted="Unpaid" /> },
        ]}
        rowActions={(row, { open, reload }) => <RowActions row={row} open={open} reload={reload} onPayments={() => setPayments(row)} onEdit={() => setEditing({ row, reload })} />}
        renderOpen={(open, close) =>
          open === "new" ? <Editor onDone={close} /> : open.source === "old" ? (
            <LegacyDetails doc={asLegacy(open)} onClose={close}>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <Button variant="secondary" onClick={() => window.open(`/print/old/${-open.id}?n=${encodeURIComponent(open.number)}`, "_blank", "noopener")}><Printer aria-hidden className="size-4" />{t("Print")}</Button>
                <Button variant="secondary" onClick={() => window.open(`/print/old/${-open.id}?n=${encodeURIComponent(open.number)}&lang=ar`, "_blank", "noopener")}><Printer aria-hidden className="size-4" />{t("Print (Ar)")}</Button>
              </div>
              {open.live_invoice && Number(open.amount_due) > 0 ? <p className="mt-4 rounded-lg bg-warning-soft px-3 py-2 text-sm font-semibold text-warning">{t("Still owed")}: {formatAmount(open.amount_due, decimalsOf(open.currency))} {open.currency}</p> : null}
            </LegacyDetails>
          ) : open.status === "draft" ? <Editor key={open.id} doc={open} onDone={close} /> : <Viewer key={open.id} doc={open} onDone={close} />
        }
      />
      {editing ? (editing.row.source === "old" ? <OldEditor row={editing.row} onDone={(changed) => { if (changed) editing.reload(); setEditing(null); }} /> : <Editor key={editing.row.id} doc={editing.row} amend onDone={() => { editing.reload(); setEditing(null); }} />) : null}
      {payments ? (payments.source === "old" ? <OldPayments row={payments} onClose={() => setPayments(null)} /> : <Payments invoice={payments} onClose={() => setPayments(null)} />) : null}
    </>
  );
}

export default function InvoicesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <InvoicesList />
    </Suspense>
  );
}
