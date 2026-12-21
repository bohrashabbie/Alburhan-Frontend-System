"use client";

import { Fragment, type ReactNode, useSyncExternalStore } from "react";

import { A4Sheet, DocBarcode, DocTitle, type Firm, LETTERHEAD_SRC, Letterhead, NAVY, PALE, PrintFooter } from "@/components/print-parts";

/**
 * The A4 sales invoice (also the pro-forma and the sale return) in four looks, so the shop can
 * choose the one it likes: every design gets the same figures from the print page and only lays
 * them out differently.
 */

export const INVOICE_DESIGNS = [
  { id: "classic", label: "Classic", hint: "Navy table, as now" },
  { id: "maroon", label: "Al-Burhan", hint: "Maroon and gold" },
  { id: "clean", label: "Clean", hint: "Black and white printers" },
  { id: "bilingual", label: "Bilingual", hint: "English and Arabic" },
] as const;
export type InvoiceDesign = (typeof INVOICE_DESIGNS)[number]["id"];

const MAROON = "#8c1c22";
const MIDNIGHT = "#161a26";
const GOLD = "#ad7f22";
const GOLD_SOFT = "#f7eeda";
const WARM = "#faf7f4";

/** Arabic for every label the invoice prints: the whole page with ?lang=ar, or next to the English
 * in the bilingual design. */
export const PRINT_AR: Record<string, string> = {
  Invoice: "فاتورة", "Cash/Credit - Invoice": "فاتورة نقدي / آجل", Quotation: "عرض سعر", "Pro-forma Invoice": "فاتورة مبدئية", "Sale Return": "مرتجع مبيعات", Return: "مرتجع",
  Date: "التاريخ", "Invoice Number": "رقم الفاتورة", "Quotation Number": "رقم العرض", "Return Number": "رقم المرتجع", "Due Date": "تاريخ الاستحقاق", "Valid Until": "صالح حتى",
  "Against Invoice": "مقابل الفاتورة", Reference: "المرجع", "Bill To": "العميل", Client: "العميل", Photo: "الصورة", Description: "البيان", Qty: "الكمية", "Unit Price": "سعر الوحدة",
  Total: "الإجمالي", SubTotal: "المجموع", Note: "ملاحظة", "In Words": "المبلغ كتابة", Discount: "الخصم", VAT: "الضريبة", "Grand Total": "الإجمالي النهائي", Paid: "المدفوع", Due: "المتبقي",
  Warehouse: "المخزن", Shipping: "الشحن", "Delivery Note": "إشعار تسليم",
  Phone: "الهاتف", Project: "المشروع", "Thank you for your business": "شكراً لتعاملكم معنا", Item: "الصنف", Amount: "المبلغ", "Amount Due": "المبلغ المستحق",
};

/** Units as the Arabic invoice prints them. */
const UOM_AR: Record<string, string> = { PCS: "قطعة", PC: "قطعة", NOS: "قطعة", BOX: "علبة", MTR: "متر", M: "متر", SET: "طقم", ROLL: "لفة", PKT: "عبوة", PACK: "عبوة", KG: "كجم", LTR: "لتر", CTN: "كرتون", PAIR: "زوج" };
export const uomAr = (uom: string) => UOM_AR[uom.trim().toUpperCase()] ?? uom;

export type InvoiceRow = {
  key: string | number;
  name: string;
  detail?: string;
  image?: string | null;
  quantity: string;
  uom: string;
  unitPrice: string;
  gross: string;
  total: string;
  /** The line's discount, already formatted, when it has one. */
  discount?: string;
};

export type InvoiceView = {
  firm: Firm | null;
  arabic: boolean;
  L: (text: string) => string;
  /** English titles and labels; the designs translate them with L or PRINT_AR. */
  title: string;
  boxTitle: string;
  number: string;
  facts: [string, ReactNode][];
  partyLabel: string;
  customerName: string;
  customerPhone?: string;
  projectName?: string | null;
  rows: InvoiceRow[];
  showPhotos: boolean;
  totals: [string, string][];
  grandTotal: string;
  amountDue?: string;
  currency: string;
  inWords: string;
  notes?: string;
  /** The project invoice's two printed conditions, with the name cheques are made out to. */
  chequeName?: string;
};

const DESIGN_KEY = "ab_invoice_design";
const listeners = new Set<() => void>();

function storedDesign(): InvoiceDesign {
  if (typeof window === "undefined") return "classic";
  const saved = window.localStorage.getItem(DESIGN_KEY);
  return INVOICE_DESIGNS.some((design) => design.id === saved) ? (saved as InvoiceDesign) : "classic";
}

/** The design this browser prints with; `?design=` in the link wins over the saved choice. */
export function useInvoiceDesign(fromLink: string | null): [InvoiceDesign, (design: InvoiceDesign) => void] {
  const saved = useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    storedDesign,
    () => "classic" as InvoiceDesign,
  );
  const linked = INVOICE_DESIGNS.find((design) => design.id === fromLink)?.id;
  const choose = (design: InvoiceDesign) => {
    window.localStorage.setItem(DESIGN_KEY, design);
    if (linked) {
      const url = new URL(window.location.href);
      url.searchParams.delete("design");
      window.history.replaceState(null, "", url);
    }
    listeners.forEach((notify) => notify());
  };
  return [linked ?? saved, choose];
}

/** The design buttons above the sheet; they never print. */
export function DesignPicker({ value, onChange }: { value: InvoiceDesign; onChange: (design: InvoiceDesign) => void }) {
  return (
    <div role="radiogroup" aria-label="Invoice design" className="flex flex-wrap gap-1.5 rounded-xl bg-surface p-1.5 shadow-sm ring-1 ring-line">
      {INVOICE_DESIGNS.map((design) => {
        const active = design.id === value;
        return (
          <button
            key={design.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(design.id)}
            className={`flex min-w-28 flex-col items-start rounded-lg px-3 py-1.5 text-start transition-colors ${active ? "bg-accent text-on-accent" : "text-ink hover:bg-surface-muted"}`}
          >
            <span className="text-sm font-semibold">{design.label}</span>
            <span className={`text-[11px] ${active ? "text-white/80" : "text-ink-faint"}`}>{design.hint}</span>
          </button>
        );
      })}
    </div>
  );
}

export function InvoiceSheet({ design, view }: { design: InvoiceDesign; view: InvoiceView }) {
  if (design === "maroon") return <MaroonInvoice v={view} />;
  if (design === "clean") return <CleanInvoice v={view} />;
  if (design === "bilingual") return <BilingualInvoice v={view} />;
  return <ClassicInvoice v={view} />;
}

const nameOf = (row: InvoiceRow) => (
  <>
    <span className="font-medium">{row.name}</span>
    {row.detail ? <span className="block text-[11px] text-neutral-600">{row.detail}</span> : null}
  </>
);

const photoOf = (row: InvoiceRow, size = "h-12 w-12") =>
  // eslint-disable-next-line @next/next/no-img-element -- signed S3 link
  row.image ? <img src={row.image} alt="" className={`${size} object-cover`} /> : null;

function ProjectConditions({ chequeName }: { chequeName?: string }) {
  if (!chequeName) return null;
  return (
    <div className="mt-4 text-[11px] break-inside-avoid">
      <p className="font-bold">Note:</p>
      <ol className="ms-5 list-decimal">
        <li>Replacement and Return within 15 Days.</li>
        <li>The Cheques should be made under the name of <b>&quot;{chequeName}&quot;</b></li>
      </ol>
    </div>
  );
}

// --- 1. Classic: the layout printed until now ---------------------------------------------------

function ClassicInvoice({ v }: { v: InvoiceView }) {
  const { L } = v;
  const th = "border border-neutral-400 px-2 py-1.5 text-[11px] font-semibold tracking-wide uppercase";
  const td = "border border-neutral-300 px-2 py-1.5 align-top";
  const box = "border border-neutral-400";
  const boxTitle = "px-3 py-1 text-[11px] font-bold tracking-wide text-white uppercase";
  return (
    <A4Sheet dir={v.arabic ? "rtl" : "ltr"} className="text-[12.5px] leading-snug">
      <Letterhead firm={v.firm} />
      <DocTitle>{L(v.title)}</DocTitle>
      <section className="mt-4 grid grid-cols-2 gap-4">
        <div className={box}>
          <p className={boxTitle} style={{ background: NAVY }}>{L(v.boxTitle)}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 px-3 py-2">
            {v.facts.map(([label, value]) => (
              <Fragment key={label}>
                <dt className="font-semibold text-neutral-600">{L(label)}</dt>
                <dd className="font-medium">{value}</dd>
              </Fragment>
            ))}
          </dl>
        </div>
        <div className={box}>
          <p className={boxTitle} style={{ background: NAVY }}>{L(v.partyLabel)}</p>
          <div className="px-3 py-2">
            <p className="text-[14px] font-bold">{v.customerName}</p>
            {v.customerPhone ? <p dir="ltr">{v.customerPhone}</p> : null}
            {v.projectName ? <p>{v.projectName}</p> : null}
          </div>
        </div>
      </section>
      <table className="mt-4 w-full border-collapse">
        <thead>
          <tr className="text-white" style={{ background: NAVY }}>
            <th className={`${th} w-9 text-center`}>#</th>
            {v.showPhotos ? <th className={`${th} w-16`}>{L("Photo")}</th> : null}
            <th className={`${th} text-start`}>{L("Description")}</th>
            <th className={`${th} w-20 text-center`}>{L("Qty")}</th>
            <th className={`${th} w-24 text-end`}>{L("Unit Price")}</th>
            <th className={`${th} w-24 text-end`}>{L("Total")}</th>
            <th className={`${th} w-24 text-end`}>{L("SubTotal")}</th>
          </tr>
        </thead>
        <tbody>
          {v.rows.map((row, index) => (
            <tr key={row.key} className="break-inside-avoid even:bg-neutral-50">
              <td className={`${td} text-center`}>{index + 1}</td>
              {v.showPhotos ? <td className={td}>{photoOf(row)}</td> : null}
              <td className={td}>{nameOf(row)}</td>
              <td className={`${td} text-center tabular-nums`}>{row.quantity} {row.uom}</td>
              <td className={`${td} text-end tabular-nums`}>{row.unitPrice}</td>
              <td className={`${td} text-end tabular-nums`}>{row.gross}</td>
              <td className={`${td} text-end tabular-nums`}>
                {row.total}
                {row.discount ? <span className="block text-[10px] text-neutral-600">−{row.discount}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <section className="mt-4 grid grid-cols-[1fr_70mm] items-start gap-4 break-inside-avoid">
        <div className="flex flex-col gap-3">
          <div className={`${box} min-h-[16mm] px-3 py-2`}>
            <p className="text-[11px] font-bold tracking-wide text-neutral-600 uppercase">{L("Note")}</p>
            {v.notes ? <p className="mt-1 whitespace-pre-line">{v.notes}</p> : null}
          </div>
          <div className={`${box} px-3 py-2`} style={{ background: PALE }}>
            <p className="text-[11px] font-bold tracking-wide text-neutral-600 uppercase">{L("In Words")}</p>
            <p dir="ltr" className="mt-0.5 font-semibold">{v.inWords}</p>
          </div>
        </div>
        <table className="w-full border-collapse">
          <tbody>
            {v.totals.map(([label, value]) => {
              const grand = label === "Grand Total";
              return (
                <tr key={label} className={grand ? "text-white" : ""} style={grand ? { background: NAVY } : undefined}>
                  <td className={`${td} ${grand ? "border-neutral-500 font-bold" : "font-medium text-neutral-700"}`}>{L(label)}</td>
                  <td className={`${td} text-end tabular-nums ${grand ? "border-neutral-500 text-[14px] font-bold" : ""}`}>{value}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <ProjectConditions chequeName={v.chequeName} />
      <div className="mt-6"><DocBarcode value={v.number} /></div>
      <PrintFooter firm={v.firm} />
    </A4Sheet>
  );
}

// --- 2. Al-Burhan: maroon and gold, logo beside the title, open table ---------------------------

function MaroonInvoice({ v }: { v: InvoiceView }) {
  const { L } = v;
  const src = v.firm?.logo_url || LETTERHEAD_SRC;
  const label = "text-[10px] font-semibold tracking-[0.14em] uppercase";
  // Total and discount above the grand total; paid and due below it.
  const at = v.totals.findIndex(([name]) => name === "Grand Total");
  const sumRow = ([name, value]: [string, string]) => (
    <div key={name} className="flex justify-between border-b border-neutral-200 px-1 py-1.5">
      <dt className="text-neutral-600">{L(name)}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  );
  return (
    <A4Sheet dir={v.arabic ? "rtl" : "ltr"} className="text-[12.5px] leading-snug">
      <header className="flex items-center justify-between gap-6">
        {/* eslint-disable-next-line @next/next/no-img-element -- a static file or a signed S3 link */}
        <img src={src} alt={v.firm?.legal_name || v.firm?.name || "Al-Burhan Regional Co."} className="block h-[19mm] w-auto max-w-[58%] object-contain" />
        <div className="text-end">
          <p className="text-[26px] leading-none font-extrabold tracking-[0.12em] uppercase" style={{ color: MAROON }}>{L(v.title)}</p>
          <p className="mt-2 text-[13px] font-bold tabular-nums" dir="ltr">{v.number}</p>
        </div>
      </header>
      <div className="mt-3 h-[3px]" style={{ background: MAROON }} />
      <div className="h-[1.5px]" style={{ background: GOLD, marginTop: 2 }} />

      <section className="mt-5 grid grid-cols-[1.2fr_1fr] gap-5">
        <div className="rounded-md border-s-4 px-4 py-3" style={{ borderColor: MAROON, background: WARM }}>
          <p className={label} style={{ color: MAROON }}>{L(v.partyLabel)}</p>
          <p className="mt-1 text-[15px] font-bold">{v.customerName}</p>
          {v.customerPhone ? <p dir="ltr" className="text-neutral-700">{v.customerPhone}</p> : null}
          {v.projectName ? <p className="text-neutral-700">{v.projectName}</p> : null}
        </div>
        <dl className="grid grid-cols-[auto_1fr] content-start gap-x-4 gap-y-1">
          {v.facts.filter(([name]) => !name.endsWith("Number")).map(([name, value]) => (
            <Fragment key={name}>
              <dt className={`${label} self-center text-neutral-500`}>{L(name)}</dt>
              <dd className="text-end font-semibold tabular-nums">{value}</dd>
            </Fragment>
          ))}
        </dl>
      </section>

      <table className="mt-5 w-full border-collapse">
        <thead>
          <tr className="text-white" style={{ background: MAROON }}>
            <th className="w-9 rounded-s-md px-2 py-2 text-center text-[11px] font-semibold">#</th>
            {v.showPhotos ? <th className="w-16 px-2 py-2 text-[11px] font-semibold">{L("Photo")}</th> : null}
            <th className="px-2 py-2 text-start text-[11px] font-semibold tracking-wide uppercase">{L("Description")}</th>
            <th className="w-20 px-2 py-2 text-center text-[11px] font-semibold tracking-wide uppercase">{L("Qty")}</th>
            <th className="w-24 px-2 py-2 text-end text-[11px] font-semibold tracking-wide uppercase">{L("Unit Price")}</th>
            <th className="w-28 rounded-e-md px-2 py-2 text-end text-[11px] font-semibold tracking-wide uppercase">{L("Amount")}</th>
          </tr>
        </thead>
        <tbody>
          {v.rows.map((row, index) => (
            <tr key={row.key} className="break-inside-avoid border-b border-neutral-200" style={index % 2 ? { background: WARM } : undefined}>
              <td className="px-2 py-2 text-center align-top text-neutral-500">{index + 1}</td>
              {v.showPhotos ? <td className="px-2 py-2 align-top">{photoOf(row)}</td> : null}
              <td className="px-2 py-2 align-top">{nameOf(row)}</td>
              <td className="px-2 py-2 text-center align-top tabular-nums">{row.quantity} <span className="text-neutral-500">{row.uom}</span></td>
              <td className="px-2 py-2 text-end align-top tabular-nums">{row.unitPrice}</td>
              <td className="px-2 py-2 text-end align-top font-semibold tabular-nums">
                {row.total}
                {row.discount ? <span className="block text-[10px] font-normal" style={{ color: MAROON }}>−{row.discount}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="mt-5 grid grid-cols-[1fr_72mm] items-start gap-6 break-inside-avoid">
        <div className="flex flex-col gap-3">
          <div className="rounded-md px-4 py-2.5" style={{ background: GOLD_SOFT }}>
            <p className={label} style={{ color: GOLD }}>{L("In Words")}</p>
            <p dir="ltr" className="mt-0.5 font-semibold">{v.inWords}</p>
          </div>
          {v.notes ? (
            <div className="px-1">
              <p className={`${label} text-neutral-500`}>{L("Note")}</p>
              <p className="mt-0.5 whitespace-pre-line">{v.notes}</p>
            </div>
          ) : null}
        </div>
        <div>
          <dl>{v.totals.slice(0, at).map(sumRow)}</dl>
          <div className="mt-2 flex items-baseline justify-between rounded-md px-3 py-2.5 text-white" style={{ background: MAROON, borderTop: `3px solid ${GOLD}` }}>
            <span className="text-[12px] font-bold tracking-wide uppercase">{L("Grand Total")}</span>
            <span className="text-[17px] font-extrabold tabular-nums">{v.grandTotal} <span className="text-[11px] font-semibold">{v.currency}</span></span>
          </div>
          {at >= 0 && at < v.totals.length - 1 ? <dl className="mt-1">{v.totals.slice(at + 1).map(sumRow)}</dl> : null}
        </div>
      </section>

      <ProjectConditions chequeName={v.chequeName} />
      <div className="mt-8 flex items-end justify-between gap-6 break-inside-avoid">
        <p className="text-[13px] font-semibold italic" style={{ color: MAROON }}>{L("Thank you for your business")}</p>
        <div className="w-[70mm]"><DocBarcode value={v.number} height={36} /></div>
      </div>
      <PrintFooter firm={v.firm} />
    </A4Sheet>
  );
}

// --- 3. Clean: hairlines and plenty of white, prints sharp on a black-and-white laser ------------

function CleanInvoice({ v }: { v: InvoiceView }) {
  const { L } = v;
  const label = "text-[9.5px] font-semibold tracking-[0.16em] text-neutral-500 uppercase";
  return (
    <A4Sheet dir={v.arabic ? "rtl" : "ltr"} className="text-[12px] leading-relaxed">
      <Letterhead firm={v.firm} />
      <section className="mt-6 flex items-end justify-between gap-6">
        <div>
          <p className="text-[24px] font-light tracking-[0.2em] uppercase">{L(v.title)}</p>
          <p className="mt-1 text-[13px] font-semibold tabular-nums" dir="ltr">{v.number}</p>
        </div>
        <dl className="flex gap-8 text-end">
          {v.facts.filter(([name]) => !name.endsWith("Number")).map(([name, value]) => (
            <div key={name}>
              <dt className={label}>{L(name)}</dt>
              <dd className="font-medium tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-6 border-t border-black pt-3">
        <p className={label}>{L(v.partyLabel)}</p>
        <p className="mt-0.5 text-[14px] font-semibold">{v.customerName}</p>
        <p className="text-neutral-700">
          {v.customerPhone ? <span dir="ltr">{v.customerPhone}</span> : null}
          {v.customerPhone && v.projectName ? " · " : null}
          {v.projectName}
        </p>
      </section>

      <table className="mt-6 w-full border-collapse">
        <thead>
          <tr className="border-y border-black">
            <th className={`${label} w-8 py-2 text-start`}>#</th>
            {v.showPhotos ? <th className={`${label} w-16 py-2`}>{L("Photo")}</th> : null}
            <th className={`${label} py-2 text-start`}>{L("Item")}</th>
            <th className={`${label} w-20 py-2 text-center`}>{L("Qty")}</th>
            <th className={`${label} w-24 py-2 text-end`}>{L("Unit Price")}</th>
            <th className={`${label} w-28 py-2 text-end`}>{L("Amount")}</th>
          </tr>
        </thead>
        <tbody>
          {v.rows.map((row, index) => (
            <tr key={row.key} className="break-inside-avoid border-b border-neutral-300">
              <td className="py-2 align-top text-neutral-500 tabular-nums">{String(index + 1).padStart(2, "0")}</td>
              {v.showPhotos ? <td className="py-2 align-top">{photoOf(row)}</td> : null}
              <td className="py-2 pe-3 align-top">{nameOf(row)}</td>
              <td className="py-2 text-center align-top tabular-nums">{row.quantity} {row.uom}</td>
              <td className="py-2 text-end align-top tabular-nums">{row.unitPrice}</td>
              <td className="py-2 text-end align-top tabular-nums">
                {row.total}
                {row.discount ? <span className="block text-[10px] text-neutral-500">−{row.discount}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="mt-6 grid grid-cols-[1fr_68mm] items-start gap-8 break-inside-avoid">
        <div className="space-y-3">
          <div>
            <p className={label}>{L("In Words")}</p>
            <p dir="ltr" className="font-medium">{v.inWords}</p>
          </div>
          {v.notes ? (
            <div>
              <p className={label}>{L("Note")}</p>
              <p className="whitespace-pre-line">{v.notes}</p>
            </div>
          ) : null}
        </div>
        <dl>
          {v.totals.map(([name, value]) => {
            const grand = name === "Grand Total";
            return (
              <div key={name} className={`flex justify-between py-1 ${grand ? "mt-1 border-y-[3px] border-double border-black py-2 text-[15px] font-bold" : ""}`}>
                <dt className={grand ? "" : "text-neutral-600"}>{L(name)}</dt>
                <dd className="tabular-nums">{value}{grand ? <span className="ms-1 text-[11px] font-semibold">{v.currency}</span> : null}</dd>
              </div>
            );
          })}
        </dl>
      </section>

      <ProjectConditions chequeName={v.chequeName} />
      <div className="mt-8 w-[64mm]"><DocBarcode value={v.number} height={32} width={1.4} /></div>
      <PrintFooter firm={v.firm} serif />
    </A4Sheet>
  );
}

// --- 4. Bilingual: every heading in English and Arabic, midnight and gold -------------------------

const ar = (text: string) => PRINT_AR[text] ?? text;

/** A label in English on the left and Arabic on the right. */
function Both({ text, className = "" }: { text: string; className?: string }) {
  return (
    <span className={`flex items-baseline justify-between gap-2 ${className}`}>
      <span>{text}</span>
      <span dir="rtl" className="font-normal normal-case">{ar(text)}</span>
    </span>
  );
}

function BilingualInvoice({ v }: { v: InvoiceView }) {
  const head = "border border-neutral-500 px-2 py-1 text-[10.5px] font-semibold";
  const cell = "border border-neutral-300 px-2 py-1.5 align-top";
  return (
    <A4Sheet className="text-[12.5px] leading-snug">
      <Letterhead firm={v.firm} />
      <div className="mt-3 flex items-center justify-center gap-4">
        <span className="h-px flex-1" style={{ background: GOLD }} />
        <h1 className="text-center text-[19px] font-bold tracking-[0.14em] uppercase" style={{ color: MIDNIGHT }}>
          {v.title} <span className="mx-2" style={{ color: GOLD }}>|</span> <span dir="rtl" className="tracking-normal">{ar(v.title)}</span>
        </h1>
        <span className="h-px flex-1" style={{ background: GOLD }} />
      </div>

      <section className="mt-4 grid grid-cols-2 gap-4">
        <table className="w-full border-collapse">
          <tbody>
            {v.facts.map(([name, value]) => (
              <tr key={name}>
                <td className={`${cell} w-[52%] font-semibold`} style={{ background: GOLD_SOFT }}><Both text={name} /></td>
                <td className={`${cell} font-medium tabular-nums`}>{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="border border-neutral-300">
          <p className="px-3 py-1 text-[11px] font-semibold text-white" style={{ background: MIDNIGHT }}><Both text={v.partyLabel} /></p>
          <div className="px-3 py-2">
            <p className="text-[14px] font-bold">{v.customerName}</p>
            {v.customerPhone ? <p dir="ltr">{v.customerPhone}</p> : null}
            {v.projectName ? <p>{v.projectName}</p> : null}
          </div>
        </div>
      </section>

      <table className="mt-4 w-full border-collapse">
        <thead>
          <tr className="text-white" style={{ background: MIDNIGHT }}>
            <th className={`${head} w-9 text-center`}>#<span className="block font-normal">م</span></th>
            {v.showPhotos ? <th className={`${head} w-16`}>Photo<span className="block font-normal">{ar("Photo")}</span></th> : null}
            <th className={`${head} text-start`}><Both text="Description" /></th>
            <th className={`${head} w-20 text-center`}>Qty<span className="block font-normal">{ar("Qty")}</span></th>
            <th className={`${head} w-24 text-center`}>Unit Price<span className="block font-normal">{ar("Unit Price")}</span></th>
            <th className={`${head} w-28 text-center`}>Amount<span className="block font-normal">{ar("Amount")}</span></th>
          </tr>
        </thead>
        <tbody>
          {v.rows.map((row, index) => (
            <tr key={row.key} className="break-inside-avoid even:bg-neutral-50">
              <td className={`${cell} text-center`}>{index + 1}</td>
              {v.showPhotos ? <td className={cell}>{photoOf(row)}</td> : null}
              <td className={cell}>{nameOf(row)}</td>
              <td className={`${cell} text-center tabular-nums`}>{row.quantity} {row.uom}</td>
              <td className={`${cell} text-end tabular-nums`}>{row.unitPrice}</td>
              <td className={`${cell} text-end tabular-nums`}>
                {row.total}
                {row.discount ? <span className="block text-[10px] text-neutral-600">−{row.discount}</span> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="mt-4 grid grid-cols-[1fr_78mm] items-start gap-4 break-inside-avoid">
        <div className="flex flex-col gap-3">
          <div className="border border-neutral-300 px-3 py-2" style={{ background: GOLD_SOFT }}>
            <Both text="In Words" className="text-[10.5px] font-bold text-neutral-700" />
            <p dir="ltr" className="mt-0.5 font-semibold">{v.inWords}</p>
          </div>
          {v.notes ? (
            <div className="border border-neutral-300 px-3 py-2">
              <Both text="Note" className="text-[10.5px] font-bold text-neutral-700" />
              <p className="mt-0.5 whitespace-pre-line">{v.notes}</p>
            </div>
          ) : null}
        </div>
        <table className="w-full border-collapse">
          <tbody>
            {v.totals.map(([name, value]) => {
              const grand = name === "Grand Total";
              return (
                <tr key={name} className={grand ? "text-white" : ""} style={grand ? { background: MIDNIGHT } : undefined}>
                  <td className={`${cell} ${grand ? "border-neutral-600 font-bold" : "font-medium text-neutral-700"}`}><Both text={name} /></td>
                  <td className={`${cell} w-[30mm] text-end tabular-nums ${grand ? "border-neutral-600 text-[14px] font-bold" : ""}`} style={grand ? { color: "#f3d48b" } : undefined}>{value}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <ProjectConditions chequeName={v.chequeName} />
      <div className="mt-6"><DocBarcode value={v.number} /></div>
      <PrintFooter firm={v.firm} />
    </A4Sheet>
  );
}
