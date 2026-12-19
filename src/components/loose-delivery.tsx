"use client";

import { Printer, Trash2 } from "lucide-react";
import { useState } from "react";

import { CustomerPicker } from "@/components/customer-picker";
import { Facts } from "@/components/document-list";
import { ProductPicker } from "@/components/product-picker";
import { Button, Drawer, ErrorBanner, IconButton, SelectField, TextAreaField, TextField } from "@/components/ui";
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

type Row = { productId: number; label: string; description: string; quantity: string };
export const printLoose = (id: number) => window.open(`/print/loose/${id}`, "_blank", "noopener");

/** A delivery note without an invoice, as the previous system's "New delivery note (no invoice)":
 * the customer, the store and the products are typed in, and it prints for signing. */
export function LooseEditor({ doc, onDone }: { doc?: LooseDelivery; onDone: () => void }) {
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
  const [rows, setRows] = useState<Row[]>(doc?.lines.map((line) => ({ productId: line.product, label: `${line.sku} · ${line.product_name}`, description: line.description, quantity: qty(line.quantity) })) ?? []);
  // As on the previous system: every product picked in the search box becomes a line; picking
  // one that is already listed adds one more of it.
  const addProduct = (product: Product | null) => {
    if (!product) return;
    setRows((current) =>
      current.some((row) => row.productId === product.id && !row.description)
        ? current.map((row) => (row.productId === product.id && !row.description ? { ...row, quantity: String((Number(row.quantity) || 0) + 1) } : row))
        : [...current, { productId: product.id, label: `${product.sku} · ${product.name}`, description: "", quantity: "1" }],
    );
  };
  const save = useAction();
  const remove = useAction();
  const mine = warehouses.find((item) => String(item.branch ?? "") === branchId);
  const warehouseValue = warehouse || (mine ? String(mine.id) : warehouses[0] ? String(warehouses[0].id) : "");
  const setRow = (index: number, patch: Partial<Row>) => setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const persist = () => {
    const payload = {
      company: company.id, branch: idOrNull(branchId), warehouse: idOrNull(warehouseValue), customer: customerId, date, reference,
      attention_to: attention, project, address, notes,
      lines: rows.map((row) => ({ product: row.productId, description: row.description, quantity: row.quantity || "1" })),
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
  const destroy = () => remove.run(async () => { if (!doc || !window.confirm(t("Delete this delivery note? Its products go back into stock."))) return; await api.delete(`/sales/loose-deliveries/${doc.id}`); onDone(); });

  const formId = "loose-delivery-form";
  return (
    <Drawer
      open
      large
      wide
      onClose={onDone}
      title={doc ? `${t("Edit")} ${doc.number}` : t("New delivery note")}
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
        <p className="rounded-xl bg-surface-muted/60 px-4 py-3 text-sm text-ink-soft">{t("Choose the customer and the store, add the products and print. The products leave that store's stock; no invoice is made and nothing is counted in sales. Deleting the note puts the stock back.")}</p>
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
          <h3 className="text-base font-bold">{t("Products")}</h3>
          <ProductPicker label={t("Add a product: search by name or code and pick it from the list")} value={null} onChange={addProduct} />
          {rows.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line-strong px-4 py-5 text-center text-sm text-ink-soft">{t("No products yet. Search above and pick each product.")}</p>
          ) : (
            <div className="overflow-visible rounded-xl border border-line">
              <table className="w-full table-fixed text-sm">
                <colgroup><col className="w-10" /><col className="w-[40%]" /><col /><col className="w-[16%]" /><col className="w-11" /></colgroup>
                <thead className="border-b border-line bg-surface-muted/60 text-xs tracking-wide text-ink-soft uppercase">
                  <tr>
                    <th scope="col" className="px-3 py-2.5 text-start font-medium">#</th>
                    <th scope="col" className="px-3 py-2.5 text-start font-medium">{t("Product")}</th>
                    <th scope="col" className="px-3 py-2.5 text-start font-medium">{t("Product description")}</th>
                    <th scope="col" className="px-3 py-2.5 text-end font-medium">{t("Quantity")}</th>
                    <th scope="col" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((row, index) => (
                    <tr key={index} className="align-middle">
                      <td className="px-3 py-2 text-ink-soft tabular-nums">{index + 1}</td>
                      <td className="px-3 py-2 font-medium break-words">{row.label}</td>
                      <td className="px-1.5 py-2"><input aria-label={`${t("Product description")} ${index + 1}`} value={row.description} onChange={(e) => setRow(index, { description: e.target.value })} placeholder={t("Description (optional)")} className={LINE_INPUT} /></td>
                      <td className="px-1.5 py-2"><input aria-label={`${t("Quantity")} ${index + 1}`} inputMode="decimal" value={row.quantity} onChange={(e) => setRow(index, { quantity: e.target.value })} className={`${LINE_INPUT} text-end tabular-nums`} /></td>
                      <td className="px-1 py-2 text-center"><IconButton label={t("Remove line")} onClick={() => setRows(rows.filter((_, i) => i !== index))}><Trash2 aria-hidden className="size-4" /></IconButton></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-sm font-medium text-ink-soft">{t("Products on this note")}: <span className="text-ink tabular-nums">{rows.length}</span></p>
          {save.field("lines") ? <p className="text-sm text-danger">{save.field("lines")}</p> : null}
        </section>
      </form>
    </Drawer>
  );
}

export function LooseViewer({ doc, onDone, onEdit }: { doc: LooseDelivery; onDone: () => void; onEdit: () => void }) {
  const { can, locale, t } = useWorkspace();
  return (
    <Drawer open large wide onClose={onDone} title={doc.number} action={<Button variant="secondary" className="h-9" onClick={() => printLoose(doc.id)}><Printer aria-hidden className="size-4" />{t("Print / PDF")}</Button>}>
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
