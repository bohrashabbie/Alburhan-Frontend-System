"use client";

import { Eye, FileCheck, FileSpreadsheet, Send, Snowflake, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useContext, useState } from "react";

import { CustomerPicker } from "@/components/customer-picker";
import { DocumentList, Facts } from "@/components/document-list";
import { type LineDraft, SalesLinesEditor, SalesLinesView, fromSalesLines, newLine, toPayload, useSalesDefaults } from "@/components/sales-lines";
import { PrintLink } from "@/components/print-link";
import { Badge, Button, Drawer, ErrorBanner, SelectField, TextAreaField, TextField } from "@/components/ui";
import { api, downloadFile, idOrNull, withQuery } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { onSubmit, useAction, useResource } from "@/lib/hooks";
import { decimalsOf, formatAmount } from "@/lib/money";
import { SalesStatus, today } from "@/lib/sales";
import type { Currency, Customer, Page, Quotation, Warehouse } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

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
  const [lines, setLines] = useState<LineDraft[]>(doc?.lines.length ? fromSalesLines(doc.lines) : [newLine(defaultTax)]);
  const save = useAction();
  const remove = useAction();

  const payload = () => ({
    company: company.id, branch: idOrNull(branchId), customer: customerId, date, valid_until: validUntil || null,
    currency, reference, notes, price_list: priceList?.id ?? null, lines: toPayload(lines),
    is_proforma: doc ? doc.is_proforma : proforma,
  });
  const persist = async () => (doc ? api.patch<Quotation>(`/sales/quotations/${doc.id}`, payload()) : api.post<Quotation>("/sales/quotations", payload()));
  const saveDraft = () => save.run(async () => { await persist(); onDone(); });
  // Preview: the quotation is saved as a draft and its sheet opens in a new tab to look over.
  // The tab is opened before saving, or the browser would block it as a pop-up.
  const preview = () => {
    const tab = window.open("", "_blank");
    return save.run(async () => {
      try {
        const saved = await persist();
        if (tab) tab.location.href = `/print/quotation/${saved.id}?preview=1`;
        onDone();
      } catch (error) {
        tab?.close();
        throw error;
      }
    });
  };
  const saveAndSend = () =>
    save.run(async () => {
      const saved = await persist();
      await api.post(`/sales/quotations/${saved.id}/send`);
      onDone();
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
      title={doc ? t("Draft quotation") : t("New quotation")}
      footer={
        <div className="flex items-center gap-2">
          {doc && can("sales.quotation.delete") ? <Button variant="danger" pending={remove.pending} onClick={destroy}>{t("Delete")}</Button> : null}
          {doc ? <DownloadQuotation doc={doc} /> : null}
          <span className="flex-1" />
          <Button variant="secondary" onClick={onDone}>{t("Cancel")}</Button>
          <Button variant="secondary" pending={save.pending} onClick={preview}><Eye aria-hidden className="size-4" />{t("Preview")}</Button>
          <Button variant="secondary" type="submit" form={formId} pending={save.pending}>{t("Save draft")}</Button>
          <Button pending={save.pending} onClick={saveAndSend}>
            <Send aria-hidden className="size-4" />
            {t("Send")}
          </Button>
        </div>
      }
    >
      <form id={formId} onSubmit={onSubmit(saveDraft)} className="profile-section flex flex-col gap-5 pb-6">
        <ErrorBanner error={save.error ?? remove.error} />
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
        <SalesLinesEditor lines={lines} onChange={setLines} currency={currency} priceListId={priceList?.id ?? null} defaultTax={defaultTax} defaultDiscount={groupDiscount} error={save.field("lines")} />
      </form>
    </Drawer>
  );
}

function Viewer({ doc, onDone }: { doc: Quotation; onDone: () => void }) {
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
          {["draft", "sent", "accepted"].includes(doc.status) && can("sales.quotation.update") ? (
            <Button variant="ghost" pending={action.pending} onClick={cancel}>
              <XCircle aria-hidden className="size-4" />
              {t("Cancel quotation")}
            </Button>
          ) : null}
          {convertible && can("sales.invoice.create") ? (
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

export function QuotationsScreen({ proforma = false }: { proforma?: boolean }) {
  const { locale, t } = useWorkspace();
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
        { label: "Date", render: (row) => <span className="tabular-nums">{formatDate(row.date, locale)}</span> },
        { label: "Number", render: (row) => <span className="font-mono text-xs">{row.number || "—"}</span> },
        { label: "Customer", render: (row) => <span className="font-medium">{row.customer_name}</span> },
        { label: "Branch", render: (row) => row.branch_name },
        { label: "Total", render: (row) => `${formatAmount(row.total, decimalsOf(row.currency))} ${row.currency}`, align: "end" },
        { label: "Status", render: (row) => <span className="inline-flex items-center gap-1.5"><SalesStatus status={row.status} />{row.frozen_warehouse ? <Badge tone="warning">{t("Stock held")}</Badge> : null}</span> },
      ]}
      renderOpen={(open, close) =>
        open === "new" ? <Editor onDone={close} /> : open.status === "draft" ? <Editor key={open.id} doc={open} onDone={close} /> : <Viewer key={open.id} doc={open} onDone={close} />
      }
    />
    </Proforma.Provider>
  );
}
