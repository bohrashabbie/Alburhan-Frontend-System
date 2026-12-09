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

/** The company banner: its own logo when one is uploaded, otherwise the Al-Burhan letterhead. */
export function Letterhead({ firm, compact = false }: { firm?: Firm | null; compact?: boolean }) {
  const src = firm?.logo_url || "/letterhead/al-burhan.jpg";
  // eslint-disable-next-line @next/next/no-img-element -- a static file or a signed S3 link
  return <img src={src} alt={firm?.legal_name || firm?.name || "Al-Burhan Regional Co."} className={compact ? "mx-auto h-auto w-[62mm]" : "mx-auto h-auto max-h-[30mm] w-full max-w-[165mm] object-contain"} />;
}

export function PrintFooter({ firm, serif = false }: { firm?: Firm | null; serif?: boolean }) {
  const lines = firm?.address
    ? [(firm.legal_name || firm.name).toUpperCase(), firm.address.replace(/\n/g, ", "), [firm.email ? `Email: ${firm.email}` : "", firm.phone ? `Tel: ${firm.phone}` : ""].filter(Boolean).join("   ")]
    : DEFAULT_FOOTER;
  return (
    <footer className={`mt-6 border-t border-neutral-300 pt-1.5 text-center leading-snug ${serif ? "font-serif text-[13px] text-black" : "text-[10px]"}`} style={serif ? undefined : { color: MAROON }}>
      {lines.filter(Boolean).map((line, index) => <p key={line} className={index === 0 && !serif ? "font-bold" : ""}>{line}</p>)}
    </footer>
  );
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

export type ReceiptLine = { key: string | number; code: string; nameAr?: string | null; quantity: string; unitPrice: string; uom: string; total: string };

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
};

/** The fixed texts of the old receipt; they are the same on every till. */
export const RECEIPT_POLICY_AR = "يمكن استبدال المنتجات المباعة وإرجاعها خلال 15 يومًا من تاريخ الشراء، بشرط إرجاعها بحالة صالحة للبيع مع علبة مغلقة";
export const RECEIPT_THANKS_AR = "شكرا للتسوق معنا. ارجوك عد مجددا";

const qty = (value: string) => String(Number(value));
/** 2026-12-07 → 07-12-2026, as the old receipt printed dates. */
const dayFirst = (value: string) => value.replace(/^(\d{4})-(\d{2})-(\d{2})/, "$3-$2-$1");

/** "label: value" with the Arabic label read right to left, as on the old receipt. */
function Labelled({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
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
  return (
    <div className="receipt-slip mx-auto w-full max-w-[80mm] bg-white px-3 py-4 text-[12.5px] leading-[1.6] text-black" dir="ltr">
      <div className="text-center">
        <Letterhead compact />
      </div>
      {props.banner}
      <div className="mt-3">
        <Labelled label="تاريخ">{dayFirst(props.date)}</Labelled>
        <Labelled label="مرجع">{props.number}</Labelled>
        <Labelled label="زبون">{props.customer || "—"}</Labelled>
        {props.paymentNote ? <p>{props.paymentNote}</p> : null}
      </div>
      <div className="mt-2">
        {props.lines.map((line) => (
          <div key={line.key} className={`py-1.5 ${rule}`}>
            <div className="flex justify-between gap-3"><span className="break-all">{line.code}</span><span className="tabular-nums">{money(line.total)}</span></div>
            <div className="tabular-nums">{qty(line.quantity)} X {money(line.unitPrice)} - {line.uom}</div>
            {line.nameAr ? <div dir="rtl" className="text-left text-[11.5px]">{line.nameAr}</div> : null}
          </div>
        ))}
      </div>
      <dl className="tabular-nums">
        <div className={`flex justify-between py-1.5 font-bold ${rule}`}><dt>مجموع</dt><dd>{money(props.total)}</dd></div>
        {Number(props.discount) > 0 ? <div className={`flex justify-between py-1.5 ${rule}`}><dt>خصم</dt><dd>{money(props.discount ?? 0)}</dd></div> : null}
        {Number(props.tax) > 0 ? <div className={`flex justify-between py-1.5 ${rule}`}><dt>ضريبة القيمة المضافة</dt><dd>{money(props.tax ?? 0)}</dd></div> : null}
        <div className={`flex justify-between py-1.5 font-bold ${rule}`}><dt>المجموع الكلي</dt><dd>{money(props.grandTotal)}</dd></div>
      </dl>
      <p dir="rtl" className={`py-1.5 text-center font-bold ${rule}`}>بكلمات : <bdi dir="ltr">{amountInWords(props.grandTotal, props.currency)}</bdi></p>
      {payments.length ? (
        <div className={`py-1.5 text-[12px] ${rule}`}>
          {payments.map((payment, index) => (
            <div key={payment.label + payment.amount} className="grid grid-cols-3 items-center gap-1 tabular-nums">
              <span dir="rtl" className="text-left">دفعت بواسطة: <bdi dir="ltr" className="block">{payment.label}</bdi></span>
              <span dir="rtl" className="text-center">كمية : <bdi dir="ltr">{money(payment.amount)}</bdi></span>
              <span dir="rtl" className="text-right">{index === payments.length - 1 && props.change !== undefined ? <>الباقي : <bdi dir="ltr">{money(props.change)}</bdi></> : null}</span>
            </div>
          ))}
        </div>
      ) : null}
      <p className={`py-1.5 ${rule}`}>Sale Note: {props.saleNote}</p>
      <p className={`py-1.5 ${rule}`}>Staff Note: {props.staffNote ?? ""}</p>
      <p dir="rtl" className={`py-1.5 ${rule}`}>{RECEIPT_POLICY_AR}</p>
      <p dir="rtl" className={`py-1.5 text-center ${rule}`}>{RECEIPT_THANKS_AR}</p>
      {props.address || props.phone ? (
        <div dir="rtl" className={`py-1.5 text-center ${rule}`}>
          {props.address ? <p>عنوان : <bdi dir="ltr">{props.address.replace(/\n/g, ", ")}</bdi></p> : null}
          {props.phone ? <p>رقم الهاتف : <bdi dir="ltr">{props.phone}</bdi></p> : null}
        </div>
      ) : null}
      <div className="pt-2"><DocBarcode value={props.number} width={1.3} height={40} /></div>
    </div>
  );
}
