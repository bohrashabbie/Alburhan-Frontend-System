"use client";

import { Plus, Printer, Trash2 } from "lucide-react";
import { useState } from "react";

import { CustomerPicker } from "@/components/customer-picker";
import { DocumentList, Facts } from "@/components/document-list";
import { ProductPicker } from "@/components/product-picker";
import { Button, Drawer, ErrorBanner, IconButton, Menu, MenuItem, SelectField, TextAreaField, TextField } from "@/components/ui";
import { api, idOrNull } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { onSubmit, useAction } from "@/lib/hooks";
import { LINE_INPUT, qty, useWarehouses } from "@/lib/inventory";
import { today } from "@/lib/sales";
import type { Customer, Product } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

export type LooseLine = { id?: number; product: number; sku?: string; product_name?: string; uom?: string; category_name?: string | null; description: string; quantity: string };
export type LooseDelivery = {
  id: number; status: string; company: number; number: string; date: string; reference: string; branch: number; branch_name: string;
  warehouse: number; warehouse_name: string; customer: number; customer_name: string; customer_phone?: string;
  attention_to: string; project: string; address: string; notes: string; prepared_by_name?: string | null; lines: LooseLine[];
};

type Row = { product: Product | null; productId: number | null; label: string; description: string; quantity: string };
const blank = (): Row => ({ product: null, productId: null, label: "", description: "", quantity: "1" });
const printNote = (id: number) => window.open(`/print/loose/${id}`, "_blank", "noopener");

/** A delivery note without an invoice, as the previous system's "New delivery note (no invoice)":
 * the customer, the store and the products are typed in, and it prints for signing. */
function Editor({ doc, onDone }: { doc?: LooseDelivery; onDone: () => void }) {
  const { company, branch, branches, can, name, t } = useWorkspace();
  const warehouses = useWarehouses();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [customerId, setCustomerId] = useState<number | null>(doc?.customer ?? null);
  const [branchId, setBranchId] = useState(doc ? String(doc.branch) : branch ? String(branch.id) : branches[0] ? String(branches[0].id) : "");
  const [warehouse, setWarehouse] = useState(doc ? String(doc.warehouse) : "");
  const [date, setDate] = useState(doc?.date ?? today());
  const [reference, setReference] = useState(doc?.reference ?? "");
  const [attention, setAttention] = useState(doc?.attention_to ?? "");
  const [project, setProject] = useState(doc?.project ?? "");
  const [address, setAddress] = useState(doc?.address ?? "");
  const [notes, setNotes] = useState(doc?.notes ?? "");
  const [rows, setRows] = useState<Row[]>(doc?.lines.length ? doc.lines.map((line) => ({ product: null, productId: line.product, label: `${line.sku} · ${line.product_name}`, description: line.description, quantity: qty(line.quantity) })) : [blank()]);
  const save = useAction();
  const remove = useAction();
  const mine = warehouses.find((item) => String(item.branch ?? "") === branchId);
  const warehouseValue = warehouse || (mine ? String(mine.id) : warehouses[0] ? String(warehouses[0].id) : "");
  const setRow = (index: number, patch: Partial<Row>) => setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const persist = () => {
    const payload = {
      company: company.id, branch: idOrNull(branchId), warehouse: idOrNull(warehouseValue), customer: customerId, date, reference,
      attention_to: attention, project, address, notes,
      lines: rows.filter((row) => row.productId).map((row) => ({ product: row.productId, description: row.description, quantity: row.quantity || "1" })),
    };
    return doc ? api.patch<LooseDelivery>(`/sales/loose-deliveries/${doc.id}`, payload) : api.post<LooseDelivery>("/sales/loose-deliveries", payload);
  };
  const saveOnly = () => save.run(async () => { await persist(); onDone(); });
  // The tab is opened before saving, or the browser would block it as a pop-up.
  const saveAndPrint = () => {
    const tab = window.open("", "_blank");
    return save.run(async () => {
      try {
        const saved = await persist();
        if (tab) tab.location.href = `/print/loose/${saved.id}`;
        onDone();
      } catch (error) {
        tab?.close();
        throw error;
      }
    });
  };
  const destroy = () => remove.run(async () => { if (!doc || !window.confirm("Delete this delivery note?")) return; await api.delete(`/sales/loose-deliveries/${doc.id}`); onDone(); });

  const formId = "loose-delivery-form";
  return (
    <Drawer
      open
      large
      wide
      onClose={onDone}
      title={doc ? `${t("Edit")} ${doc.number}` : t("New delivery note (no invoice)")}
      footer={
        <div className="flex items-center gap-2">
          {doc && can("sales.delivery.delete") ? <Button variant="danger" pending={remove.pending} onClick={destroy}>{t("Delete")}</Button> : null}
          <span className="flex-1" />
          <Button variant="secondary" onClick={onDone}>{t("Cancel")}</Button>
          <Button variant="secondary" type="submit" form={formId} pending={save.pending}>{t("Save")}</Button>
          <Button pending={save.pending} onClick={saveAndPrint}><Printer aria-hidden className="size-4" />{t("Save and print")}</Button>
        </div>
      }
    >
      <form id={formId} onSubmit={onSubmit(saveOnly)} className="profile-section flex flex-col gap-5 pb-6">
        <ErrorBanner error={save.error ?? remove.error} />
        <p className="rounded-xl bg-surface-muted/60 px-4 py-3 text-sm text-ink-soft">{t("A delivery note without an invoice is a paper for the driver and the customer to sign. It does not change stock or accounts.")}</p>
        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            {doc && !customer ? (
              <div className="flex items-end gap-2"><div className="flex-1"><TextField label={t("Customer")} value={doc.customer_name} disabled /></div><Button variant="secondary" onClick={() => setCustomerId(null)}>{t("Change")}</Button></div>
            ) : (
              <CustomerPicker label={t("Customer")} value={customer} error={save.field("customer")} onChange={(picked) => { setCustomer(picked); setCustomerId(picked?.id ?? null); }} />
            )}
          </div>
          <TextField label={t("Date")} type="date" required value={date} onChange={(e) => setDate(e.target.value)} error={save.field("date")} />
          <TextField label={t("Reference No")} value={reference} onChange={(e) => setReference(e.target.value)} />
          <SelectField label={t("Branch")} value={branchId} onChange={(e) => setBranchId(e.target.value)} error={save.field("branch")}>
            {branches.map((item) => <option key={item.id} value={item.id}>{name(item)}</option>)}
          </SelectField>
          <SelectField label={t("Warehouse")} value={warehouseValue} onChange={(e) => setWarehouse(e.target.value)} error={save.field("warehouse")}>
            {warehouses.map((item) => <option key={item.id} value={item.id}>{name(item)}</option>)}
          </SelectField>
          <TextField label={t("Attention To")} value={attention} onChange={(e) => setAttention(e.target.value)} />
          <TextField label={t("Project")} value={project} onChange={(e) => setProject(e.target.value)} />
          <TextAreaField label={t("Delivery address")} value={address} onChange={(e) => setAddress(e.target.value)} />
          <TextAreaField label={t("Notes")} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold">{t("Products")}</h3>
            <Button variant="secondary" onClick={() => setRows([...rows, blank()])}><Plus aria-hidden className="size-4" />{t("Add product")}</Button>
          </div>
          <div className="overflow-visible rounded-xl border border-line">
            <table className="w-full table-fixed text-sm">
              <colgroup><col className="w-[42%]" /><col /><col className="w-[16%]" /><col className="w-11" /></colgroup>
              <thead className="border-b border-line bg-surface-muted/60 text-xs tracking-wide text-ink-soft uppercase">
                <tr>
                  <th scope="col" className="px-3 py-2.5 text-start font-medium">{t("Product")}</th>
                  <th scope="col" className="px-3 py-2.5 text-start font-medium">{t("Product description")}</th>
                  <th scope="col" className="px-3 py-2.5 text-end font-medium">{t("Quantity")}</th>
                  <th scope="col" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((row, index) => (
                  <tr key={index} className="align-top">
                    <td className="px-2 py-2">
                      {row.productId && !row.product ? (
                        <div className="flex h-9 items-center justify-between gap-2 rounded-lg border border-line-strong bg-surface px-2.5 text-sm">
                          <span className="truncate">{row.label}</span>
                          <button type="button" className="shrink-0 text-xs text-ink-soft hover:text-ink" onClick={() => setRow(index, { productId: null, label: "", product: null })}>{t("Change")}</button>
                        </div>
                      ) : (
                        <ProductPicker label="" value={row.product} onChange={(product) => setRow(index, { product, productId: product?.id ?? null, label: product ? `${product.sku} · ${product.name}` : "" })} />
                      )}
                    </td>
                    <td className="px-1.5 py-2"><input aria-label={`${t("Product description")} ${index + 1}`} value={row.description} onChange={(e) => setRow(index, { description: e.target.value })} placeholder={t("Description (optional)")} className={LINE_INPUT} /></td>
                    <td className="px-1.5 py-2"><input aria-label={`${t("Quantity")} ${index + 1}`} inputMode="decimal" value={row.quantity} onChange={(e) => setRow(index, { quantity: e.target.value })} className={`${LINE_INPUT} text-end tabular-nums`} /></td>
                    <td className="px-1 py-2 text-center"><IconButton label={t("Remove line")} disabled={rows.length <= 1} onClick={() => setRows(rows.filter((_, i) => i !== index))}><Trash2 aria-hidden className="size-4" /></IconButton></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {save.field("lines") ? <p className="text-sm text-danger">{save.field("lines")}</p> : null}
        </section>
      </form>
    </Drawer>
  );
}

function Viewer({ doc, onDone, onEdit }: { doc: LooseDelivery; onDone: () => void; onEdit: () => void }) {
  const { can, locale, t } = useWorkspace();
  return (
    <Drawer open large wide onClose={onDone} title={doc.number} action={<Button variant="secondary" className="h-9" onClick={() => printNote(doc.id)}><Printer aria-hidden className="size-4" />{t("Print / PDF")}</Button>}>
      <div className="profile-section flex flex-col gap-6 pb-6">
        <Facts items={[[t("Customer"), doc.customer_name], [t("Date"), formatDate(doc.date, locale)], [t("Warehouse"), doc.warehouse_name], [t("Reference No"), doc.reference || "—"]]} />
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-soft">
          {doc.attention_to ? <span>{t("Attention To")}: <span className="text-ink">{doc.attention_to}</span></span> : null}
          {doc.project ? <span>{t("Project")}: <span className="text-ink">{doc.project}</span></span> : null}
        </div>
        {doc.address ? <p className="text-sm whitespace-pre-line">{doc.address}</p> : null}
        {doc.notes ? <p className="text-sm whitespace-pre-line">{doc.notes}</p> : null}
        <div className="overflow-hidden rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead className="border-b border-line bg-surface-muted/60 text-xs tracking-wide text-ink-soft uppercase">
              <tr><th scope="col" className="px-4 py-2.5 text-start font-medium">{t("Product")}</th><th scope="col" className="px-4 py-2.5 text-end font-medium">{t("Quantity")}</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {doc.lines.map((line) => (
                <tr key={line.id}><td className="px-4 py-2.5"><span className="font-mono text-xs text-ink-soft">{line.sku}</span> <span className="font-medium">{line.product_name}</span>{line.description ? <span className="block text-xs text-ink-soft">{line.description}</span> : null}</td><td className="px-4 py-2.5 text-end font-semibold tabular-nums">{qty(line.quantity)} {line.uom}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        {can("sales.delivery.update") ? <div className="flex justify-end border-t border-line pt-5"><Button variant="secondary" onClick={onEdit}>{t("Edit")}</Button></div> : null}
      </div>
    </Drawer>
  );
}

/** The list of delivery notes written without an invoice, laid out as the previous system's
 * Delivery Notes list: date, reference, warehouse, customer, and Generate / View on every row. */
export function LooseDeliveries({ actions }: { actions?: React.ReactNode }) {
  const { can, locale, t } = useWorkspace();
  const [editing, setEditing] = useState<number | null>(null);
  return (
    <DocumentList<LooseDelivery>
      title="Delivery notes"
      description="Delivery notes written without an invoice: choose the customer and the store, add the products and print. They do not change stock or accounts."
      endpoint="/sales/loose-deliveries"
      createPermission="sales.delivery.create"
      newLabel="New delivery note (no invoice)"
      statuses={[]}
      actions={actions}
      columns={[
        { label: "Date", render: (row) => <span className="tabular-nums">{formatDate(row.date, locale)}</span> },
        { label: "Reference", render: (row) => <span className="font-mono text-xs">{row.number}{row.reference ? ` · ${row.reference}` : ""}</span> },
        { label: "Warehouse", render: (row) => row.warehouse_name },
        { label: "Customer", render: (row) => <span><span className="block font-medium">{row.customer_name}</span>{row.customer_phone && row.customer_phone !== row.customer_name ? <span className="block text-xs text-ink-soft tabular-nums">{row.customer_phone}</span> : null}</span> },
        { label: "Products", render: (row) => <span className="tabular-nums">{row.lines.length}</span>, align: "end" },
      ]}
      rowActions={(row, { open }) => (
        <Menu label={t("Action")} align="end" ariaLabel={`${t("Action")} ${row.number}`} className="h-9 px-3.5 text-sm">
          <MenuItem onClick={() => printNote(row.id)}>{t("Generate")}</MenuItem>
          <MenuItem onClick={() => { setEditing(null); open(); }}>{t("View")}</MenuItem>
          {can("sales.delivery.update") ? <MenuItem onClick={() => { setEditing(row.id); open(); }}>{t("Edit")}</MenuItem> : null}
        </Menu>
      )}
      renderOpen={(open, done) => {
        const close = () => { setEditing(null); done(); };
        return open === "new" ? <Editor onDone={close} /> : editing === open.id ? <Editor key={`edit-${open.id}`} doc={open} onDone={close} /> : <Viewer key={open.id} doc={open} onDone={close} onEdit={() => setEditing(open.id)} />;
      }}
    />
  );
}
