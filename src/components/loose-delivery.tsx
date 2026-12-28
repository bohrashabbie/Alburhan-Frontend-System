"use client";

import { PackagePlus, Printer, Trash2, Undo2 } from "lucide-react";
import { useState } from "react";

import { Attachments, AttachmentsField, useAttachments } from "@/components/attachments";
import { CustomerPicker } from "@/components/customer-picker";
import { Facts } from "@/components/document-list";
import { ManualProduct } from "@/components/manual-product";
import { ProductPicker } from "@/components/product-picker";
import { missing } from "@/components/sales-lines";
import { Button, Drawer, ErrorBanner, IconButton, Modal, SelectField, TextAreaField, TextField } from "@/components/ui";
import { api, idOrNull } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { onSubmit, useAction } from "@/lib/hooks";
import { LINE_INPUT, qty, useWarehouses, newestFirst } from "@/lib/inventory";
import { today } from "@/lib/sales";
import { StockHint } from "@/lib/stock";
import type { Customer, Product } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

export type LooseLine = { id?: number; returned_quantity?: string; product: number; sku?: string; product_name?: string; uom?: string; category_name?: string | null; description: string; quantity: string };
export type LooseDelivery = {
  id: number; status: string; company: number; number: string; date: string; reference: string; branch: number; branch_name: string;
  warehouse: number; warehouse_name: string; customer: number; customer_name: string; customer_phone?: string;
  attention_to: string; project: string; address: string; notes: string; prepared_by_name?: string | null; returns?: { id: number; number: string; date: string; note: string }[]; lines: LooseLine[];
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
  const [addingProduct, setAddingProduct] = useState(false);
  const returned = Boolean(doc?.returns?.length);
  const mine = warehouses.find((item) => String(item.branch ?? "") === branchId);
  const warehouseValue = warehouse || (mine ? String(mine.id) : warehouses[0] ? String(warehouses[0].id) : "");
  const setRow = (index: number, patch: Partial<Row>) => setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const problem = () => missing(customerId, returned ? [{ productId: 1 }] : rows);
  const files = useAttachments("/sales/loose-deliveries", doc?.id);
  const persist = async () => {
    const stop = problem();
    if (stop) throw stop;
    const payload = {
      company: company.id, branch: idOrNull(branchId), warehouse: idOrNull(warehouseValue), customer: customerId, date, reference,
      attention_to: attention, project, address, notes,
      ...(returned ? {} : { lines: rows.map((row) => ({ product: row.productId, description: row.description, quantity: row.quantity || "1" })) }),
    };
    return files.keep(doc ? api.patch<LooseDelivery>(`/sales/loose-deliveries/${doc.id}`, payload) : api.post<LooseDelivery>("/sales/loose-deliveries", payload));
  };
  const saveOnly = () => save.run(async () => { await persist(); onDone(); });
  // The tab is opened before saving, or the browser would block it as a pop-up.
  const saveAndPrint = () => {
    const tab = problem() ? null : window.open("", "_blank");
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
          {returned ? (
            <p className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning">{t("Goods of this note were returned; its products can't be changed.")}</p>
          ) : (
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1"><ProductPicker label={t("Scan a barcode, or search a product to add it")} warehouse={warehouseValue} value={null} onChange={addProduct} /></div>
              {/* A product bought outside that is not in the product list yet. */}
              {can("inventory.transfer.create") ? (
                <Button variant="secondary" disabled={!warehouseValue} onClick={() => setAddingProduct(true)}><PackagePlus aria-hidden className="size-4" />{t("Product not in the catalogue")}</Button>
              ) : null}
            </div>
          )}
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
                  {newestFirst(rows).map(({ line: row, index }) => (
                    <tr key={index} className="align-middle">
                      <td className="px-3 py-2 text-ink-soft tabular-nums">{index + 1}</td>
                      <td className="px-3 py-2 font-medium break-words">{row.label}<StockHint product={row.productId} warehouse={warehouseValue} wanted={doc ? undefined : row.quantity} /></td>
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
        <AttachmentsField files={files} resource="sales.delivery" />
      </form>
      {addingProduct ? (
        <ManualProduct
          warehouseId={warehouseValue}
          warehouseName={name(warehouses.find((item) => String(item.id) === warehouseValue) ?? { name: "", name_ar: "" })}
          addLabel="Add to delivery note"
          onClose={() => setAddingProduct(false)}
          onAdded={(line) => {
            if (line.productId) setRows((current) => [...current, { productId: line.productId!, label: line.label, description: "", quantity: line.quantity || "1" }]);
            setAddingProduct(false);
          }}
        />
      ) : null}
    </Drawer>
  );
}

/** Delivery note return, like a sale return: the quantities typed come back into the store. */
export function LooseReturn({ doc, onDone }: { doc: LooseDelivery; onDone: (changed: boolean) => void }) {
  const { t } = useWorkspace();
  const [date, setDate] = useState(today());
  const [note, setNote] = useState("");
  const left = (line: LooseLine) => Number(line.quantity) - Number(line.returned_quantity ?? 0);
  const [amounts, setAmounts] = useState<Record<number, string>>(() => Object.fromEntries(doc.lines.map((line) => [line.id!, ""])));
  const action = useAction();
  const save = () =>
    action.run(async () => {
      const quantities = Object.fromEntries(Object.entries(amounts).filter(([, value]) => Number(value) > 0));
      await api.post(`/sales/loose-deliveries/${doc.id}/return`, { date, note, quantities });
      onDone(true);
    });
  return (
    <Modal open wide onClose={() => onDone(false)} title={`${t("Delivery note return")} · ${doc.number}`}>
      <form onSubmit={onSubmit(save)} className="flex flex-col gap-4">
        <p className="text-sm text-ink-soft">{t("Type what came back. It goes back into the stock of")} <span className="font-medium text-ink">{doc.warehouse_name}</span>.</p>
        <ErrorBanner error={action.error} />
        <div className="overflow-hidden rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead className="border-b border-line bg-surface-muted/60 text-xs tracking-wide text-ink-soft uppercase">
              <tr>
                <th scope="col" className="px-3 py-2.5 text-start font-medium">{t("Product")}</th>
                <th scope="col" className="px-3 py-2.5 text-end font-medium">{t("Delivered")}</th>
                <th scope="col" className="px-3 py-2.5 text-end font-medium">{t("Returned")}</th>
                <th scope="col" className="w-32 px-3 py-2.5 text-end font-medium">{t("Return now")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {doc.lines.map((line) => (
                <tr key={line.id}>
                  <td className="px-3 py-2.5"><span className="font-mono text-xs text-ink-soft">{line.sku}</span> <span className="font-medium">{line.product_name}</span></td>
                  <td className="px-3 py-2.5 text-end tabular-nums">{qty(line.quantity)} {line.uom}</td>
                  <td className="px-3 py-2.5 text-end tabular-nums">{qty(line.returned_quantity ?? "0")}</td>
                  <td className="px-2 py-2"><input aria-label={`${t("Return now")} ${line.sku}`} inputMode="decimal" disabled={left(line) <= 0} value={amounts[line.id!] ?? ""} onChange={(e) => setAmounts({ ...amounts, [line.id!]: e.target.value })} placeholder={left(line) > 0 ? `0 – ${qty(String(left(line)))}` : "—"} className={`${LINE_INPUT} text-end tabular-nums`} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {action.field("lines") ? <p className="text-sm text-danger">{action.field("lines")}</p> : null}
        <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
          <TextField label={t("Date")} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <TextField label={t("Note")} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => onDone(false)}>{t("Cancel")}</Button>
          <Button type="submit" pending={action.pending} disabled={!Object.values(amounts).some((value) => Number(value) > 0)}><Undo2 aria-hidden className="size-4" />{t("Return")}</Button>
        </div>
      </form>
    </Modal>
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
              <tr><th scope="col" className="px-4 py-2.5 text-start font-medium">{t("Product")}</th><th scope="col" className="px-4 py-2.5 text-end font-medium">{t("Quantity")}</th><th scope="col" className="px-4 py-2.5 text-end font-medium">{t("Returned")}</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {doc.lines.map((line) => (
                <tr key={line.id}><td className="px-4 py-2.5"><span className="font-mono text-xs text-ink-soft">{line.sku}</span> <span className="font-medium">{line.product_name}</span>{line.description ? <span className="block text-xs text-ink-soft">{line.description}</span> : null}</td><td className="px-4 py-2.5 text-end font-semibold tabular-nums">{qty(line.quantity)} {line.uom}</td><td className="px-4 py-2.5 text-end tabular-nums">{Number(line.returned_quantity ?? 0) ? <span className="font-semibold text-warning">{qty(line.returned_quantity!)}</span> : <span className="text-ink-faint">—</span>}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        {doc.returns?.length ? <p className="text-sm text-ink-soft">{t("Returns")}: {doc.returns.map((back) => `${back.number} (${formatDate(back.date, locale)})`).join(", ")}</p> : null}
        {can("sales.delivery.update") ? <div className="flex justify-end border-t border-line pt-5"><Button variant="secondary" onClick={onEdit}>{t("Edit")}</Button></div> : null}
        <Attachments path="/sales/loose-deliveries" id={doc.id} resource="sales.delivery" />
      </div>
    </Drawer>
  );
}
