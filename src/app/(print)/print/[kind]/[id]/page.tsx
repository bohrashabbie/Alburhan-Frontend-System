"use client";

import { Printer } from "lucide-react";
import { useParams, useSearchParams } from "next/navigation";
import { Fragment, type ReactNode, useEffect, useRef } from "react";

import { InvoiceSheet, type InvoiceView, PRINT_AR, uomAr } from "@/components/invoice-designs";
import { A4_PAGE, A4Sheet, DocTitle, type Firm, Letterhead, PALE, PrintFooter, ReceiptPaper } from "@/components/print-parts";
import { Button, ErrorBanner, Loading } from "@/components/ui";
import { withQuery } from "@/lib/api";
import { useResource } from "@/lib/hooks";
import { decimalsOf, formatAmount } from "@/lib/money";
import type { CreditNote, DeliveryLine, DeliveryNote, Invoice, Quotation, SalesLine } from "@/lib/types";
import { amountInWords } from "@/lib/words";
import { useWorkspace } from "@/lib/workspace";

/** One invoice format for every shop: the Al-Burhan maroon and gold sheet. */
const design = "maroon" as const;

/** `loose` is a delivery note written without an invoice. */
type Kind = "quotation" | "invoice" | "delivery" | "credit" | "loose";
const ENDPOINT: Record<Kind, string> = { quotation: "/sales/quotations", invoice: "/sales/invoices", delivery: "/sales/deliveries", loose: "/sales/loose-deliveries", credit: "/sales/credit-notes" };

type Line = SalesLine & { product_image?: string | null; category_name?: string | null };
type Doc = Quotation & Invoice & CreditNote & DeliveryNote & { prepared_by_name?: string | null; attention?: string; customer_phone?: string; branch_address?: string; branch_phone?: string; project?: number | null; project_name?: string | null };

const qty = (value: string | undefined) => String(Number(value ?? 0));
const stamp = (date: string, created?: string) => {
  if (!created) return date;
  const at = new Date(created);
  return `${date} ${at.toLocaleTimeString("en-GB", { hour12: false })}`;
};

/** Line sums the way the old prints showed them: gross (qty × price) and the discount off it. */
function sums(lines: Line[], decimals: number) {
  const round = (value: number) => Math.round(value * 10 ** decimals) / 10 ** decimals;
  const gross = lines.reduce((sum, line) => sum + round(Number(line.quantity) * Number(line.unit_price)), 0);
  const net = lines.reduce((sum, line) => sum + Number(line.net_amount ?? 0), 0);
  return { gross: round(gross), discount: round(Math.max(0, gross - net)) };
}

/** The page is called by the document's number, so a PDF is saved under it. */
function useTitle(number: string | undefined) {
  useEffect(() => {
    if (number) document.title = number;
  }, [number]);
}

/**
 * Prints in the layout Al-Burhan's staff and customers know from the previous system: the A4
 * invoice / quotation / return (letterhead, navy table, totals, amount in words, barcode), the
 * 80 mm receipt (?format=receipt), and the delivery note. The print dialog opens straight away;
 * "Save as PDF" there gives the PDF.
 */
export default function PrintDocument() {
  const { kind } = useParams<{ kind: string }>();
  return kind === "old" ? <PrintOld /> : kind === "olddn" ? <PrintOldDelivery /> : <PrintLive />;
}

type OldRow = { id: number; number: string; date: string | null; customer_name: string; customer_phone?: string; branch_name: string; total: string; amount_paid: string; amount_due: string; sale_status?: string; details?: Record<string, string | number | null | (string | number | null)[][]> };

/** An invoice of the previous system on the same A4 sheet as this system's invoices. */
function PrintOld() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const arabic = search.get("lang") === "ar";
  const L = (text: string) => (arabic ? (PRINT_AR[text] ?? text) : text);
  const { company } = useWorkspace();
  const found = useResource<{ results: OldRow[] }>(withQuery(search.get("src") === "dummy" ? "/sales/quotations/dummy" : "/sales/invoices/all", { company: company.id, search: search.get("n") ?? "", page_size: 100 }));
  const firm = useResource<Firm>(`/organization/companies/${company.id}`);
  const row = found.data?.results.find((item) => item.id === -Number(id));
  // Arabic print: each item's Arabic name, or its family's, looked up by the code on the line.
  const labels = (Array.isArray(row?.details?.lines) ? (row?.details?.lines as (string | number | null)[][]) : []).map((line) => String(line[0] ?? ""));
  const codes = labels.map((text) => text.split(" · ")[0].trim()).filter(Boolean);
  const names = useResource<Record<string, { name_ar: string; category_name_ar: string }>>(arabic && codes.length ? withQuery("/sales/invoices/arabic-names", { codes: codes.join(",") }) : null);
  const inArabic = (text: string) => {
    const [code, ...rest] = text.split(" · ");
    const found = names.data?.[code.trim()];
    const said = found?.name_ar || found?.category_name_ar;
    return said ? `${said} · ${rest.join(" · ") || code} · ${rest.length ? code : ""}`.replace(/ · $/, "") : text;
  };
  const ready = Boolean(row && (firm.data || firm.error) && (!arabic || !codes.length || names.data || names.error));
  useTitle(row?.number);
  const printed = useRef(false);
  useEffect(() => {
    if (!ready || printed.current) return;
    printed.current = true;
    const timer = window.setTimeout(() => window.print(), 900);
    return () => window.clearTimeout(timer);
  }, [ready]);
  if (found.error) return <div className="mx-auto max-w-3xl"><ErrorBanner error={found.error} /></div>;
  if (found.data && !row) return <div className="mx-auto max-w-3xl"><ErrorBanner error={{ message: "This invoice was not found." } as never} /></div>;
  if (!ready || !row) return <Loading />;
  const currency = company.currency;
  const decimals = decimalsOf(currency);
  const money = (value: string | number | null | undefined) => formatAmount(String(value ?? 0), decimals);
  const details = row.details ?? {};
  const lines = Array.isArray(details.lines) ? details.lines : [];
  const sum = lines.reduce((total, line) => total + Number(line[4] ?? 0), 0);
  const text = (key: string) => (typeof details[key] === "string" ? (details[key] as string) : "");
  const view: InvoiceView = {
    firm: firm.data ?? null,
    arabic,
    L,
    title: "Invoice",
    boxTitle: "Invoice",
    number: row.number,
    facts: [["Date", row.date ?? ""], ["Invoice Number", row.number], ...(row.branch_name ? ([["Warehouse", row.branch_name]] as [string, ReactNode][]) : [])],
    partyLabel: "Bill To",
    customerName: row.customer_name,
    customerPhone: row.customer_phone && row.customer_phone !== row.customer_name ? row.customer_phone : undefined,
    showPhotos: false,
    rows: lines.map((line, index) => ({
      key: index,
      name: arabic ? inArabic(String(line[0] ?? "")) : String(line[0] ?? ""),
      quantity: String(line[1] ?? ""),
      uom: arabic ? uomAr(String(line[2] ?? "")) : String(line[2] ?? ""),
      unitPrice: Number(line[1]) ? money(Number(line[4] ?? 0) / Number(line[1])) : "",
      gross: money(Number(line[4] ?? 0) + Number(line[3] ?? 0)),
      total: money(line[4] as string),
      discount: Number(line[3]) ? money(line[3] as string) : undefined,
    })),
    totals: [
      ["Total", money(sum)],
      ["Discount", money(details.order_discount as string)],
      ...(Number(details.shipping) ? ([["Shipping", money(details.shipping as string)]] as [string, string][]) : []),
      ["Grand Total", money(row.total)],
      ["Paid", money(row.amount_paid)],
      ["Due", money(row.amount_due)],
    ],
    grandTotal: money(row.total),
    amountDue: money(row.amount_due),
    currency: currency === "KWD" ? "KD" : currency,
    inWords: `${amountInWords(row.total, currency)} only`,
    notes: text("sale_note") || undefined,
  };
  return (
    <>
      <style>{`${A4_PAGE} @media print { body * { visibility: visible !important; } .no-print { display: none !important; } }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-end gap-3 px-4">
        <Button onClick={() => window.print()}><Printer aria-hidden className="size-4" />Print / Save as PDF</Button>
      </div>
      <InvoiceSheet design={design} view={view} />
    </>
  );
}

type OldNoteRow = { id: number; number: string; date: string | null; invoice_number: string; warehouse_name: string; customer_name: string; customer_phone: string; doc: { attention_to: string; project: string; notes: string; prepared_by_name: string; lines: { sku: string; product_name: string; quantity: string; uom: string }[] } };

/** A delivery note of the previous system, on the same sheet as this system's delivery notes. */
function PrintOldDelivery() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const { company } = useWorkspace();
  const found = useResource<{ results: OldNoteRow[] }>(withQuery("/sales/loose-deliveries/all", { company: company.id, search: search.get("n") ?? "", page_size: 100 }));
  const firm = useResource<Firm>(`/organization/companies/${company.id}`);
  const row = found.data?.results.find((item) => item.id === -Number(id));
  const ready = Boolean(row && (firm.data || firm.error));
  useTitle(row?.number);
  const printed = useRef(false);
  useEffect(() => {
    if (!ready || printed.current) return;
    printed.current = true;
    const timer = window.setTimeout(() => window.print(), 900);
    return () => window.clearTimeout(timer);
  }, [ready]);
  if (found.error) return <div className="mx-auto max-w-3xl"><ErrorBanner error={found.error} /></div>;
  if (found.data && !row) return <div className="mx-auto max-w-3xl"><ErrorBanner error={{ message: "This delivery note was not found." } as never} /></div>;
  if (!ready || !row) return <Loading />;
  const cell = "border border-black px-1.5 py-1 align-top";
  const label = `${cell} w-[20%] font-bold uppercase`;
  return (
    <>
      <style>{`${A4_PAGE} @media print { body * { visibility: visible !important; } .no-print { display: none !important; } }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-end gap-3 px-4">
        <Button onClick={() => window.print()}><Printer aria-hidden className="size-4" />Print / Save as PDF</Button>
      </div>
      <A4Sheet className="text-[12px]">
        <Letterhead firm={firm.data} />
        <DocTitle>Delivery Note</DocTitle>
        <table className="mt-4 w-full border-collapse">
          <tbody>
            <tr><td className={label}>Delivery ref. no.:</td><td className={cell}>{row.number}</td><td className={label}>Date of delivery:</td><td className={cell}>{row.date ?? ""}</td></tr>
            <tr><td className={label}>Client:</td><td className={cell}>{row.customer_name}</td><td className={label}>Attention to:</td><td className={cell}>{row.doc.attention_to}</td></tr>
            <tr><td className={label}>Phone:</td><td className={cell}>{row.customer_phone !== row.customer_name ? row.customer_phone : ""}</td><td className={label}>Project:</td><td className={cell}>{row.doc.project}</td></tr>
            <tr><td className={label}>Warehouse:</td><td className={cell}>{row.warehouse_name}</td><td className={label}>Invoice:</td><td className={cell}>{row.invoice_number}</td></tr>
          </tbody>
        </table>
        <table className="mt-5 w-full border-collapse">
          <thead>
            <tr className="font-bold uppercase">
              <th className={`${cell} w-12 text-center`}>Sl.No</th>
              <th className={`${cell} text-start`}>Item name</th>
              <th className={`${cell} text-start`}>Product description</th>
              <th className={`${cell} w-28 text-center`}>Qty</th>
            </tr>
          </thead>
          <tbody>
            {row.doc.lines.map((line, index) => (
              <tr key={index} className="break-inside-avoid">
                <td className={`${cell} text-center`}>{index + 1}</td>
                <td className={cell}>{line.sku}</td>
                <td className={cell}>{line.product_name !== line.sku ? line.product_name : ""}</td>
                <td className={`${cell} text-center tabular-nums`}>{qty(line.quantity)} {line.uom}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {row.doc.notes ? <p className="mt-3 whitespace-pre-line">{row.doc.notes}</p> : null}
        <Signatures preparedBy={row.doc.prepared_by_name} />
        <PrintFooter firm={firm.data} serif />
      </A4Sheet>
    </>
  );
}

/** Where a delivery note is signed: well below the goods, with room for a signature and the
 * company stamp above each line. Never split over two pages. */
function Signatures({ preparedBy }: { preparedBy: string }) {
  return (
    <div className="flex break-inside-avoid items-start justify-between gap-16 pt-[22mm] text-[12px]">
      {[`PREPARED BY: ${preparedBy}`, "RECEIVED BY:"].map((label) => (
        <div key={label} className="w-[70mm]">
          <p>{label}</p>
          <div className="h-[28mm] border-b border-black" />
          <p className="mt-1 text-center text-[11px]">Signature</p>
        </div>
      ))}
    </div>
  );
}

function PrintLive() {
  const { kind, id } = useParams<{ kind: Kind; id: string }>();
  const search = useSearchParams();
  const receipt = search.get("format") === "receipt";
  const arabic = search.get("lang") === "ar";
  // A preview (of a draft quotation) is only looked at: the print dialog does not open by itself.
  const preview = search.get("preview") === "1";
  const L = (text: string) => (arabic ? (PRINT_AR[text] ?? text) : text);
  const { company } = useWorkspace();
  const doc = useResource<Doc>(ENDPOINT[kind] ? `${ENDPOINT[kind]}/${id}` : null);
  const firm = useResource<Firm>(`/organization/companies/${company.id}`);
  useTitle(doc.data ? doc.data.number || "Draft" : undefined);
  const printed = useRef(false);
  // The company record only changes the footer; a cashier who may not read it still prints.
  const ready = Boolean(doc.data && (firm.data || firm.error));

  useEffect(() => {
    if (!ready || printed.current || preview) return;
    printed.current = true;
    const timer = window.setTimeout(() => window.print(), 900);
    return () => window.clearTimeout(timer);
  }, [ready, preview]);

  if (!ENDPOINT[kind]) return <ErrorBanner error={{ message: "Unknown document." } as never} />;
  if (doc.error) return <div className="mx-auto max-w-3xl"><ErrorBanner error={doc.error} /></div>;
  if (!ready || !doc.data) return <Loading />;

  const d = doc.data;
  const currency = d.currency ?? company.currency;
  const decimals = decimalsOf(currency);
  const money = (value: string | number | undefined) => formatAmount(String(value ?? 0), decimals);
  const lines: Line[] = kind === "delivery" || kind === "loose" ? [] : (d.lines as Line[]);
  const page = receipt ? "@page { size: 80mm auto; margin: 3mm; }" : A4_PAGE;
  const toolbar = (
    <>
      <style>{`${page} @media print { body * { visibility: visible !important; } .no-print { display: none !important; } }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-end gap-3 px-4">
        {preview ? <span className="me-auto rounded-full bg-warning-soft px-3 py-1.5 text-sm font-semibold text-warning">Preview · {d.status === "draft" ? "saved as draft" : d.status}</span> : null}
        <Button onClick={() => window.print()}><Printer aria-hidden className="size-4" />Print / Save as PDF</Button>
      </div>
    </>
  );

  // --- 80 mm receipt (sales invoice or sale return) -----------------------------------------
  if (receipt && (kind === "invoice" || kind === "credit")) {
    const { gross, discount } = sums(lines, decimals);
    const paid = kind === "invoice" && Number(d.amount_paid) > 0;
    return (
      <>
        {toolbar}
        <ReceiptPaper
          number={d.number}
          date={d.date}
          customer={d.customer_name}
          currency={currency}
          lines={lines.map((line, index) => ({ key: line.id ?? index, code: line.sku ?? line.description, name: search.get("lang") === "en" ? line.product_name : line.product_name_ar || line.product_name, detail: search.get("lang") === "en" ? line.category_name || line.product_name : line.category_name_ar || line.product_name_ar || line.category_name, quantity: line.quantity, unitPrice: line.unit_price, uom: line.uom ?? "", total: line.total_amount ?? "0" }))}
          total={String(gross)}
          discount={String(discount)}
          tax={d.tax_total}
          grandTotal={d.total}
          payments={paid ? [{ label: "Paid", amount: d.amount_paid }, ...(Number(d.amount_due) > 0 ? [{ label: "Balance due", amount: d.amount_due }] : [])] : undefined}
          paymentNote={kind === "credit" ? `Return of: ${d.invoice_number}` : undefined}
          saleNote={d.notes}
          address={d.branch_address}
          phone={d.branch_phone}
          lang={search.get("lang") === "en" ? "en" : "ar"}
        />
      </>
    );
  }

  // --- Delivery note --------------------------------------------------------------------------
  if (kind === "delivery" || kind === "loose") {
    const cell = "border border-black px-1.5 py-1 align-top";
    const label = `${cell} w-[20%] font-bold uppercase`;
    const items = d.lines as unknown as (DeliveryLine & { category_name?: string | null; description?: string })[];
    // A note written without an invoice carries its own customer contact, project and reference.
    const loose = d as unknown as { attention_to?: string; project?: string; reference?: string };
    const attention = kind === "loose" ? loose.attention_to : d.delivered_to;
    const project = kind === "loose" ? loose.project : (d.project_name ?? "");
    const order = kind === "loose" ? <>{d.date}{loose.reference ? <span className="text-neutral-500"> ({loose.reference})</span> : null}</> : <>{d.invoice_date} <span className="text-neutral-500">({d.invoice_number})</span></>;
    return (
      <>
        {toolbar}
        <A4Sheet className="text-[12px]">
          <Letterhead firm={firm.data} />
          <DocTitle>Delivery Note</DocTitle>
          <table className="mt-4 w-full border-collapse">
            <tbody>
              <tr><td className={label}>Delivery ref. no.:</td><td className={cell}>{d.number || "DRAFT"}</td><td className={label}>Date of delivery:</td><td className={cell}>{stamp(d.date, d.posted_at ?? undefined)}</td></tr>
              <tr><td className={label}>Client:</td><td className={cell}>{d.customer_name}</td><td className={label}>Attention to:</td><td className={cell}>{attention}</td></tr>
              <tr><td className={label}>Phone:</td><td className={cell}>{d.customer_phone}</td><td className={label}>Project:</td><td className={cell}>{project}</td></tr>
              <tr><td className={label}>Warehouse:</td><td className={cell}>{d.warehouse_name}</td><td className={label}>Date of order:</td><td className={cell}>{order}</td></tr>
              <tr><td className={label}>Delivery address:</td><td className={cell} colSpan={3}>{d.address}</td></tr>
            </tbody>
          </table>
          <table className="mt-5 w-full border-collapse">
            <thead>
              <tr className="font-bold uppercase">
                <th className={`${cell} w-12 text-center`}>Sl.No</th>
                <th className={`${cell} text-start`}>Item name</th>
                <th className={`${cell} text-start`}>Product description</th>
                <th className={`${cell} w-28 text-center`}>{L("Qty")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((line, index) => (
                <tr key={line.id ?? index} className="break-inside-avoid">
                  <td className={`${cell} text-center`}>{index + 1}</td>
                  <td className={cell}>{line.sku}</td>
                  <td className={cell}>{[line.product_name && line.product_name !== line.sku ? line.product_name : "", line.category_name ?? "", line.description ?? ""].filter(Boolean).join(" · ")}</td>
                  <td className={`${cell} text-center tabular-nums`}>{qty(line.quantity)} {line.uom}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {d.notes ? <p className="mt-3 whitespace-pre-line">{d.notes}</p> : null}
          <Signatures preparedBy={d.prepared_by_name ?? ""} />
          <PrintFooter firm={firm.data} serif />
        </A4Sheet>
      </>
    );
  }

  // --- A4 quotation, in the layout of the sales team's own quotation sheets -------------------
  if (kind === "quotation" && !d.is_proforma) {
    return (
      <>
        {toolbar}
        <QuotationSheet doc={d} lines={lines} firm={firm.data ?? null} currency={currency} />
      </>
    );
  }

  // --- A4 invoice / quotation / sale return ----------------------------------------------------
  const isProject = kind === "invoice" && Boolean(d.project);
  // A dummy bill made from an invoice prints as that invoice, under its number.
  const dummyOf = kind === "quotation" && d.is_proforma && d.reference ? d.reference : "";
  const title = dummyOf ? "Invoice" : kind === "quotation" ? (d.is_proforma ? "Pro-forma Invoice" : "Quotation") : kind === "credit" ? "Sale Return" : isProject ? "Cash/Credit - Invoice" : "Invoice";
  const numberLabel = dummyOf ? "Invoice Number" : kind === "quotation" ? "Quotation Number" : kind === "credit" ? "Return Number" : "Invoice Number";
  const { gross, discount } = sums(lines, decimals);
  const anyTax = Number(d.tax_total ?? 0) > 0;
  const showPhotos = kind === "quotation" && lines.some((line) => line.product_image && line.product_type !== "service");
  const totals: [string, string][] = [
    ["Total", money(gross)],
    ["Discount", money(discount)],
    ...(anyTax ? ([["VAT", money(d.tax_total)]] as [string, string][]) : []),
    ["Grand Total", money(d.total)],
    ...(kind === "invoice" ? ([["Paid", money(d.amount_paid)], ["Due", money(d.amount_due)]] as [string, string][]) : []),
  ];
  const facts: [string, ReactNode][] = [
    ["Date", stamp(d.date, d.created_at)],
    [numberLabel, dummyOf || d.number],
    ...(kind === "invoice" && d.due_date && d.due_date !== d.date ? ([["Due Date", d.due_date]] as [string, ReactNode][]) : []),
    ...(kind === "quotation" && d.valid_until ? ([["Valid Until", d.valid_until]] as [string, ReactNode][]) : []),
    ...(kind === "credit" ? ([["Against Invoice", d.invoice_number]] as [string, ReactNode][]) : []),
    ...(d.reference && !dummyOf ? ([["Reference", d.reference]] as [string, ReactNode][]) : []),
  ];
  const view: InvoiceView = {
    firm: firm.data ?? null,
    arabic,
    L,
    title,
    boxTitle: dummyOf ? "Invoice" : kind === "quotation" ? "Quotation" : kind === "credit" ? "Return" : "Invoice",
    number: dummyOf || d.number,
    facts,
    partyLabel: isProject ? "Client" : "Bill To",
    customerName: d.customer_name,
    customerPhone: d.customer_phone,
    projectName: isProject ? d.project_name : null,
    showPhotos,
    rows: lines.map((line, index) => {
      const gross = Number(line.quantity) * Number(line.unit_price);
      const off = gross - Number(line.total_amount ?? 0) + Number(line.tax_amount ?? 0);
      return {
        key: line.id ?? index,
        // Arabic: the product's Arabic name, or its family's in Arabic in front of the model.
        name: arabic ? line.product_name_ar || [line.category_name_ar, line.product_name ?? line.description].filter(Boolean).join(" · ") : (line.product_name ?? line.description),
        detail: line.description && line.description !== line.product_name ? line.description : undefined,
        image: showPhotos && line.product_type !== "service" ? line.product_image : null,
        quantity: qty(line.quantity),
        uom: arabic ? uomAr(line.uom ?? "") : (line.uom ?? ""),
        unitPrice: money(line.unit_price),
        gross: money(gross),
        total: money(line.total_amount),
        discount: Number(line.discount_percent) > 0 ? money(off) : undefined,
      };
    }),
    totals,
    grandTotal: money(d.total),
    amountDue: kind === "invoice" ? money(d.amount_due) : undefined,
    currency: currency === "KWD" ? "KD" : currency,
    inWords: `${amountInWords(d.total, currency)} only`,
    notes: d.notes || undefined,
    chequeName: isProject ? (firm.data?.legal_name || "Al Burhan Regional Co. for Electrical Contracting & Electronics").toUpperCase() : undefined,
  };
  return (
    <>
      {toolbar}
      <InvoiceSheet design={design} view={view} />
    </>
  );
}

/**
 * The quotation as Al-Burhan's sales team lay it out by hand (QUT/ALBR/MB00455): reference block,
 * items grouped by product family with photo, code and full specification, total, discount and
 * grand total, the amount in words, notes and terms, and the salesperson's regards.
 */
function QuotationSheet({ doc, lines, firm, currency }: { doc: Doc; lines: Line[]; firm: Firm | null; currency: string }) {
  const decimals = decimalsOf(currency);
  const money = (value: string | number | undefined) => formatAmount(String(value ?? 0), decimals);
  const unit = currency === "KWD" ? "KD" : currency;
  const { gross, discount } = sums(lines, decimals);
  const percents = new Set(lines.map((line) => Number(line.discount_percent)));
  const percent = percents.size === 1 && discount > 0 ? ` ${[...percents][0]}%` : "";
  const groups: { family: string; lines: Line[] }[] = [];
  for (const line of lines) {
    const family = (line.category_name ?? "").toUpperCase();
    const last = groups[groups.length - 1];
    if (last && last.family === family) last.lines.push(line);
    else groups.push({ family, lines: [line] });
  }
  const validity = doc.valid_until ? `${Math.round((new Date(doc.valid_until).getTime() - new Date(doc.date).getTime()) / 86_400_000)} Days` : "";
  const cell = "border border-neutral-500 px-1.5 py-1";
  const label = "py-0.5 pe-3 font-bold whitespace-nowrap";
  const dayMonthYear = doc.date.split("-").reverse().join("/");
  const regards = doc.salesperson_name || doc.prepared_by_name || "";
  return (
    <A4Sheet className="text-[12px] leading-snug">
      <Letterhead firm={firm} />
      <DocTitle>Quotation</DocTitle>
      <section className="mt-3 grid grid-cols-2 gap-6 text-[12.5px]">
        <table><tbody>
          <tr><td className={label}>QUT. REF. No.</td><td className="font-bold">{doc.number || "DRAFT"}</td></tr>
          <tr><td className={label}>Client</td><td className="font-bold">{doc.customer_name}</td></tr>
          <tr><td className={label}>Attention To</td><td className="font-bold">{doc.attention || doc.customer_phone}</td></tr>
          <tr><td className={label}>Date</td><td className="font-bold">{dayMonthYear}</td></tr>
          <tr><td className={label}>Project</td><td className="font-bold">{doc.project_name || doc.reference}</td></tr>
        </tbody></table>
        <table><tbody>
          <tr><td className={label} colSpan={2}>SALES CONTACT</td></tr>
          <tr><td className={label}>NAME</td><td className="font-bold">{doc.salesperson_name ?? ""}</td></tr>
          <tr><td className={label}>PREPARED BY</td><td className="font-bold">{doc.prepared_by_name ?? ""}</td></tr>
          <tr><td className={label}>E-mail</td><td>{firm?.email ?? ""}</td></tr>
        </tbody></table>
      </section>
      <table className="mt-3 w-full border-collapse">
        <thead>
          <tr className="text-[11px] font-bold" style={{ background: PALE }}>
            <th className={`${cell} w-8`}>S.N.</th>
            <th className={`${cell} w-24`}>Product Image</th>
            <th className={`${cell} w-28`}>Model No.</th>
            <th className={cell}>Product Description</th>
            <th className={`${cell} w-12`}>Unit</th>
            <th className={`${cell} w-12`}>Qty</th>
            <th className={`${cell} w-20`}>Unit Price {unit}</th>
            <th className={`${cell} w-20`}>Total {unit}</th>
            <th className={`${cell} w-20`}>Remarks</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group, groupIndex) => (
            <Fragment key={`${group.family}-${groupIndex}`}>
              <tr className="break-inside-avoid bg-neutral-100">
                <td className={`${cell} text-center text-base font-bold`}>{groupIndex + 1}</td>
                <td className={`${cell} text-[13px] font-bold`} colSpan={8}>{group.family}</td>
              </tr>
              {group.lines.map((line, index) => (
                <tr key={line.id ?? `${groupIndex}-${index}`} className="break-inside-avoid align-middle">
                  <td className={`${cell} text-center`}>{index + 1}</td>
                  <td className={`${cell} text-center`}>
                    {line.product_image && line.product_type !== "service" ? (
                      // eslint-disable-next-line @next/next/no-img-element -- signed S3 link
                      <img src={line.product_image} alt="" className="mx-auto h-20 w-20 object-contain" />
                    ) : null}
                  </td>
                  <td className={`${cell} text-center font-bold break-words`}>{line.product_name || line.sku}</td>
                  <td className={`${cell} text-[11px] whitespace-pre-line`}>{line.product_spec && line.product_spec.trim() !== (line.product_name ?? "").trim() ? line.product_spec : [line.category_name, line.product_name].filter(Boolean).join("\n")}</td>
                  <td className={`${cell} text-center`}>{line.uom === "PCS" ? "Nos." : line.uom}</td>
                  <td className={`${cell} text-center tabular-nums`}>{qty(line.quantity)}</td>
                  <td className={`${cell} text-center tabular-nums`}>{money(line.unit_price)}</td>
                  <td className={`${cell} text-center tabular-nums`}>{money(Number(line.quantity) * Number(line.unit_price))}</td>
                  <td className={`${cell} text-center text-[11px] text-red-700`}>{line.description && line.description !== line.product_name ? line.description : ""}</td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
      <table className="w-full border-collapse text-[13px] font-bold">
        <tbody>
          <tr><td className={`${cell} text-end`}>TOTAL ({unit})</td><td className={`${cell} w-40 text-center tabular-nums`}>{money(gross)}</td></tr>
          <tr><td className={`${cell} text-end`}>DISCOUNT GIVEN{percent} ({unit})</td><td className={`${cell} text-center tabular-nums`}>{money(discount)}</td></tr>
          {Number(doc.tax_total ?? 0) > 0 ? <tr><td className={`${cell} text-end`}>VAT ({unit})</td><td className={`${cell} text-center tabular-nums`}>{money(doc.tax_total)}</td></tr> : null}
          <tr><td className={`${cell} text-end`}>GRAND TOTAL AFTER DISCOUNT({unit})</td><td className={`${cell} text-center tabular-nums`}>{money(doc.total)}</td></tr>
          <tr><td className={cell} colSpan={2}><span className="me-3 text-[10px]">TOTAL IN WORDS</span>{amountInWords(doc.total, currency).toUpperCase().replace(" AND ", " & ")} ONLY</td></tr>
        </tbody>
      </table>
      <div className="mt-4 break-inside-avoid text-[13px]">
        <p className="font-bold text-red-700">NOTE:-</p>
        <ol className="ms-1">
          <li>1, Any Changes in Above mentioned Qty, Price shall be made accordingly.</li>
          <li>2, Issue the payment against {firm?.legal_name || "Al-Burhan Regional Co."}</li>
          {(doc.notes ?? "").split("\n").filter((text) => text.trim()).map((text, index) => <li key={index}>{index + 3}, {text.trim()}</li>)}
        </ol>
        <p className="mt-3 font-bold text-red-700">Terms &amp; Condition</p>
        <table><tbody>
          <tr><td className={label}>Payment</td><td>100% Advance</td></tr>
          <tr><td className={label}>Offer Validity</td><td>{validity}</td></tr>
          <tr><td className={label}>Return</td><td>15 Days</td></tr>
        </tbody></table>
        <div className="mt-8 text-end font-bold">
          <p>Thanks &amp; Regards</p>
          <p className="mt-10">{regards}</p>
        </div>
      </div>
      <PrintFooter firm={firm} />
    </A4Sheet>
  );
}
