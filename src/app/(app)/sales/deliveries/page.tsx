"use client";

import { Printer } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { Attachments, AttachmentsField, useAttachments } from "@/components/attachments";
import { DocumentList, Facts } from "@/components/document-list";
import { InvoicePicker } from "@/components/invoice-picker";
import { LooseEditor, LooseReturn, LooseViewer, type LooseDelivery } from "@/components/loose-delivery";
import { PrintLink } from "@/components/print-link";
import { Button, Drawer, ErrorBanner, Loading, Menu, MenuDivider, MenuItem, SelectField, TextAreaField, TextField } from "@/components/ui";
import { api, idOrNull } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { onSubmit, useAction, useResource } from "@/lib/hooks";
import { LINE_INPUT, qty, useWarehouses } from "@/lib/inventory";
import { SalesStatus, today } from "@/lib/sales";
import { StockHint } from "@/lib/stock";
import type { DeliveryNote, Invoice } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

type Row = { /** What each store gives, when the invoice names the stores. */ stores?: { warehouse: number; name: string; quantity: string }[]; left?: number; product?: number; invoice_line: number; sku: string; name: string; uom: string; ordered: string; before: string; quantity: string };

/** The store an invoice's goods wait in: the one named on its lines (still to deliver), or else
 * the invoice's own. */
function storeOf(invoice: Invoice | null | undefined) {
  const line = invoice?.lines.find((item) => item.product_type === "stock" && item.warehouse && Number(item.quantity) > Number(item.delivered_quantity ?? 0));
  const store = line?.warehouse ?? invoice?.warehouse;
  return store ? String(store) : "";
}

/** One note takes goods from one store: each line that names its stores starts with that store's
 * part, the others with all that is left. */
function forStore(rows: Row[], store: string): Row[] {
  const named = rows.some((row) => row.stores?.some((item) => String(item.warehouse) === store));
  return rows.map((row) => {
    if (!row.stores?.length || row.left === undefined) return row;
    if (!named) return { ...row, quantity: qty(String(Math.max(row.left, 0))) };
    const part = Number(row.stores.find((item) => String(item.warehouse) === store)?.quantity ?? 0);
    return { ...row, quantity: qty(String(Math.min(part, Math.max(row.left, 0)))) };
  });
}

function rowsFromInvoice(invoice: Invoice): Row[] {
  return invoice.lines
    .filter((line) => line.product_type === "stock")
    .map((line) => {
      const remaining = Number(line.quantity) - Number(line.delivered_quantity ?? 0);
      return { stores: line.warehouse ? line.from_stores : undefined, left: remaining, product: line.product ?? undefined, invoice_line: line.id!, sku: line.sku ?? "", name: line.product_name ?? "", uom: line.uom ?? "", ordered: line.quantity, before: line.delivered_quantity ?? "0", quantity: remaining > 0 ? qty(String(remaining)) : "0" };
    });
}

function Editor({ doc, presetInvoice, onDone }: { doc?: DeliveryNote; presetInvoice?: Invoice | null; onDone: () => void }) {
  const { company, can, name, t } = useWorkspace();
  const warehouses = useWarehouses();
  const [invoice, setInvoice] = useState<Invoice | null>(presetInvoice ?? null);
  const [warehouse, setWarehouse] = useState(doc?.warehouse ? String(doc.warehouse) : storeOf(presetInvoice));
  const [date, setDate] = useState(doc?.date ?? today());
  const [deliveredTo, setDeliveredTo] = useState(doc?.delivered_to ?? "");
  const [address, setAddress] = useState(doc?.address ?? "");
  const [driver, setDriver] = useState(doc?.driver ?? "");
  const [notes, setNotes] = useState(doc?.notes ?? "");
  const [rows, setRows] = useState<Row[]>(
    doc ? doc.lines.map((line) => ({ product: line.product, invoice_line: line.invoice_line, sku: line.sku ?? "", name: line.product_name ?? "", uom: line.uom ?? "", ordered: line.ordered_quantity ?? "0", before: line.delivered_before ?? "0", quantity: qty(line.quantity) }))
      : presetInvoice ? forStore(rowsFromInvoice(presetInvoice), storeOf(presetInvoice)) : [],
  );
  const save = useAction();
  const remove = useAction();
  const warehouseValue = warehouse || (warehouses[0] ? String(warehouses[0].id) : "");

  const chooseInvoice = (picked: Invoice | null) => {
    setInvoice(picked);
    const store = storeOf(picked);
    setRows(picked ? forStore(rowsFromInvoice(picked), store || warehouseValue) : []);
    if (store) setWarehouse(store);
  };
  const payload = () => ({
    company: company.id, date, invoice: invoice?.id ?? doc?.invoice, warehouse: idOrNull(warehouseValue), delivered_to: deliveredTo, address, driver, notes,
    lines: rows.filter((row) => Number(row.quantity) > 0).map((row) => ({ invoice_line: row.invoice_line, quantity: row.quantity })),
  });
  const files = useAttachments("/sales/deliveries", doc?.id);
  const persist = async () => files.keep(doc ? api.patch<DeliveryNote>(`/sales/deliveries/${doc.id}`, payload()) : api.post<DeliveryNote>("/sales/deliveries", payload()));
  const saveDraft = () => save.run(async () => { await persist(); onDone(); });
  const saveAndPost = () => save.run(async () => { const saved = await persist(); await api.post(`/sales/deliveries/${saved.id}/post`); onDone(); });
  const destroy = () => remove.run(async () => { if (!doc || !window.confirm("Delete this draft delivery note?")) return; await api.delete(`/sales/deliveries/${doc.id}`); onDone(); });

  const formId = "delivery-form";
  return (
    <Drawer
      open
      large
      wide
      onClose={onDone}
      title={doc ? t("Draft delivery note") : t("New delivery note")}
      footer={
        <div className="flex items-center gap-2">
          {doc && can("sales.delivery.delete") ? <Button variant="danger" pending={remove.pending} onClick={destroy}>{t("Delete")}</Button> : null}
          <span className="flex-1" />
          <Button variant="secondary" onClick={onDone}>{t("Cancel")}</Button>
          <Button variant="secondary" type="submit" form={formId} pending={save.pending}>{t("Save draft")}</Button>
          {can("sales.delivery.post") ? <Button pending={save.pending} onClick={saveAndPost} disabled={rows.length === 0}>{t("Deliver")}</Button> : null}
        </div>
      }
    >
      <form id={formId} onSubmit={onSubmit(saveDraft)} className="profile-section flex flex-col gap-5 pb-6">
        <ErrorBanner error={save.error ?? remove.error} />
        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            {doc ? <TextField label={t("Invoice")} value={`${doc.invoice_number} · ${doc.customer_name}`} disabled /> : <InvoicePicker label={t("Invoice")} value={invoice} onChange={chooseInvoice} error={save.field("invoice")} />}
          </div>
          <SelectField label={t("Warehouse")} value={warehouseValue} onChange={(e) => { setWarehouse(e.target.value); setRows(forStore(rows, e.target.value)); }} error={save.field("warehouse")}>
            {warehouses.map((item) => <option key={item.id} value={item.id}>{name(item)}</option>)}
            {/* The store the goods wait in, also when it is not one of this login's own. */}
            {warehouses.length && !warehouses.some((item) => String(item.id) === warehouseValue) ? <option value={warehouseValue}>{doc?.warehouse_name ?? rows.flatMap((row) => row.stores ?? []).find((item) => String(item.warehouse) === warehouseValue)?.name ?? "—"}</option> : null}
          </SelectField>
          <TextField label={t("Date")} type="date" required value={date} onChange={(e) => setDate(e.target.value)} error={save.field("date")} />
          <TextField label={t("Received by")} value={deliveredTo} onChange={(e) => setDeliveredTo(e.target.value)} hint="Name of the person signing for the goods." />
          <TextField label={t("Driver")} value={driver} onChange={(e) => setDriver(e.target.value)} />
          <div className="sm:col-span-2"><TextAreaField label={t("Delivery address")} value={address} onChange={(e) => setAddress(e.target.value)} /></div>
          <div className="sm:col-span-2"><TextAreaField label={t("Notes")} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
        <section className="flex flex-col gap-3">
          <h3 className="text-base font-bold">{t("Goods to deliver")}</h3>
          {rows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line-strong px-4 py-5 text-center text-sm text-ink-soft">{t("Choose an invoice to list its goods.")}</p>
          ) : (
            <div className="overflow-hidden rounded-xl border border-line">
              <table className="w-full table-fixed text-sm">
                <colgroup><col className="w-[52%]" /><col /><col /><col className="w-[18%]" /></colgroup>
                <thead className="border-b border-line bg-surface-muted/60 text-xs tracking-wide text-ink-soft uppercase">
                  <tr>
                    <th scope="col" className="px-3 py-2.5 text-start font-medium">{t("Product")}</th>
                    <th scope="col" className="px-3 py-2.5 text-end font-medium">{t("Ordered")}</th>
                    <th scope="col" className="px-3 py-2.5 text-end font-medium">{t("Delivered")}</th>
                    <th scope="col" className="px-3 py-2.5 text-end font-medium">{t("Deliver now")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((row, index) => (
                    <tr key={row.invoice_line}>
                      <td className="px-3 py-2.5"><span className="font-mono text-xs text-ink-soft">{row.sku}</span> <span className="font-medium">{row.name}</span><StockHint product={row.product} warehouse={warehouseValue} wanted={row.quantity} />{row.stores?.length ? <span className="block px-1 text-xs font-medium text-link">{t("From store")}: {row.stores.map((item) => `${item.name} ${qty(item.quantity)}`).join(" + ")}</span> : null}</td>
                      <td className="px-3 py-2.5 text-end tabular-nums">{qty(row.ordered)} {row.uom}</td>
                      <td className="px-3 py-2.5 text-end text-ink-soft tabular-nums">{qty(row.before)}</td>
                      <td className="px-2 py-2">
                        <input aria-label={`${t("Deliver now")} ${row.sku}`} inputMode="decimal" value={row.quantity} onChange={(e) => setRows(rows.map((r, i) => (i === index ? { ...r, quantity: e.target.value } : r)))} className={`${LINE_INPUT} text-end tabular-nums`} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {save.field("lines") ? <p className="text-sm text-danger">{save.field("lines")}</p> : null}
        </section>
        <AttachmentsField files={files} resource="sales.delivery" />
      </form>
    </Drawer>
  );
}

function Viewer({ doc, onDone }: { doc: DeliveryNote; onDone: () => void }) {
  const { locale, t } = useWorkspace();
  return (
    <Drawer open large wide onClose={onDone} title={doc.number} action={<span className="flex items-center gap-2"><PrintLink kind="delivery" id={doc.id} /><SalesStatus status={doc.status} posted="Delivered" /></span>}>
      <div className="profile-section flex flex-col gap-6 pb-6">
        <Facts items={[[t("Invoice"), doc.invoice_number], [t("Customer"), doc.customer_name], [t("Date"), formatDate(doc.date, locale)], [t("Warehouse"), doc.warehouse_name]]} />
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-soft">
          {doc.delivered_to ? <span>{t("Received by")}: <span className="text-ink">{doc.delivered_to}</span></span> : null}
          {doc.driver ? <span>{t("Driver")}: <span className="text-ink">{doc.driver}</span></span> : null}
          {doc.journal_number ? <span>{t("Journal entry")}: <span className="font-mono text-ink">{doc.journal_number}</span></span> : null}
        </div>
        {doc.address ? <p className="text-sm whitespace-pre-line">{doc.address}</p> : null}
        <div className="overflow-hidden rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead className="border-b border-line bg-surface-muted/60 text-xs tracking-wide text-ink-soft uppercase">
              <tr><th scope="col" className="px-4 py-2.5 text-start font-medium">{t("Product")}</th><th scope="col" className="px-4 py-2.5 text-end font-medium">{t("Quantity")}</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {doc.lines.map((line) => (
                <tr key={line.id}><td className="px-4 py-2.5"><span className="font-mono text-xs text-ink-soft">{line.sku}</span> <span className="font-medium">{line.product_name}</span></td><td className="px-4 py-2.5 text-end font-semibold tabular-nums">{qty(line.quantity)} {line.uom}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <Attachments path="/sales/deliveries" id={doc.id} resource="sales.delivery" />
      </div>
    </Drawer>
  );
}

type OldLine = { sku: string; product_name: string; description: string; quantity: string; uom: string };
type OldNote = { attention_to: string; project: string; notes: string; staff_note: string; prepared_by_name: string; lines: OldLine[] };
/** One row of the single delivery-note list: a note of an invoice, one written without an
 * invoice, or one of the previous system. `doc` is the note itself. */
type NoteRow = {
  id: number; source?: "invoice" | "loose" | "old"; status: string; date: string | null; number: string; reference: string; invoice_number: string;
  warehouse_name: string; customer_name: string; customer_phone: string; products: number; doc: DeliveryNote | LooseDelivery | OldNote;
};

const printRow = (row: NoteRow) =>
  window.open(row.source === "old" ? `/print/olddn/${-row.id}?n=${encodeURIComponent(row.number)}` : row.source === "loose" ? `/print/loose/${(row.doc as LooseDelivery).id}` : `/print/delivery/${row.id}`, "_blank", "noopener");

/** A delivery note of the previous system: its products as they were written there. */
function OldViewer({ row, onDone }: { row: NoteRow; onDone: () => void }) {
  const { locale, t } = useWorkspace();
  const doc = row.doc as OldNote;
  return (
    <Drawer open large wide onClose={onDone} title={row.number} action={<Button variant="secondary" className="h-9" onClick={() => printRow(row)}><Printer aria-hidden className="size-4" />{t("Print / PDF")}</Button>}>
      <div className="profile-section flex flex-col gap-6 pb-6">
        <Facts items={[[t("Customer"), row.customer_name], [t("Date"), row.date ? formatDate(row.date, locale) : "—"], [t("Warehouse"), row.warehouse_name], [t("Invoice"), row.invoice_number || "—"]]} />
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-soft">
          {doc.attention_to ? <span>{t("Attention To")}: <span className="text-ink">{doc.attention_to}</span></span> : null}
          {doc.project ? <span>{t("Project")}: <span className="text-ink">{doc.project}</span></span> : null}
          {doc.prepared_by_name ? <span>{t("Prepared by")}: <span className="text-ink">{doc.prepared_by_name}</span></span> : null}
        </div>
        {doc.notes ? <p className="text-sm whitespace-pre-line">{doc.notes}</p> : null}
        <div className="overflow-hidden rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead className="border-b border-line bg-surface-muted/60 text-xs tracking-wide text-ink-soft uppercase">
              <tr><th scope="col" className="px-4 py-2.5 text-start font-medium">{t("Product")}</th><th scope="col" className="px-4 py-2.5 text-end font-medium">{t("Quantity")}</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {doc.lines.map((line, index) => (
                <tr key={index}><td className="px-4 py-2.5"><span className="font-mono text-xs text-ink-soft">{line.sku}</span> <span className="font-medium">{line.product_name}</span></td><td className="px-4 py-2.5 text-end font-semibold tabular-nums">{qty(line.quantity)} {line.uom}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Drawer>
  );
}

/** Every delivery note in one list with one "New" button, as on the previous system. */
function DeliveriesList() {
  const { can, company, isAdmin, locale, t } = useWorkspace();
  const remove = useAction();
  const router = useRouter();
  const params = useSearchParams();
  const invoiceId = params.get("invoice");
  const preset = useResource<Invoice>(invoiceId ? `/sales/invoices/${invoiceId}` : null);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [returning, setReturning] = useState<{ doc: LooseDelivery; reload: () => void } | null>(null);
  const starter = preset.data && preset.data.id !== dismissed ? preset.data : null;
  // A row reached by a link (?open=) is the invoice's note itself, without the list's wrapping.
  const sourceOf = (row: NoteRow) => row.source ?? "invoice";
  const noteOf = (row: NoteRow) => (row.source ? row.doc : (row as unknown as DeliveryNote));
  const editable = (row: NoteRow) => (sourceOf(row) === "loose" ? can("sales.delivery.update") : sourceOf(row) === "invoice" && row.status === "draft" && can("sales.delivery.update"));

  // Return on every note. One without an invoice gets a delivery note return; one of an invoice
  // goes back as a return on that invoice; an old-system note is brought here first.
  const returnable = (row: NoteRow) => (sourceOf(row) === "invoice" ? row.status === "posted" && can("sales.credit_note.create") : can("sales.delivery.create"));
  const giveBack = (row: NoteRow, reload: () => void) =>
    remove.run(async () => {
      const source = sourceOf(row);
      if (source === "loose") return setReturning({ doc: row.doc as LooseDelivery, reload });
      if (source === "invoice") return router.push(`/sales/credit-notes?invoice=${(noteOf(row) as DeliveryNote).invoice}`);
      const made = await api.post<{ invoice?: number; doc?: LooseDelivery }>(`/sales/loose-deliveries/old/${-row.id}/adopt?company=${company.id}`);
      if (made.invoice) router.push(`/sales/credit-notes?invoice=${made.invoice}`);
      else if (made.doc) { reload(); setReturning({ doc: made.doc, reload }); }
    });

  // Deleting gives the goods back to the store. An old-system note is history only, and only
  // the administrator removes it.
  const deletable = (row: NoteRow) => (sourceOf(row) === "old" ? isAdmin : can("sales.delivery.delete"));
  const destroy = (row: NoteRow, reload: () => void) =>
    remove.run(async () => {
      const source = sourceOf(row);
      const ask = source === "old" ? "Delete this old delivery note? It is history only: stock does not change." : "Delete this delivery note? Its products go back into stock.";
      if (!window.confirm(`${row.number || t("Draft")}: ${t(ask)}`)) return;
      if (source === "old") await api.delete(`/sales/loose-deliveries/old/${-row.id}?company=${company.id}`);
      else if (source === "loose") await api.delete(`/sales/loose-deliveries/${(row.doc as LooseDelivery).id}`);
      else await api.delete(`/sales/deliveries/${row.id}`);
      reload();
    });

  return (
    <>
      <ErrorBanner error={remove.error} />
      <DocumentList<NoteRow>
        title="Delivery notes"
        description="Every delivery note in one place, the previous system's included. A delivery note takes its products out of stock; it is not an invoice and is not counted in sales."
        endpoint="/sales/loose-deliveries/all"
        openEndpoint="/sales/deliveries"
        createPermission="sales.delivery.create"
        newLabel="New delivery note"
        statuses={[]}
        showroomFilter
        columns={[
          { label: "Date", render: (row) => <span className="tabular-nums">{row.date ? formatDate(row.date, locale) : "—"}</span> },
          { label: "Reference", render: (row) => <span className="font-mono text-xs">{row.number || t("Draft")}{row.reference ? ` · ${row.reference}` : ""}</span> },
          { label: "Invoice", render: (row) => (row.invoice_number ? <span className="font-mono text-xs">{row.invoice_number}</span> : <span className="text-ink-faint">—</span>) },
          { label: "Warehouse", render: (row) => row.warehouse_name },
          { label: "Customer", render: (row) => <span><span className="block font-medium">{row.customer_name}</span>{row.customer_phone && row.customer_phone !== row.customer_name ? <span className="block text-xs text-ink-soft tabular-nums">{row.customer_phone}</span> : null}</span> },
          { label: "Products", render: (row) => <span className="tabular-nums">{row.products}</span>, align: "end" },
          { label: "Returned", render: (row) => (row.source === "loose" && (row.doc as LooseDelivery).returns?.length ? <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">{t("Returned")}</span> : <span className="text-ink-faint">—</span>) },
        ]}
        rowActions={(row, { open, reload }) => (
          <Menu label={t("Action")} align="end" ariaLabel={`${t("Action")} ${row.number}`} className="h-8 px-3 text-[13px]">
            <MenuItem onClick={() => printRow(row)}>{t("Generate")}</MenuItem>
            <MenuItem onClick={() => { setEditing(null); open(); }}>{t("View")}</MenuItem>
            {editable(row) ? <MenuItem onClick={() => { setEditing(row.id); open(); }}>{t("Edit")}</MenuItem> : null}
            {returnable(row) ? <MenuItem onClick={() => giveBack(row, reload)}>{t("Return")}</MenuItem> : null}
            {deletable(row) ? <><MenuDivider /><MenuItem onClick={() => destroy(row, reload)}><span className="text-danger">{t("Delete")}</span></MenuItem></> : null}
          </Menu>
        )}
        renderOpen={(open, done) => {
          const close = () => { setEditing(null); done(); };
          if (open === "new") return <LooseEditor onDone={close} />;
          const source = sourceOf(open);
          if (source === "old") return <OldViewer key={open.id} row={open} onDone={close} />;
          if (source === "loose") {
            const doc = noteOf(open) as LooseDelivery;
            return editing === open.id ? <LooseEditor key={`edit-${open.id}`} doc={doc} onDone={close} /> : <LooseViewer key={open.id} doc={doc} onDone={close} onEdit={() => setEditing(open.id)} />;
          }
          const doc = noteOf(open) as DeliveryNote;
          return doc.status === "draft" ? <Editor key={open.id} doc={doc} onDone={close} /> : <Viewer key={open.id} doc={doc} onDone={close} />;
        }}
      />
      {returning ? <LooseReturn key={returning.doc.id} doc={returning.doc} onDone={(changed) => { if (changed) returning.reload(); setReturning(null); }} /> : null}
      {starter ? <Editor key={`from-${starter.id}`} presetInvoice={starter} onDone={() => { setDismissed(starter.id); window.history.replaceState(null, "", "/sales/deliveries"); }} /> : null}
    </>
  );
}

export default function DeliveriesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <DeliveriesList />
    </Suspense>
  );
}
