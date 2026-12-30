"use client";

import { Eye, FileCheck, FileSpreadsheet, FileText, Pencil, Printer, Send, Snowflake, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useContext, useState } from "react";

import { CustomerPicker } from "@/components/customer-picker";
import { DateAndTime, DocumentList, Facts } from "@/components/document-list";
import { type LineDraft, SalesLinesEditor, SalesLinesView, fromSalesLines, missing, newLine, toPayload, useSalesDefaults } from "@/components/sales-lines";
import { LegacyDetails } from "@/components/previous-system";
import { QuotationPhotosField, QuotationPhotosView, useQuotationPhotos } from "@/components/quotation-photos";
import { ManualProduct } from "@/components/manual-product";
import { PrintLink } from "@/components/print-link";
import { ReserveField, useReserve } from "@/components/reserve-stock";
import { Badge, Button, Drawer, ErrorBanner, Menu, MenuItem, SelectField, TextAreaField, TextField } from "@/components/ui";
import { api, downloadFile, idOrNull, withQuery } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { onSubmit, useAction, useResource } from "@/lib/hooks";
import { decimalsOf, formatAmount } from "@/lib/money";
import { SalesStatus, today } from "@/lib/sales";
import type { Currency, Customer, LegacyDocument, Page, Quotation, Warehouse } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

/** Those who write invoices, and the shops, who may only turn a quotation into one. */
const mayConvert = (can: (code: string) => boolean) => can("sales.invoice.create") || can("sales.quotation.convert");

/** The quotation as an Excel file in Al-Burhan's own quotation layout (photos, specs, terms). */
function DownloadQuotation({ doc }: { doc: Quotation }) {
  const { t } = useWorkspace();
  const action = useAction();
  const file = `${(doc.number || `draft-quotation-${doc.id}`).replaceAll("/", "-")}.xlsx`;
  return (
    <span className="inline-flex flex-col items-end">
      <button type="button" disabled={action.pending} onClick={() => action.run(() => downloadFile(`/sales/quotations/${doc.id}/xlsx`, file))} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3.5 text-sm font-medium text-ink hover:bg-surface-muted disabled:opacity-60">
        <FileSpreadsheet aria-hidden className="size-4" />
        {action.pending ? t("Preparing…") : t("Download Excel")}
      </button>
      {action.error ? <span className="mt-1 text-xs text-danger">{action.error.message}</span> : null}
    </span>
  );
}

/** True on the pro-forma ("dummy invoice") list: new documents are saved as pro-forma. */
const Proforma = createContext(false);

function Editor({ doc, onDone }: { doc?: Quotation; onDone: () => void }) {
  const proforma = useContext(Proforma);
  const { company, branch, branches, can, name, t } = useWorkspace();
  const router = useRouter();
  const currencies = useResource<Page<Currency>>("/organization/currencies?page_size=500&is_active=true");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [customerId, setCustomerId] = useState<number | null>(doc?.customer ?? null);
  const [branchId, setBranchId] = useState(doc ? String(doc.branch) : branch ? String(branch.id) : branches[0] ? String(branches[0].id) : "");
  const [date, setDate] = useState(doc?.date ?? today());
  const [validUntil, setValidUntil] = useState(doc?.valid_until ?? "");
  const [currency, setCurrency] = useState(doc?.currency ?? company.currency);
  const [reference, setReference] = useState(doc?.reference ?? "");
  const [notes, setNotes] = useState(doc?.notes ?? "");
  const { settings, priceList } = useSalesDefaults(customer?.price_list);
  const groupDiscount = customer?.group_discount_percent ? String(Number(customer.group_discount_percent)) : "0";
  const defaultTax = settings ? String(Number(settings.default_tax_rate)) : "0";
  const [lines, setLines] = useState<LineDraft[]>(doc?.lines.length ? fromSalesLines(doc.lines, Boolean(doc.frozen_warehouse)) : [newLine(defaultTax)]);
  const [addingOutside, setAddingOutside] = useState(false);
  const save = useAction();
  const remove = useAction();
  const reserve = useReserve({ permission: "sales.quotation.freeze", held: doc?.frozen_warehouse });
  // For the engineers (and the office): the store of each line.
  const engineer = can("sales.quotation.freeze") && !(doc ? doc.is_proforma : proforma);
  const photos = useQuotationPhotos(doc?.photos ?? []);

  const payload = () => ({
    company: company.id, branch: idOrNull(branchId), customer: customerId, date, valid_until: validUntil || null,
    currency, reference, notes, price_list: priceList?.id ?? null, lines: toPayload(lines),
    is_proforma: doc ? doc.is_proforma : proforma, ...reserve.payload,
  });
  // Once previewed, the quotation is saved: saving again changes that one instead of adding another.
  const [previewed, setPreviewed] = useState<Quotation | null>(null);
  const saved = doc ?? previewed;
  // A draft may start with its reference photos alone; the products are chosen later.
  const persist = async (photosOnly = false) => {
    const problem = missing(customerId, photosOnly && photos.count ? [{ productId: 1 }] : lines);
    if (problem) throw problem;
    const quotation = saved ? await api.patch<Quotation>(`/sales/quotations/${saved.id}`, payload()) : await api.post<Quotation>("/sales/quotations", payload());
    if (!doc) setPreviewed(quotation); // saved: if a photo fails, saving again adds no second one
    await photos.apply(quotation.id);
    return quotation;
  };
  const saveDraft = () => save.run(async () => { await persist(!doc || doc.status === "draft"); onDone(); });
  // Preview: the quotation is saved as a draft and its sheet opens in a new tab to look over;
  // the form stays open here, so nothing seems lost if the tab is blocked or closed.
  // The tab is opened before saving, or the browser would block it as a pop-up.
  const preview = () => {
    const problem = missing(customerId, lines);
    const tab = problem ? null : window.open("", "_blank");
    return save.run(async () => {
      try {
        const quotation = await persist();
        if (tab) tab.location.href = `/print/quotation/${quotation.id}?preview=1`;
      } catch (error) {
        tab?.close();
        throw error;
      }
    });
  };
  const saveAndSend = () =>
    save.run(async () => {
      const quotation = await persist();
      await api.post(`/sales/quotations/${quotation.id}/send`);
      onDone();
    });
  const saveAndConvert = () =>
    save.run(async () => {
      // Held stock locks the quotation for those who can't release it: it is converted as it stands.
      const quotation = doc?.frozen_warehouse && !can("sales.quotation.freeze") ? doc : await persist();
      const invoice = await api.post<{ id: number }>(`/sales/quotations/${quotation.id}/convert`);
      onDone();
      router.push(`/sales/invoices?open=${invoice.id}`);
    });
  const destroy = () =>
    remove.run(async () => {
      if (!doc || !window.confirm("Delete this draft quotation?")) return;
      await api.delete(`/sales/quotations/${doc.id}`);
      onDone();
    });

  const formId = "quotation-form";
  return (
    <Drawer
      open
      large
      wide
      onClose={onDone}
      title={doc && doc.status !== "draft" ? `${t("Edit")} ${doc.number}` : doc ? t("Draft quotation") : t("New quotation")}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {doc && doc.status === "draft" && can("sales.quotation.delete") ? <Button variant="danger" pending={remove.pending} onClick={destroy}>{t("Delete")}</Button> : null}
          {doc ? <DownloadQuotation doc={doc} /> : null}
          <span className="flex-1" />
          <Button variant="secondary" onClick={onDone}>{t("Cancel")}</Button>
          <Button variant="secondary" pending={save.pending} onClick={preview}><Eye aria-hidden className="size-4" />{t("Preview")}</Button>
          {doc && !doc.invoice && mayConvert(can) ? <Button variant="secondary" pending={save.pending} onClick={saveAndConvert}><FileCheck aria-hidden className="size-4" />{t("Convert to invoice")}</Button> : null}
          {doc && doc.status !== "draft" ? <Button type="submit" form={formId} pending={save.pending}>{t("Save changes")}</Button> : (
            <>
              <Button variant="secondary" type="submit" form={formId} pending={save.pending}>{t("Save draft")}</Button>
              <Button pending={save.pending} onClick={saveAndSend}>
                <Send aria-hidden className="size-4" />
                {t("Send")}
              </Button>
            </>
          )}
        </div>
      }
    >
      <form id={formId} onSubmit={onSubmit(saveDraft)} className="profile-section flex flex-col gap-5 pb-6">
        <ErrorBanner error={save.error ?? remove.error} />
        {previewed ? (
          <p className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-success-soft px-4 py-3 text-sm text-ink">
            <span><strong>{t("Saved.")}</strong> {t("You can go on changing it here, or find it in the quotation list.")}</span>
            <a href={`/print/quotation/${previewed.id}?preview=1`} target="_blank" rel="noopener" className="font-semibold text-link hover:underline">{t("Open preview")}</a>
          </p>
        ) : null}
        {can("sales.quotation.update") ? <QuotationPhotosField photos={photos} /> : null}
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
          </div>
          <SelectField label={t("Branch")} value={branchId} onChange={(e) => setBranchId(e.target.value)} error={save.field("branch")}>
            {branches.map((item) => <option key={item.id} value={item.id}>{name(item)}</option>)}
          </SelectField>
          <TextField label={t("Date")} type="date" required value={date} onChange={(e) => setDate(e.target.value)} error={save.field("date")} />
          <TextField label={t("Valid until")} type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} hint={`Empty = ${settings?.quotation_valid_days ?? 30} days from the date.`} />
          <SelectField label={t("Currency")} value={currency} onChange={(e) => setCurrency(e.target.value)} error={save.field("exchange_rate")}>
            {(currencies.data?.results ?? []).map((item) => <option key={item.code} value={item.code}>{item.code} · {name(item)}</option>)}
          </SelectField>
          <TextField label={t("Reference")} value={reference} onChange={(e) => setReference(e.target.value)} hint="Customer enquiry or site name" />
          <TextField label={t("Price list")} value={priceList ? name(priceList) : "—"} disabled hint="From the customer, or the company default." />
          <div className="sm:col-span-2"><TextAreaField label={t("Notes")} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
        <SalesLinesEditor onOutside={() => setAddingOutside(true)} stores={engineer} lines={lines} onChange={setLines} currency={currency} priceListId={priceList?.id ?? null} warehouse={reserve.payload.reserve_at} defaultTax={defaultTax} defaultDiscount={groupDiscount} error={save.field("lines")} />
        <ReserveField reserve={reserve} lineStores={lines.some((line) => line.warehouse)} error={save.field("reserve_at")} />
      </form>
      {addingOutside ? (
        <ManualProduct
          quoting
          endpoint="/sales/quotations/outside-product"
          addLabel="Add to quotation"
          onClose={() => setAddingOutside(false)}
          onAdded={(added) => {
            // Fills the first empty line, otherwise adds one.
            const line = { ...newLine(defaultTax, groupDiscount), productId: added.productId, label: added.label, quantity: added.quantity || "1", unit_price: added.price ?? "" };
            setLines((current) => {
              const empty = current.findLastIndex((item) => !item.productId);
              return empty >= 0 ? current.map((item, index) => (index === empty ? line : item)) : [...current, line];
            });
            setAddingOutside(false);
          }}
        />
      ) : null}
    </Drawer>
  );
}

/** A quotation books nothing, so it is corrected until it is invoiced or cancelled.
 * A quotation with reserved stock is changed only by someone who may reserve: its goods are reserved again as they now are. */
const editable = (doc: { status: string; frozen_warehouse?: number | null }, can: (code: string) => boolean) =>
  ["draft", "sent", "accepted"].includes(doc.status) && (!doc.frozen_warehouse || can("sales.quotation.freeze"));

function Viewer({ doc, onDone, onEdit }: { doc: Quotation; onDone: () => void; onEdit?: () => void }) {
  const { can, locale, t } = useWorkspace();
  const router = useRouter();
  const action = useAction();
  const decimals = decimalsOf(doc.currency);
  const convertible = ["draft", "sent", "accepted"].includes(doc.status) && !doc.invoice;
  const open = ["draft", "sent", "accepted"].includes(doc.status);
  const warehouses = useResource<Page<Warehouse>>(open && !doc.frozen_warehouse && can("sales.quotation.freeze") ? withQuery("/organization/warehouses", { company: doc.company, is_active: "true", page_size: 100 }) : null);
  const [holdAt, setHoldAt] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const history = useResource<{ id: number; at: string; by: string; action: string; changes: { field: string; from: string; to: string }[] }[]>(showHistory ? `/sales/quotations/${doc.id}/history` : null);
  const freeze = () =>
    action.run(async () => {
      await api.post(`/sales/quotations/${doc.id}/freeze`, { warehouse: Number(holdAt) });
      onDone();
    });
  const unfreeze = () =>
    action.run(async () => {
      await api.post(`/sales/quotations/${doc.id}/unfreeze`);
      onDone();
    });

  const convert = () =>
    action.run(async () => {
      const invoice = await api.post<{ id: number }>(`/sales/quotations/${doc.id}/convert`);
      onDone();
      router.push(`/sales/invoices?open=${invoice.id}`);
    });
  const cancel = () =>
    action.run(async () => {
      if (!window.confirm("Cancel this quotation?")) return;
      await api.post(`/sales/quotations/${doc.id}/cancel`);
      onDone();
    });

  return (
    <Drawer open large wide onClose={onDone} title={doc.number} action={<span className="flex items-center gap-2"><PrintLink kind="quotation" id={doc.id} /><DownloadQuotation doc={doc} /><SalesStatus status={doc.status} /></span>}>
      <div className="profile-section flex flex-col gap-6 pb-6">
        <Facts items={[[t("Customer"), doc.customer_name], [t("Date"), formatDate(doc.date, locale)], [t("Valid until"), formatDate(doc.valid_until, locale)], [t("Branch"), doc.branch_name]]} />
        {doc.invoice_number ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-muted/40 px-4 py-3 text-sm">
            <span className="text-ink-soft">{t("Already turned into invoice")} <span className="font-mono text-ink">{doc.invoice_number}</span></span>
            <Button variant="secondary" className="h-9" onClick={() => { onDone(); router.push(`/sales/invoices?open=${doc.invoice}`); }}>{t("Open invoice")}</Button>
          </div>
        ) : null}
        {doc.frozen_warehouse ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-accent-soft px-4 py-3 text-sm">
            <span><Snowflake aria-hidden className="me-2 inline size-4 align-[-3px] text-link" />{t("Stock is held for this quotation at")} <span className="font-medium">{doc.frozen_warehouse_name}</span></span>
            {can("sales.quotation.freeze") ? <Button variant="secondary" className="h-9" pending={action.pending} onClick={unfreeze}>{t("Release stock")}</Button> : null}
          </div>
        ) : open && can("sales.quotation.freeze") ? (
          <div className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-surface-muted/40 px-4 py-3">
            <div className="min-w-[14rem] flex-1">
              <SelectField label={t("Hold stock for this customer at")} value={holdAt} onChange={(e) => setHoldAt(e.target.value)}>
                <option value="">—</option>
                {(warehouses.data?.results ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </SelectField>
            </div>
            <Button variant="secondary" disabled={!holdAt} pending={action.pending} onClick={freeze}><Snowflake aria-hidden className="size-4" />{t("Freeze stock")}</Button>
          </div>
        ) : null}
        {doc.notes ? <p className="text-[15px]">{doc.notes}</p> : null}
        <QuotationPhotosView photos={doc.photos} />
        <SalesLinesView lines={doc.lines} currency={doc.currency} />
        <p className="text-end text-lg font-semibold tabular-nums">{t("Grand total")}: {formatAmount(doc.total, decimals)} {doc.currency}</p>
        <details className="rounded-xl border border-line px-4 py-3 text-sm" onToggle={(e) => setShowHistory((e.target as HTMLDetailsElement).open)}>
          <summary className="cursor-pointer font-medium">{t("Revision history")}</summary>
          {!history.data ? <p className="mt-2 text-ink-soft">{t("Loading…")}</p> : history.data.length === 0 ? <p className="mt-2 text-ink-soft">{t("No changes recorded.")}</p> : (
            <ol className="mt-3 space-y-3">
              {history.data.map((entry) => (
                <li key={entry.id} className="border-s-2 border-line ps-3">
                  <p><span className="font-medium">{entry.by || t("System")}</span> <span className="text-ink-soft">· {t(entry.action)} · {new Date(entry.at).toLocaleString(locale === "ar" ? "ar-KW-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" })}</span></p>
                  {entry.action === "changed" ? (
                    <ul className="mt-1 space-y-0.5 text-ink-soft">
                      {entry.changes.slice(0, 8).map((change) => <li key={change.field}><span className="text-ink">{change.field.replaceAll("_", " ")}</span>: {change.from === "None" ? "—" : change.from} → {change.to === "None" ? "—" : change.to}</li>)}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ol>
          )}
        </details>
        <ErrorBanner error={action.error} />
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-5">
          {onEdit && editable(doc, can) && can("sales.quotation.update") ? (
            <Button variant="secondary" onClick={onEdit}>
              <Pencil aria-hidden className="size-4" />
              {t("Edit")}
            </Button>
          ) : null}
          {["draft", "sent", "accepted"].includes(doc.status) && can("sales.quotation.update") ? (
            <Button variant="ghost" pending={action.pending} onClick={cancel}>
              <XCircle aria-hidden className="size-4" />
              {t("Cancel quotation")}
            </Button>
          ) : null}
          {convertible && mayConvert(can) ? (
            <Button pending={action.pending} onClick={convert}>
              <FileCheck aria-hidden className="size-4" />
              {t("Convert to invoice")}
            </Button>
          ) : null}
        </div>
      </div>
    </Drawer>
  );
}

/** A row of the Dummy Invoice list: a dummy bill made here, or one of the previous system's
 * (`source: "old"`, a minus id). `reference` is the invoice it was made from. */
type DummyRow = Quotation & { source?: "new" | "old"; paid?: string | null; payment_status?: string | null; sale_status?: string; customer_phone?: string; amount_paid?: string; amount_due?: string; details?: LegacyDocument["details"] };
const MENU_ITEM = "flex items-center gap-2.5";

/**
 * Dummy Invoice, laid out as the previous system had it: date, reference (the invoice number),
 * showroom, customer, sale and payment status, grand total and paid, with Generate Invoice,
 * Generate Invoice (Ar) and View on every row. The previous system's dummy bills are in the
 * same list. A dummy bill is made from an invoice's Action menu ("Generate Dummy Bill").
 */
function DummyScreen() {
  const { can, locale, t } = useWorkspace();
  const [payment, setPayment] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const print = (row: DummyRow, arabic = false) =>
    window.open(row.source === "old" ? `/print/old/${-row.id}?src=dummy&n=${encodeURIComponent(row.number)}${arabic ? "&lang=ar" : ""}` : `/print/quotation/${row.id}${arabic ? "?lang=ar" : ""}`, "_blank", "noopener");
  const paid = (status?: string | null) => (status ? <Badge tone={/paid/i.test(status) ? "success" : "warning"}>{t(status)}</Badge> : <span className="text-ink-faint">—</span>);
  return (
    <Proforma.Provider value>
      <DocumentList<DummyRow>
        title="Dummy invoice"
        description="Dummy bills: they print like the invoice, under its number, and book no sale, stock or accounts. Make one from an invoice: Invoice list → Action → Generate Dummy Bill."
        endpoint="/sales/quotations/dummy"
        openEndpoint="/sales/quotations"
        createPermission="sales.quotation.create"
        newLabel="New dummy invoice"
        statuses={[]}
        showroomFilter
        query={{ payment_status: payment || undefined }}
        extraFilters={
          <SelectField label={t("Payment Status")} value={payment} onChange={(e) => setPayment(e.target.value)}>
            <option value="">{t("All")}</option>
            {["Paid", "Partial", "Due", "Pending"].map((status) => <option key={status} value={status}>{t(status)}</option>)}
          </SelectField>
        }
        columns={[
          { label: "Date", render: (row) => <span className="tabular-nums">{row.date ? formatDate(row.date, locale) : "—"}</span> },
          { label: "Reference", render: (row) => <span className="font-mono text-xs">{row.reference || row.number || "—"}</span> },
          { label: "Showroom", render: (row) => row.branch_name },
          { label: "Customer", render: (row) => <span><span className="block font-medium">{row.customer_name}</span>{row.customer_phone && row.customer_phone !== row.customer_name ? <span className="block text-xs text-ink-soft tabular-nums">{row.customer_phone}</span> : null}</span> },
          { label: "Sale Status", render: (row) => (row.source === "old" ? <Badge tone="success">{row.sale_status || t("Completed")}</Badge> : row.status === "draft" ? <Badge tone="neutral">{t("Draft")}</Badge> : <Badge tone="success">{t("Completed")}</Badge>) },
          { label: "Payment Status", render: (row) => paid(row.payment_status) },
          { label: "Grand Total", render: (row) => formatAmount(row.total, decimalsOf(row.currency)), align: "end" },
          { label: "Paid", render: (row) => (row.paid == null ? "—" : formatAmount(row.paid, decimalsOf(row.currency))), align: "end" },
        ]}
        rowActions={(row, { open }) => (
          <Menu label={t("Action")} align="end" ariaLabel={`${t("Action")} ${row.reference || row.number}`} className="h-8 px-3 text-[13px]">
            <MenuItem onClick={() => print(row)}><span className={MENU_ITEM}><FileText aria-hidden className="size-4" />{t("Generate Invoice")}</span></MenuItem>
            <MenuItem onClick={() => print(row, true)}><span className={MENU_ITEM}><FileText aria-hidden className="size-4" />{t("Generate Invoice (Ar)")}</span></MenuItem>
            <MenuItem onClick={() => { setEditing(null); open(); }}><span className={MENU_ITEM}><Eye aria-hidden className="size-4" />{t("View")}</span></MenuItem>
            {row.source !== "old" && editable(row, can) && can("sales.quotation.update") ? <MenuItem onClick={() => { setEditing(row.id); open(); }}><span className={MENU_ITEM}><Pencil aria-hidden className="size-4" />{t("Edit")}</span></MenuItem> : null}
          </Menu>
        )}
        renderOpen={(open, done) => {
          const close = () => { setEditing(null); done(); };
          return open === "new" ? <Editor onDone={close} /> : open.source === "old" ? (
            <LegacyDetails doc={{ id: -open.id, kind: "dummy_sale", number: open.number, date: open.date, party: open.customer_name, phone: open.customer_phone ?? "", warehouse: open.branch_name, status: open.sale_status ?? "", payment_status: open.payment_status ?? "", total: open.total, paid: open.amount_paid ?? null, due: open.amount_due ?? null, details: open.details ?? {} }} onClose={close} />
          ) : open.status === "draft" || (editing === open.id && editable(open, can)) ? <Editor key={open.id} doc={open} onDone={close} /> : <Viewer key={open.id} doc={open} onDone={close} onEdit={() => setEditing(open.id)} />;
        }}
      />
    </Proforma.Provider>
  );
}

export function QuotationsScreen({ proforma = false }: { proforma?: boolean }) {
  return proforma ? <DummyScreen /> : <QuotationList />;
}

function QuotationList() {
  const proforma = false;
  const { can, t } = useWorkspace();
  const [editing, setEditing] = useState<number | null>(null);
  return (
    <Proforma.Provider value={proforma}>
    <DocumentList<Quotation>
      title={proforma ? "Dummy invoice" : "Quotations"}
      description={proforma ? "A pro-forma invoice: it prints like an invoice for the customer, but books no sale, no stock and no accounts until you convert it." : "Prepare a quotation for a customer, send it, and turn it into an invoice with one click."}
      endpoint="/sales/quotations"
      query={{ is_proforma: proforma ? "true" : "false" }}
      createPermission="sales.quotation.create"
      newLabel={proforma ? "New dummy invoice" : "New quotation"}
      statuses={[["draft", "Draft"], ["sent", "Sent"], ["accepted", "Accepted"], ["invoiced", "Invoiced"], ["cancelled", "Cancelled"]]}
      columns={[
        { label: "Date", render: (row) => <DateAndTime date={row.date} at={row.created_at} /> },
        { label: "Number", render: (row) => <span className="font-mono text-xs">{row.number || "—"}</span> },
        { label: "Customer", render: (row) => <span className="font-medium">{row.customer_name}</span> },
        { label: "Branch", render: (row) => row.branch_name },
        { label: "Total", render: (row) => `${formatAmount(row.total, decimalsOf(row.currency))} ${row.currency}`, align: "end" },
        { label: "Status", render: (row) => <span className="inline-flex items-center gap-1.5"><SalesStatus status={row.status} />{row.frozen_warehouse ? <Badge tone="warning">{t("Stock held")}</Badge> : null}</span> },
      ]}
      rowActions={(row, { open }) => (
        <Menu label={t("Action")} align="end" ariaLabel={`${t("Action")} ${row.number || row.id}`} className="h-8 px-3 text-[13px]">
          <MenuItem onClick={() => { setEditing(null); open(); }}><span className={MENU_ITEM}><Eye aria-hidden className="size-4" />{t("View")}</span></MenuItem>
          {editable(row, can) && can("sales.quotation.update") ? <MenuItem onClick={() => { setEditing(row.id); open(); }}><span className={MENU_ITEM}><Pencil aria-hidden className="size-4" />{t("Edit")}</span></MenuItem> : null}
          <MenuItem onClick={() => window.open(`/print/quotation/${row.id}`, "_blank", "noopener")}><span className={MENU_ITEM}><Printer aria-hidden className="size-4" />{t("Print")}</span></MenuItem>
        </Menu>
      )}
      renderOpen={(open, done) => {
        const close = () => { setEditing(null); done(); };
        return open === "new" ? <Editor onDone={close} /> : open.status === "draft" || (editing === open.id && editable(open, can)) ? <Editor key={open.id} doc={open} onDone={close} /> : <Viewer key={open.id} doc={open} onDone={close} onEdit={() => setEditing(open.id)} />;
      }}
    />
    </Proforma.Provider>
  );
}
