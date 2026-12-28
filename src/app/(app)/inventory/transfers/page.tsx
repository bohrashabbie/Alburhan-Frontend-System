"use client";

import { ArrowRight, PackagePlus, PackageCheck, Plus, Send, Trash2 } from "lucide-react";
import { useState } from "react";

import { Attachments, AttachmentsField, useAttachments } from "@/components/attachments";
import { DocumentList, Facts } from "@/components/document-list";
import { ManualProduct } from "@/components/manual-product";
import { ProductPicker } from "@/components/product-picker";
import { Button, Drawer, ErrorBanner, IconButton, Menu, MenuDivider, MenuItem, SelectField, TextAreaField, TextField } from "@/components/ui";
import { api, idOrNull } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { onSubmit, useAction } from "@/lib/hooks";
import { DocStatus, LINE_INPUT, qty, useWarehouses, LineNumber, newestFirst } from "@/lib/inventory";
import { StockHint } from "@/lib/stock";
import type { Product, Transfer } from "@/lib/types";
import { ImportTransfer } from "@/components/import-transfer";
import { useWorkspace } from "@/lib/workspace";

const today = () => new Date().toLocaleDateString("en-CA");
type LineDraft = { product: Product | null; productId: number | null; label: string; quantity: string; requested?: string | null };
const newLine = (): LineDraft => ({ product: null, productId: null, label: "", quantity: "" });

function Editor({ doc, onDone }: { doc?: Transfer; onDone: () => void }) {
  const { company, can, canAt, name, t } = useWorkspace();
  const warehouses = useWarehouses();
  const [source, setSource] = useState(doc ? String(doc.from_warehouse) : "");
  const [target, setTarget] = useState(doc ? String(doc.to_warehouse) : "");
  const [date, setDate] = useState(doc?.date ?? today());
  const [note, setNote] = useState(doc?.note ?? "");
  const [lines, setLines] = useState<LineDraft[]>(
    doc?.lines.length
      ? doc.lines.map((line) => ({ product: null, productId: line.product, label: `${line.sku} · ${line.product_name}`, quantity: line.quantity.replace(/\.?0+$/, ""), requested: line.requested_quantity ?? null }))
      : [newLine()],
  );
  const save = useAction();
  const remove = useAction();
  const [addingProduct, setAddingProduct] = useState(false);
  const sourceValue = source || (warehouses[0] ? String(warehouses[0].id) : "");
  const setLine = (index: number, patch: Partial<LineDraft>) => setLines(lines.map((line, i) => (i === index ? { ...line, ...patch } : line)));

  const payload = () => ({
    company: company.id,
    from_warehouse: idOrNull(sourceValue),
    to_warehouse: idOrNull(target),
    date,
    note,
    lines: lines.filter((line) => line.productId).map((line) => ({ product: line.productId, quantity: line.quantity || "0" })),
  });
  // A transfer already sent or received is changed in place: its quantities go back, then it is
  // sent (and, if it had been received, received) again under its own number.
  const amend = Boolean(doc && doc.status !== "draft");
  // The keeper of the sending warehouse releases the goods: from a store a showroom only asks.
  const sending = warehouses.find((item) => String(item.id) === sourceValue);
  const maySend = can("inventory.transfer.dispatch") && (!sending || canAt("inventory.transfer.dispatch", sending.branch ?? null));
  // The store answering a showroom's request: it sees what was asked, and says why when it sends less.
  const answering = maySend && lines.some((line) => line.requested != null);
  const [remark, setRemark] = useState("");
  const [keepRest, setKeepRest] = useState(true);
  const shortLines = answering ? lines.filter((line) => line.requested != null && Number(line.quantity || 0) < Number(line.requested)) : [];
  const short = shortLines.length > 0;
  const files = useAttachments("/inventory/transfers", doc?.id);
  const persist = async () => files.keep(doc ? api.patch<Transfer>(`/inventory/transfers/${doc.id}${amend ? "/amend" : ""}`, payload()) : api.post<Transfer>("/inventory/transfers", payload()));
  const saveDraft = () => save.run(async () => { await persist(); onDone(); });
  const saveAndSend = () =>
    save.run(async () => {
      const saved = await persist();
      await api.post(`/inventory/transfers/${saved.id}/dispatch`, { remark, keep_rest: keepRest });
      onDone();
    });
  const destroy = () =>
    remove.run(async () => {
      if (!doc || !window.confirm(t("Delete this transfer? Its quantities go back to where they were."))) return;
      await api.delete(`/inventory/transfers/${doc.id}`);
      onDone();
    });

  const formId = "transfer-form";
  return (
    <Drawer
      open
      large
      wide
      onClose={onDone}
      title={amend ? `${t("Edit")} ${doc!.number}` : doc ? t("Transfer request") : t("New transfer")}
      footer={
        <div className="flex items-center gap-2">
          {doc && can("inventory.transfer.delete") ? <Button variant="danger" pending={remove.pending} onClick={destroy}>{t("Delete")}</Button> : null}
          <span className="flex-1" />
          <Button variant="secondary" onClick={onDone}>{t("Cancel")}</Button>
          <Button variant={amend || !maySend ? "primary" : "secondary"} type="submit" form={formId} pending={save.pending}>{amend ? t("Save changes") : maySend ? t("Save draft") : <><Send aria-hidden className="size-4" />{t("Send request")}</>}</Button>
          {!amend && maySend ? (
            <Button pending={save.pending} disabled={short && !remark.trim()} onClick={saveAndSend}>
              <Send aria-hidden className="size-4" />
              {t("Send")}
            </Button>
          ) : null}
        </div>
      }
    >
      <form id={formId} onSubmit={onSubmit(saveDraft)} className="profile-section flex flex-col gap-5 pb-6">
        <ErrorBanner error={save.error ?? remove.error} />
        {doc?.rest_of_number ? (
          <p className="rounded-xl border border-line bg-surface-muted/50 px-4 py-3 text-sm">{t("The rest of")} <strong className="font-mono">{doc.rest_of_number}</strong>: {t("what the store could not send then.")}</p>
        ) : null}
        {!amend && !maySend && sending ? (
          <p className="rounded-xl border border-accent/25 bg-accent-soft/60 px-4 py-3 text-sm text-ink">
            <strong>{name(sending)}</strong> {t("releases these goods itself: your transfer is sent to it as a request, and it shows as Requested until the store sends it.")}
          </p>
        ) : null}
        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
          <SelectField label={t("From warehouse")} value={sourceValue} onChange={(e) => setSource(e.target.value)} error={save.field("from_warehouse")}>
            {warehouses.map((item) => <option key={item.id} value={item.id}>{name(item)}</option>)}
          </SelectField>
          <SelectField label={t("To warehouse")} value={target} onChange={(e) => setTarget(e.target.value)} error={save.field("to_warehouse")}>
            <option value="">—</option>
            {warehouses.filter((item) => String(item.id) !== sourceValue && item.warehouse_type !== "transit").map((item) => <option key={item.id} value={item.id}>{name(item)}</option>)}
          </SelectField>
          <TextField label={t("Date")} type="date" required value={date} onChange={(e) => setDate(e.target.value)} error={save.field("date")} />
          <div className="sm:col-span-2">
            <TextAreaField label={t("Note")} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>

        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold">{t("Lines")}</h3>
              <p className="text-sm text-ink-soft">{t("If the store has less than you send, it still goes and the store shows minus.")}</p>
            </div>
            <span className="flex flex-wrap gap-2">
              {can("inventory.transfer.create") ? (
                <Button variant="secondary" disabled={!sourceValue} onClick={() => setAddingProduct(true)}>
                  <PackagePlus aria-hidden className="size-4" />
                  {t("Product not in the catalogue")}
                </Button>
              ) : null}
              <Button variant="secondary" onClick={() => setLines([...lines, newLine()])}>
                <Plus aria-hidden className="size-4" />
                {t("Add line")}
              </Button>
            </span>
          </div>
          <div className="overflow-visible rounded-xl border border-line">
            <table className="w-full table-fixed text-sm">
              <colgroup><col className={answering ? "w-[56%]" : "w-[70%]"} />{answering ? <col className="w-[16%]" /> : null}<col /><col className="w-12" /></colgroup>
              <thead className="border-b border-line bg-surface-muted/60 text-xs tracking-wide text-ink-soft uppercase">
                <tr>
                  <th scope="col" className="px-3 py-2.5 text-start font-medium">{t("Product")}</th>
                  {answering ? <th scope="col" className="px-3 py-2.5 text-end font-medium">{t("Requested")}</th> : null}
                  <th scope="col" className="px-3 py-2.5 text-end font-medium">{t(answering ? "Send" : "Quantity")}</th>
                  <th scope="col" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {newestFirst(lines, !answering).map(({ line, index }) => (
                  <tr key={index}>
                    <td className="px-2 py-2">
                      {line.productId && !line.product ? (
                        <div className="flex items-center justify-between gap-2 rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-sm">
                          <span className="truncate">{line.label}</span>
                          <button type="button" className="text-xs text-ink-soft hover:text-ink" onClick={() => setLine(index, { productId: null, label: "" })}>{t("Change")}</button>
                        </div>
                      ) : (
                        <ProductPicker label="" warehouse={sourceValue} value={line.product} onChange={(product) => setLine(index, { product, productId: product?.id ?? null, label: product ? `${product.sku} · ${product.name}` : "" })} />
                      )}
                      <StockHint product={line.productId} warehouse={sourceValue} wanted={line.quantity} />
                    </td>
                    {answering ? <td className="px-3 py-2 text-end font-semibold tabular-nums">{line.requested != null ? qty(line.requested) : "—"}</td> : null}
                    <td className="px-2 py-2">
                      <input aria-label={`${t("Quantity")} ${index + 1}`} inputMode="decimal" value={line.quantity} onChange={(e) => setLine(index, { quantity: e.target.value })} className={`${LINE_INPUT} text-end tabular-nums ${shortLines.includes(line) ? "border-warning bg-warning-soft/40" : ""}`} />
                    </td>
                    <td className="px-1 py-2 text-center">
                      <IconButton label={t("Remove line")} disabled={lines.length <= 1} onClick={() => setLines(lines.filter((_, i) => i !== index))}>
                        <Trash2 aria-hidden className="size-4" />
                      </IconButton>
                      <LineNumber index={index} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {save.field("lines") ? <p className="text-sm text-danger">{save.field("lines")}</p> : null}
          {answering ? (
            <div className={`flex flex-col gap-2 rounded-xl border px-4 py-3 ${short ? "border-warning/50 bg-warning-soft/40" : "border-line bg-surface-muted/40"}`}>
              <p className="text-sm">
                {short ? (
                  <><strong className="text-warning">{t("Fewer than requested.")}</strong> {t("Write the reason before sending — the showroom sees it next to what it asked for.")}</>
                ) : (
                  t("Sending what was requested. Change a quantity if the store can't give all of it.")
                )}
              </p>
              <TextAreaField label={t("Remark")} required={short} value={remark} onChange={(e) => setRemark(e.target.value)} placeholder={t("e.g. only 70 in stock, the rest next week")} error={save.field("remark")} />
              {short ? (
                <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                  <input type="checkbox" checked={keepRest} onChange={(e) => setKeepRest(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]" />
                  <span>
                    <span className="font-semibold">{t("Keep the rest as a request")}</span>
                    <span className="block text-xs text-ink-soft">{t("What is not sent now stays in the list as Requested, so the store sends it when the stock comes. Untick if it will not be sent.")}</span>
                  </span>
                </label>
              ) : null}
            </div>
          ) : null}
        </section>
        <AttachmentsField files={files} resource="inventory.transfer" />
      </form>
      {addingProduct ? (
        <ManualProduct
          warehouseId={sourceValue}
          warehouseName={name(warehouses.find((item) => String(item.id) === sourceValue) ?? { name: "", name_ar: "" })}
          onClose={() => setAddingProduct(false)}
          onAdded={(line) => {
            // Fill the first empty line, otherwise add one.
            const empty = lines.findLastIndex((item) => !item.productId);
            setLines(empty >= 0 ? lines.map((item, i) => (i === empty ? line : item)) : [...lines, line]);
            setAddingProduct(false);
          }}
        />
      ) : null}
    </Drawer>
  );
}

/** A sent transfer: shows progress and lets the receiving side book quantities in. */
function Viewer({ doc, onDone }: { doc: Transfer; onDone: () => void }) {
  const { can, locale, t } = useWorkspace();
  const receivable = doc.status === "in_transit" || doc.status === "partial";
  const [date, setDate] = useState(today());
  const [received, setReceived] = useState<Record<number, string>>(() =>
    Object.fromEntries(doc.lines.map((line) => [line.id!, receivable ? qty(String(Number(line.quantity) - Number(line.received_quantity ?? 0))) : ""])),
  );
  const [ignoreMinus, setIgnoreMinus] = useState(false);
  const action = useAction();
  const receive = () =>
    action.run(async () => {
      await api.post(`/inventory/transfers/${doc.id}/receive`, { date, quantities: received, ignore_minus: ignoreMinus });
      onDone();
    });
  const canReceive = receivable && can("inventory.transfer.receive");
  const requested = doc.lines.some((line) => line.requested_quantity != null);

  return (
    <Drawer open large wide onClose={onDone} title={doc.number} action={<DocStatus status={doc.status} draft="Requested" />}>
      <div className="profile-section flex flex-col gap-6 pb-6">
        <Facts items={[[t("Date"), formatDate(doc.date, locale)], [t("From"), doc.from_warehouse_name], [t("To"), doc.to_warehouse_name], [t("Received"), doc.received_at ? formatDate(doc.received_at, locale) : "—"]]} />
        {doc.note ? <p className="text-[15px]">{doc.note}</p> : null}
        {doc.rest_of_number ? (
          <p className="rounded-xl border border-line bg-surface-muted/50 px-4 py-3 text-sm">{t("The rest of")} <strong className="font-mono">{doc.rest_of_number}</strong>: {t("what the store could not send then.")}</p>
        ) : null}
        {doc.rests?.length ? (
          <p className="rounded-xl border border-accent/25 bg-accent-soft/50 px-4 py-3 text-sm">
            {doc.rests.some((rest) => rest.status === "draft") ? t("The rest is still requested from") : t("The rest was sent later by")} <strong>{doc.from_warehouse_name}</strong>{doc.rests.some((rest) => rest.number) ? ` (${doc.rests.map((rest) => rest.number).filter(Boolean).join(", ")})` : ""}.
          </p>
        ) : null}
        {doc.dispatch_note ? (
          <div className="rounded-xl border border-warning/40 bg-warning-soft/40 px-4 py-3">
            <p className="text-xs font-semibold tracking-wide text-warning uppercase">{t("Remark from")} {doc.from_warehouse_name}</p>
            <p className="mt-1 text-[15px] whitespace-pre-line">{doc.dispatch_note}</p>
          </div>
        ) : null}
        <div className="overflow-hidden rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead className="border-b border-line bg-surface-muted/60 text-xs tracking-wide text-ink-soft uppercase">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-start font-medium">{t("Product")}</th>
                {requested ? <th scope="col" className="px-4 py-2.5 text-end font-medium">{t("Requested")}</th> : null}
                <th scope="col" className="px-4 py-2.5 text-end font-medium">{t(doc.status === "draft" ? "Quantity" : "Sent")}</th>
                <th scope="col" className="px-4 py-2.5 text-end font-medium">{t("Received")}</th>
                {canReceive ? <th scope="col" className="px-4 py-2.5 text-end font-medium">{t("Receive now")}</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {doc.lines.map((line) => {
                const remaining = Number(line.quantity) - Number(line.received_quantity ?? 0);
                return (
                  <tr key={line.id}>
                    <td className="px-4 py-2.5"><span className="font-mono text-xs text-ink-soft">{line.sku}</span> <span className="font-medium">{line.product_name}</span></td>
                    {requested ? <td className="px-4 py-2.5 text-end tabular-nums">{line.requested_quantity != null ? `${qty(line.requested_quantity)} ${line.uom ?? ""}` : "—"}</td> : null}
                    <td className={`px-4 py-2.5 text-end tabular-nums ${line.requested_quantity != null && Number(line.quantity) < Number(line.requested_quantity) ? "font-semibold text-warning" : ""}`}>{qty(line.quantity)} {line.uom}</td>
                    <td className="px-4 py-2.5 text-end tabular-nums">{qty(line.received_quantity ?? "0")}</td>
                    {canReceive ? (
                      <td className="px-4 py-2.5 text-end">
                        <input aria-label={`${t("Receive now")} ${line.sku}`} inputMode="decimal" disabled={remaining <= 0} value={received[line.id!] ?? ""} onChange={(e) => setReceived({ ...received, [line.id!]: e.target.value })} className={`${LINE_INPUT} w-28 text-end tabular-nums`} />
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {canReceive ? (
          <section className="border-t border-line pt-6">
            <h3 className="text-base font-bold">{t("Receive")}</h3>
            <p className="mt-1 text-sm text-ink-soft">Enter what arrived. Anything not yet received stays in transit; you can receive the rest later.</p>
            <div className="mt-3"><ErrorBanner error={action.error} /></div>
            <div className="mt-3"><label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line-strong bg-surface-muted/40 px-3 py-2.5 text-sm">
            <input type="checkbox" checked={ignoreMinus} onChange={(e) => setIgnoreMinus(e.target.checked)} className="mt-0.5 size-4 shrink-0" />
            <span><span className="font-semibold">{t("Don't take off the minus quantity")}</span><span className="block text-xs text-ink-soft">{t("A product that shows minus in the store starts from zero: minus 2, add 10, shows 10 (not 8).")}</span></span>
          </label></div>
            <div className="mt-3 flex items-end gap-3">
              <div className="w-48"><TextField label={t("Date")} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
              <Button pending={action.pending} onClick={receive}>
                <PackageCheck aria-hidden className="size-4" />
                {t("Receive")}
              </Button>
            </div>
          </section>
        ) : null}
        <Attachments path="/inventory/transfers" id={doc.id} resource="inventory.transfer" />
      </div>
    </Drawer>
  );
}

export default function TransfersPage() {
  const { can, locale, t } = useWorkspace();
  const [editing, setEditing] = useState<number | null>(null);
  const remove = useAction();
  const destroy = (row: Transfer, reload: () => void) =>
    remove.run(async () => {
      if (!window.confirm(`${row.number || t("Draft")}: ${t("Delete this transfer? Its quantities go back to where they were.")}`)) return;
      await api.delete(`/inventory/transfers/${row.id}`);
      reload();
    });
  return (
    <>
      <ErrorBanner error={remove.error} />
      <DocumentList<Transfer>
        title="Transfers"
        description="Move stock between warehouses: Send takes it out and shows it in transit; Receive books it in at the destination, in full or in parts."
        endpoint="/inventory/transfers"
        createPermission="inventory.transfer.create"
        newLabel="New transfer"
        extraFilters={<ImportTransfer />}
        statuses={[["draft", "Requested"], ["in_transit", "In transit"], ["partial", "Partly received"], ["received", "Received"]]}
        columns={[
          { label: "Date", render: (row) => <span className="tabular-nums">{formatDate(row.date, locale)}</span> },
          { label: "Number", render: (row) => (row.number ? <span className="font-mono text-xs">{row.number}</span> : row.rest_of_number ? <span className="text-xs text-ink-soft">{t("The rest of")} <span className="font-mono">{row.rest_of_number}</span></span> : <span className="font-mono text-xs">—</span>) },
          {
            label: "Route",
            render: (row) => (
              <span className="inline-flex items-center gap-2">
                {row.from_warehouse_name}
                <ArrowRight aria-hidden className="size-4 text-ink-soft rtl:-scale-x-100" />
                {row.to_warehouse_name}
              </span>
            ),
          },
          { label: "Lines", render: (row) => row.lines.length, align: "end" },
          { label: "Status", render: (row) => <DocStatus status={row.status} draft="Requested" /> },
        ]}
        rowActions={(row, { open, reload }) => (
          <Menu label={t("Action")} align="end" ariaLabel={`${t("Action")} ${row.number}`} className="h-8 px-3 text-[13px]">
            <MenuItem onClick={() => { setEditing(null); open(); }}>{t("View")}</MenuItem>
            {can("inventory.transfer.update") ? <MenuItem onClick={() => { setEditing(row.id); open(); }}>{t("Edit")}</MenuItem> : null}
            {can("inventory.transfer.delete") ? <><MenuDivider /><MenuItem onClick={() => destroy(row, reload)}><span className="text-danger">{t("Delete")}</span></MenuItem></> : null}
          </Menu>
        )}
        renderOpen={(open, done) => {
          const close = () => { setEditing(null); done(); };
          return open === "new" ? <Editor onDone={close} /> : open.status === "draft" || editing === open.id ? <Editor key={`edit-${open.id}`} doc={open} onDone={close} /> : <Viewer key={open.id} doc={open} onDone={close} />;
        }}
      />
    </>
  );
}
