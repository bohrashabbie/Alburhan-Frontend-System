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
export const RETURN_POLICY = "Sold products can be exchanged and returned within 15 days from the date of purchase, if returned in saleable condition with sealed box.";
export const THANK_YOU = "Thank you for shopping with us. Please come again.";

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

export type ReceiptLine = { key: string | number; name: string; quantity: string; unitPrice: string; uom: string; category?: string | null; total: string };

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
  header?: string;
  footer?: string;
  banner?: ReactNode;
};

const qty = (value: string) => String(Number(value));

/** The 80 mm receipt in the old layout: each item with "qty X price - unit" and its category,
 * the total in words, how it was paid, the return policy, and the branch address. */
export function ReceiptPaper(props: ReceiptProps) {
  const decimals = decimalsOf(props.currency);
  const money = (value: string | number) => formatAmount(String(value), decimals);
  const rule = "border-b border-dotted border-neutral-300";
  return (
    <div className="receipt-slip mx-auto w-full max-w-[80mm] bg-white px-3 py-4 text-[12.5px] leading-[1.55] text-black">
      <div className="text-center">
        <Letterhead compact />
        {props.header ? <p className="mt-1 text-[11px] whitespace-pre-line">{props.header}</p> : null}
      </div>
      {props.banner}
      <div className="mt-3">
        <p>Date: {props.date}</p>
        <p>Invoice No.: {props.number}</p>
        <p>Customer: {props.customer || "—"}</p>
        {props.paymentNote ? <p>{props.paymentNote}</p> : null}
      </div>
      <div className="mt-2">
        {props.lines.map((line) => (
          <div key={line.key} className={`py-1.5 ${rule}`}>
            <div className="flex justify-between gap-3"><span className="break-words">{line.name}</span><span className="tabular-nums">{money(line.total)}</span></div>
            <div className="tabular-nums">{qty(line.quantity)} X {money(line.unitPrice)} - {line.uom}</div>
            {line.category ? <div className="text-[10.5px] uppercase">{line.category}</div> : null}
          </div>
        ))}
      </div>
      <dl className="tabular-nums">
        <div className={`flex justify-between py-1.5 font-bold ${rule}`}><dt>Total</dt><dd>{money(props.total)}</dd></div>
        {Number(props.discount) > 0 ? <div className={`flex justify-between py-1.5 ${rule}`}><dt>Discount</dt><dd>{money(props.discount ?? 0)}</dd></div> : null}
        {Number(props.tax) > 0 ? <div className={`flex justify-between py-1.5 ${rule}`}><dt>VAT</dt><dd>{money(props.tax ?? 0)}</dd></div> : null}
        <div className={`flex justify-between py-1.5 font-bold ${rule}`}><dt>Grand Total</dt><dd>{money(props.grandTotal)}</dd></div>
      </dl>
      <p className={`py-1.5 text-center font-bold ${rule}`}>In Words : {amountInWords(props.grandTotal, props.currency)}</p>
      {props.payments?.length ? (
        <div className="bg-neutral-200 px-1.5 py-1.5 text-[12px]">
          {props.payments.map((payment) => (
            <div key={payment.label + payment.amount} className="flex justify-between gap-2 tabular-nums"><span>Paid By : {payment.label}</span><span>Amount : {money(payment.amount)}</span></div>
          ))}
          {props.change !== undefined ? <div className="text-end tabular-nums">Change : {money(props.change)}</div> : null}
        </div>
      ) : null}
      <p className={`py-1.5 ${rule}`}>Sale Note: {props.saleNote}</p>
      {props.staffNote !== undefined ? <p className={`py-1.5 ${rule}`}>Staff Note: {props.staffNote}</p> : null}
      <p className={`py-1.5 ${rule}`}>{props.footer || RETURN_POLICY}</p>
      <p className={`py-1.5 text-center ${rule}`}>{THANK_YOU}</p>
      {props.address || props.phone ? (
        <div className={`py-1.5 text-center ${rule}`}>
          {props.address ? <p>Address : {props.address.replace(/\n/g, ", ")}</p> : null}
          {props.phone ? <p>Phone Number : {props.phone}</p> : null}
        </div>
      ) : null}
      <div className="pt-2"><DocBarcode value={props.number} width={1.3} height={40} /></div>
    </div>
  );
}
