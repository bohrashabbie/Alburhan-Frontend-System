"use client";

import JsBarcode from "jsbarcode";
import { type ReactNode, useEffect, useRef } from "react";

import { decimalsOf, formatAmount } from "@/lib/money";
import { amountInWords } from "@/lib/words";

/**
 * The pieces of the printed documents, laid out like the prints of the system Al-Burhan used
 * before: the letterhead banner, the maroon footer, the barcode of the document number, and the
 * 80 mm receipt.
 */

export const MAROON = "#7a1f1f";
export const NAVY = "#004a8f";
export const PALE = "#cfdcec";

/** The old system's footer, used until the company's own address is filled in. */
const DEFAULT_FOOTER = ["Al-BURHAN REGIONAL CO.", "OFF. 5, 4th Floor Al-REFAI COMPLEX TUNIS ST. HAWALLY- 30000", "Web: www.alburhan-regional.com   Tel: +965 99935529"];

export type Firm = { name: string; legal_name?: string; address?: string; phone?: string; email?: string; logo_url?: string | null };

/** Al-Burhan's logo lockup (the round "B" with the name in Arabic and English), as printed by the
 * previous system. One file for every printout, so the header is the same everywhere. */
export const LETTERHEAD_SRC = "/letterhead/al-burhan.png";

/** The company header: its own logo when one is uploaded, otherwise the Al-Burhan letterhead,
 * centred over a maroon rule. `compact` is the 80 mm receipt's version, without the rule. */
export function Letterhead({ firm, compact = false }: { firm?: Firm | null; compact?: boolean }) {
  const src = firm?.logo_url || LETTERHEAD_SRC;
  const alt = firm?.legal_name || firm?.name || "Al-Burhan Regional Co.";
  // eslint-disable-next-line @next/next/no-img-element -- a static file or a signed S3 link
  if (compact) return <img src={src} alt={alt} className="mx-auto block h-auto w-[52mm]" />;
  return (
    <header className="pb-2">
      {/* eslint-disable-next-line @next/next/no-img-element -- a static file or a signed S3 link */}
      <img src={src} alt={alt} className="mx-auto block h-[21mm] w-auto max-w-full object-contain" />
      <div className="mt-2.5 h-[2px]" style={{ background: MAROON }} />
    </header>
  );
}

/** The paper of an A4 document. The page itself has no margin, because a browser writes its own
 * lines (the date, the site's name, the web address) in the margins; `A4Sheet` makes the white
 * edge instead. */
export const A4_PAGE = "@page { size: A4; margin: 0; }";

/** One A4 page: on screen a sheet of paper, when printed the page itself. It is at least one page
 * tall, so the footer sits at the bottom of the page however short the document is. The table
 * round it is only for paper: its head and foot are empty and repeat on every page, which keeps
 * the white edge at the top and bottom of each one (see A4_PAGE). */
export function A4Sheet({ children, className = "", dir = "ltr" }: { children: ReactNode; className?: string; dir?: "ltr" | "rtl" }) {
  return (
    <table className="block w-full border-collapse print:table">
      <thead aria-hidden className="hidden print:table-header-group"><tr><td className="h-[10mm] p-0" /></tr></thead>
      <tbody className="block print:table-row-group">
        <tr className="block print:table-row">
          <td className="block p-0 print:table-cell print:px-[10mm]">
            <article
              dir={dir}
              className={`mx-auto flex min-h-[297mm] w-full max-w-[210mm] flex-col bg-white px-[12mm] py-[10mm] text-black shadow-[0_1px_4px_rgba(0,0,0,0.15)] print:min-h-[275mm] print:max-w-none print:p-0 print:shadow-none ${className}`}
            >
              {children}
            </article>
          </td>
        </tr>
      </tbody>
      <tfoot aria-hidden className="hidden print:table-footer-group"><tr><td className="h-[10mm] p-0" /></tr></tfoot>
    </table>
  );
}

/** The part of a screen that prints by itself on A4 (a statement, a report, a form), with the
 * menus left out. Like `A4Sheet` it keeps the browser's own lines off the paper and makes the
 * white edge itself. `title` is the name the PDF is saved under. */
export function PrintSheet({ children, title, landscape = false, className = "" }: { children: ReactNode; title: string; landscape?: boolean; className?: string }) {
  useEffect(() => {
    let screenTitle: string | null = null;
    const before = () => {
      screenTitle ??= document.title;
      document.title = title;
    };
    const after = () => {
      if (screenTitle !== null) document.title = screenTitle;
      screenTitle = null;
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
      after();
    };
  }, [title]);
  return (
    <div className="print-sheet print-sheet-a4">
      <style>{landscape ? "@page { size: A4 landscape; margin: 0; }" : A4_PAGE}</style>
      {/* A table only on paper, and made of divs, so the screens' table colours leave it alone. */}
      <div className="print:table print:w-full">
        <div aria-hidden className="hidden break-inside-avoid print:table-header-group"><div className="h-[10mm]" /></div>
        <div className="print:table-row-group">
          <div className="print:table-row">
            <div className="print:table-cell print:px-[10mm]"><div className={className}>{children}</div></div>
          </div>
        </div>
        <div aria-hidden className="hidden break-inside-avoid print:table-footer-group"><div className="h-[10mm]" /></div>
      </div>
    </div>
  );
}

export function PrintFooter({ firm, serif = false }: { firm?: Firm | null; serif?: boolean }) {
  const lines = firm?.address
    ? [(firm.legal_name || firm.name).toUpperCase(), firm.address.replace(/\n/g, ", "), [firm.email ? `Email: ${firm.email}` : "", firm.phone ? `Tel: ${firm.phone}` : ""].filter(Boolean).join("   ")]
    : DEFAULT_FOOTER;
  return (
    <footer className="mt-auto break-inside-avoid pt-6">
      <div className="h-[2px]" style={{ background: MAROON }} />
      <div className={`pt-1.5 text-center leading-snug ${serif ? "font-serif text-[12px] text-black" : "text-[10px]"}`} style={serif ? undefined : { color: MAROON }}>
        {lines.filter(Boolean).map((line, index) => <p key={line} className={index === 0 ? "font-bold" : ""}>{line}</p>)}
      </div>
    </footer>
  );
}

/** A document's title under the letterhead: maroon capitals, spaced, as on Al-Burhan's sheets. */
export function DocTitle({ children }: { children: ReactNode }) {
  return <h1 className="mt-3 text-center text-[19px] font-bold tracking-[0.18em] uppercase" style={{ color: MAROON }}>{children}</h1>;
}

/** CODE128 barcode of the document number, as printed under every old invoice. */
export function DocBarcode({ value, width = 1.6, height = 42 }: { value: string; width?: number; height?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!ref.current || !value) return;
    try {
      JsBarcode(ref.current, value, { format: "CODE128", height, width, margin: 0, displayValue: false });
    } catch {
      ref.current.replaceChildren();
    }
  }, [value, width, height]);
  return <svg ref={ref} aria-label={value} className="mx-auto block max-w-full" />;
}

/** `detail` is the third line of an item: its category, in the receipt's language. */
export type ReceiptLine = { key: string | number; code: string; /** The item's name, printed under its code. */ name?: string | null; detail?: string | null; quantity: string; unitPrice: string; uom: string; total: string };
export type ReceiptLang = "ar" | "en";

export type ReceiptProps = {
  number: string;
  date: string;
  customer: string;
  currency: string;
  lines: ReceiptLine[];
  total: string;
  discount?: string;
  tax?: string;
  grandTotal: string;
  payments?: { label: string; amount: string }[];
  change?: string;
  paymentNote?: string;
  saleNote?: string;
  staffNote?: string;
  address?: string;
  phone?: string;
  banner?: ReactNode;
  /** Arabic (the shops' usual receipt) or English. */
  lang?: ReceiptLang;
};

/** The fixed texts of the old receipt; they are the same on every till. */
export const RECEIPT_POLICY_AR = "يمكن استبدال المنتجات المباعة وإرجاعها خلال 15 يومًا من تاريخ الشراء، بشرط إرجاعها بحالة صالحة للبيع مع علبة مغلقة";
export const RECEIPT_THANKS_AR = "شكرا للتسوق معنا. ارجوك عد مجددا";

const qty = (value: string) => String(Number(value));
/** 2026-12-07 → 07-12-2026, as the old receipt printed dates. */
const dayFirst = (value: string) => value.replace(/^(\d{4})-(\d{2})-(\d{2})/, "$3-$2-$1");

const RECEIPT_WORDS: Record<ReceiptLang, Record<string, string>> = {
  ar: {
    date: "تاريخ", reference: "مرجع", customer: "زبون", total: "مجموع", discount: "خصم", vat: "ضريبة القيمة المضافة",
    grand: "المجموع الكلي", words: "بكلمات", paidBy: "دفعت بواسطة", amount: "كمية", change: "الباقي",
    saleNote: "ملاحظة البيع", staffNote: "ملاحظة الموظف", address: "عنوان", phone: "رقم الهاتف",
    policy: RECEIPT_POLICY_AR, thanks: RECEIPT_THANKS_AR,
  },
  en: {
    date: "Date", reference: "Reference", customer: "Customer", total: "Total", discount: "Discount", vat: "VAT",
    grand: "Grand total", words: "In words", paidBy: "Paid by", amount: "Amount", change: "Change",
    saleNote: "Sale note", staffNote: "Staff note", address: "Address", phone: "Phone",
    policy: "Goods sold can be exchanged or returned within 15 days of purchase, in saleable condition with the box sealed.",
    thanks: "Thank you for shopping with us. Please come again.",
  },
};

/** "label: value"; in Arabic the label reads right to left, as on the old receipt. */
function Labelled({ label, children, className = "", lang = "ar" }: { label: string; children: ReactNode; className?: string; lang?: ReceiptLang }) {
  if (lang === "en") return <p className={className}>{label}: {children}</p>;
  return (
    <p dir="rtl" className={`text-left ${className}`}>
      {label}: <bdi dir="ltr">{children}</bdi>
    </p>
  );
}

/** The 80 mm receipt exactly as the previous system printed it: date, reference and customer,
 * each item as its code, "qty X price - unit" and its Arabic name, the totals and the amount in
 * words, how it was paid, the notes, the fixed return policy and thanks in Arabic, and the
 * branch address and phone. The header and footer are fixed: tills can't change them. */
export function ReceiptPaper(props: ReceiptProps) {
  const decimals = decimalsOf(props.currency);
  const money = (value: string | number) => formatAmount(String(value), decimals);
  const rule = "border-b border-dotted border-neutral-300";
  const payments = props.payments ?? [];
  const lang = props.lang ?? "ar";
  const w = RECEIPT_WORDS[lang];
  const rtl = lang === "ar" ? "rtl" : "ltr";
  return (
    <div className="receipt-slip mx-auto w-full max-w-[80mm] bg-white px-3 py-2 text-[12.5px] leading-[1.35] text-black" dir="ltr">
      <div className="text-center">
        <Letterhead compact />
      </div>
      {props.banner}
      <div className="mt-1.5">
        <Labelled lang={lang} label={w.date}>{dayFirst(props.date)}</Labelled>
        <Labelled lang={lang} label={w.reference}>{props.number}</Labelled>
        <Labelled lang={lang} label={w.customer}>{props.customer || "—"}</Labelled>
        {props.paymentNote ? <p>{props.paymentNote}</p> : null}
      </div>
      <div className="mt-1">
        {props.lines.map((line) => (
          <div key={line.key} className={`py-1 ${rule}`}>
            <div className="flex justify-between gap-3"><span className="break-all">{line.code}</span><span className="tabular-nums">{money(line.total)}</span></div>
            {line.name && line.name !== line.code ? <div className="font-semibold">{line.name}</div> : null}
            <div className="tabular-nums">{qty(line.quantity)} X {money(line.unitPrice)} - {line.uom}</div>
            {line.detail ? <div dir={rtl} className="text-left text-[11.5px]">{line.detail}</div> : null}
          </div>
        ))}
      </div>
      <dl className="tabular-nums">
        <div className={`flex justify-between py-0.5 font-bold ${rule}`}><dt>{w.total}</dt><dd>{money(props.total)}</dd></div>
        {Number(props.discount) > 0 ? <div className={`flex justify-between py-0.5 ${rule}`}><dt>{w.discount}</dt><dd>{money(props.discount ?? 0)}</dd></div> : null}
        {Number(props.tax) > 0 ? <div className={`flex justify-between py-0.5 ${rule}`}><dt>{w.vat}</dt><dd>{money(props.tax ?? 0)}</dd></div> : null}
        <div className={`flex justify-between py-0.5 font-bold ${rule}`}><dt>{w.grand}</dt><dd>{money(props.grandTotal)}</dd></div>
      </dl>
      <p dir={rtl} className={`py-0.5 text-center font-bold ${rule}`}>{w.words} : <bdi dir="ltr">{amountInWords(props.grandTotal, props.currency)}</bdi></p>
      {payments.length ? (
        <div className={`py-0.5 text-[12px] ${rule}`}>
          {payments.map((payment, index) => (
            <div key={payment.label + payment.amount} className="grid grid-cols-3 items-center gap-1 tabular-nums">
              <span dir={rtl} className="text-left">{w.paidBy}: <bdi dir="ltr" className="block">{payment.label}</bdi></span>
              <span dir={rtl} className="text-center">{w.amount} : <bdi dir="ltr">{money(payment.amount)}</bdi></span>
              <span dir={rtl} className="text-right">{index === payments.length - 1 && props.change !== undefined ? <>{w.change} : <bdi dir="ltr">{money(props.change)}</bdi></> : null}</span>
            </div>
          ))}
        </div>
      ) : null}
      {/* A note that was not written takes no paper. */}
      {props.saleNote ? <p className={`py-0.5 ${rule}`}>{w.saleNote}: {props.saleNote}</p> : null}
      {props.staffNote ? <p className={`py-0.5 ${rule}`}>{w.staffNote}: {props.staffNote}</p> : null}
      <p dir={rtl} className={`py-0.5 text-[11.5px] ${rule}`}>{w.policy}</p>
      <p dir={rtl} className={`py-0.5 text-center ${rule}`}>{w.thanks}</p>
      {props.address || props.phone ? (
        <div dir={rtl} className={`py-0.5 text-center ${rule}`}>
          {props.address ? <p>{w.address} : <bdi dir="ltr">{props.address.replace(/\n/g, ", ")}</bdi></p> : null}
          {props.phone ? <p>{w.phone} : <bdi dir="ltr">{props.phone}</bdi></p> : null}
        </div>
      ) : null}
      <div className="pt-1.5"><DocBarcode value={props.number} width={1.3} height={30} /></div>
    </div>
  );
}
