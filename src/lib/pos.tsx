"use client";

import { Printer } from "lucide-react";
import { useEffect, useState } from "react";

import { ReceiptPaper, type ReceiptLang } from "@/components/print-parts";
import { Badge, Button, ErrorBanner, SelectField, TextAreaField, TextField } from "@/components/ui";
import { api, idOrNull, withQuery } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { onSubmit, useAction, useResource } from "@/lib/hooks";
import { decimalsOf, fromMinor, toMinor } from "@/lib/money";
import type { Page, PosMethod, PosSale, Register, Shift } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

export const POS_METHODS: [PosMethod, string][] = [
  ["cash", "Cash"],
  ["knet", "KNET"],
  ["card", "Card"],
  ["link", "Link"],
];

/** Active registers of the current company, narrowed to the chosen branch. */
export function useRegisters() {
  const { company, branch } = useWorkspace();
  const list = useResource<Page<Register>>(
    withQuery("/pos/registers", { company: company.id, branch: branch?.id, is_active: "true", page_size: 100 }),
  );
  return { registers: list.data?.results ?? [], loading: !list.data && !list.error, error: list.error, refresh: list.mutate };
}

export function PosStatus({ status }: { status: string }) {
  const { t } = useWorkspace();
  const map: Record<string, [string, "neutral" | "success" | "warning" | "danger"]> = {
    open: ["Open", "success"],
    closed: ["Closed", "neutral"],
    completed: ["Completed", "success"],
    voided: ["Voided", "danger"],
  };
  const [label, tone] = map[status] ?? [status, "neutral"];
  return <Badge tone={tone}>{t(label)}</Badge>;
}

export function formatTime(value: string | null | undefined, locale: "en" | "ar") {
  if (!value) return "—";
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-KW-u-nu-latn" : "en-GB", { hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

/** "12" for whole units, "2.5" for fractions. */
export function trimQty(value: string) {
  return value.includes(".") ? value.replace(/\.?0+$/, "") : value;
}

// --- Money maths for the cart (BigInt, mirrors the backend's half-up rounding) -----------------

/** n / d rounded half up, for n ≥ 0. */
function divRound(n: bigint, d: bigint) {
  return (n * 2n + d) / (d * 2n);
}

/** Net, VAT and total of one line in minor units. qty has 4 decimals, percents have 2.
 * With `asAmount`, `discount` is money off the whole line instead of a percent. */
export function lineTotals(price: string, quantity: string, discount: string, taxRate: string, decimals: number, asAmount = false) {
  const priceMinor = toMinor(price || "0", decimals);
  const qty = toMinor(quantity || "0", 4);
  const rate = toMinor(taxRate || "0", 2);
  let net: bigint;
  if (asAmount) {
    const gross = divRound(priceMinor * qty, 10000n);
    const off = toMinor(discount || "0", decimals);
    net = off >= gross ? 0n : gross - (off > 0n ? off : 0n);
  } else {
    const disc = toMinor(discount || "0", 2);
    net = divRound(priceMinor * qty * (10000n - disc), 10000n * 10000n);
  }
  const tax = divRound(net * rate, 10000n);
  return { net, tax, total: net + tax };
}

/** Rounds a minor amount up to the next multiple of `step` major units (for quick cash buttons). */
export function roundUpTo(minor: bigint, step: number, decimals: number) {
  const unit = BigInt(step) * 10n ** BigInt(decimals);
  return minor <= 0n ? unit : ((minor + unit - 1n) / unit) * unit;
}

export function minorToInput(minor: bigint, decimals: number) {
  return fromMinor(minor, decimals);
}

// --- Receipt slip -------------------------------------------------------------------------------

/** The 80 mm till receipt, in the Al-Burhan layout (see print-parts). Wrap it in `.print-area`
 * and call window.print() to print only it. */
export function ReceiptSlip({ sale, lang = "ar" }: { sale: PosSale; lang?: ReceiptLang }) {
  const { locale, t } = useWorkspace();
  usePrintOnlyTheSlip();
  const decimals = decimalsOf(sale.currency);
  const paid = sale.payments.filter((payment) => Number(payment.amount) > 0);
  // Change only comes out of cash, so the first cash line shows what was handed over (applied + change).
  const tenderedId = Number(sale.change_given) > 0 ? paid.find((payment) => payment.method === "cash")?.id : undefined;
  const shown = (payment: (typeof paid)[number]) =>
    payment.id === tenderedId ? fromMinor(toMinor(payment.amount, decimals) + toMinor(sale.change_given, decimals), decimals) : payment.amount;
  const gross = sale.lines.reduce((sum, line) => sum + toMinor((Number(line.quantity) * Number(line.unit_price)).toFixed(decimals), decimals), BigInt(0));
  const net = sale.lines.reduce((sum, line) => sum + toMinor(line.net_amount, decimals), BigInt(0));
  return (
    <ReceiptPaper
      number={sale.number}
      date={`${sale.date} ${formatTime(sale.created_at, locale)}`}
      customer={sale.customer_name}
      currency={sale.currency}
      lines={sale.lines.map((line, index) => ({ key: `${line.product}-${index}`, code: line.sku, name: lang === "ar" ? line.name_ar || line.name : line.name, detail: lang === "ar" ? line.category_name_ar || line.name_ar || line.category_name : line.category_name || line.name, quantity: line.quantity, unitPrice: line.unit_price, uom: line.uom, total: line.total_amount }))}
      total={fromMinor(gross, decimals)}
      discount={fromMinor(gross > net ? gross - net : BigInt(0), decimals)}
      tax={sale.tax_total}
      grandTotal={sale.total}
      payments={paid.map((payment) => ({ label: `${payment.method_label}${payment.reference && payment.method !== "cash" ? ` ${payment.reference}` : ""}`, amount: shown(payment) }))}
      change={sale.change_given}
      saleNote={sale.sale_note ?? ""}
      staffNote={sale.staff_note || sale.cashier || ""}
      address={sale.branch_address}
      phone={sale.branch_phone}
      lang={lang}
      banner={sale.status === "voided" ? <div className="mt-3 border border-black py-1 text-center text-xs font-bold tracking-widest uppercase">{t("Voided")}</div> : null}
    />
  );
}

/**
 * Printing a receipt from a screen (the Print button or Ctrl+P): only the slip goes to the
 * printer, once, on a page exactly as long as the slip. Without this the hidden screen behind it
 * still took up pages, so the receipt came out again on every one and the paper ran long.
 */
/** Blank paper after the last line, so the cutter never takes the barcode. */
const TEAR_OFF_MM = 4;

/**
 * Prints a receipt from a small page of its own (a hidden frame holding nothing but the slip), so
 * the paper is exactly as long as the slip. Nothing of the screen behind it (a window, a drawer, a
 * long list) can push the slip down the paper or add pages. Returns false when there is no receipt
 * on screen, so the caller prints the page the usual way.
 */
function printSlipAlone() {
  const areas = document.querySelectorAll<HTMLElement>(".print-area");
  const slip = areas[areas.length - 1]?.querySelector<HTMLElement>(".receipt-slip");
  if (!slip) return false;
  document.getElementById("print-frame")?.remove();
  const frame = document.createElement("iframe");
  frame.id = "print-frame";
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;inset-inline-start:-200mm;top:0;width:80mm;height:10mm;border:0;";
  // The app's own styles (the receipt is drawn with them), then the page rules for the paper.
  const styles = Array.from(document.querySelectorAll('link[rel="stylesheet"], style')).map((node) => node.outerHTML).join("");
  const rules = "html,body{margin:0!important;padding:0!important;height:auto!important;min-height:0!important;background:#fff!important;display:block!important}body::before,body::after{display:none!important}.print-area{position:static!important;width:80mm!important;visibility:visible!important}.print-area *{visibility:visible!important}.receipt-slip{max-width:none!important;border:0!important;border-radius:0!important;padding:1.5mm 3mm 0!important}";
  frame.srcdoc = `<!doctype html><html class="${document.documentElement.className}" dir="ltr"><head><meta charset="utf-8">${styles}<style>${rules}</style><style id="paper">@page{size:80mm 200mm;margin:0}</style></head><body><div class="print-area">${slip.outerHTML}</div></body></html>`;
  frame.onload = async () => {
    const page = frame.contentDocument;
    const view = frame.contentWindow;
    if (!page || !view) return;
    await page.fonts.ready.catch(() => undefined);
    const height = Math.ceil((page.body.scrollHeight * 25.4) / 96) + TEAR_OFF_MM;
    const paper = page.getElementById("paper");
    if (paper) paper.textContent = `@page{size:80mm ${Math.max(height, 40)}mm;margin:0}`;
    view.addEventListener("afterprint", () => window.setTimeout(() => frame.remove(), 500));
    view.focus();
    view.print();
  };
  document.body.appendChild(frame);
  return true;
}

function usePrintOnlyTheSlip() {
  useEffect(() => {
    const clear = () => {
      document.getElementById("print-root")?.remove();
      document.getElementById("print-root-page")?.remove();
      document.documentElement.classList.remove("print-root-on");
    };
    const before = () => {
      clear();
      const areas = document.querySelectorAll<HTMLElement>(".print-area");
      const area = areas[areas.length - 1];
      if (!area || !area.querySelector(".receipt-slip")) return;
      const root = document.createElement("div");
      root.id = "print-root";
      root.appendChild(area.cloneNode(true));
      document.body.appendChild(root);
      // Screen pixels to millimetres, plus a little to tear off.
      const height = Math.ceil((area.getBoundingClientRect().height * 25.4) / 96) + TEAR_OFF_MM;
      const page = document.createElement("style");
      page.id = "print-root-page";
      page.textContent = `@page { size: 80mm ${Math.max(height, 40)}mm; margin: 0; }`;
      document.head.appendChild(page);
      document.documentElement.classList.add("print-root-on");
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", clear);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", clear);
      clear();
    };
  }, []);
}

const RECEIPT_LANG_KEY = "ab_receipt_lang";

/** The receipt's language, remembered on this computer: Arabic unless someone picked English. */
export function useReceiptLang(): [ReceiptLang, (lang: ReceiptLang) => void] {
  const [lang, setLang] = useState<ReceiptLang>(() => (typeof window !== "undefined" && window.localStorage.getItem(RECEIPT_LANG_KEY) === "en" ? "en" : "ar"));
  const choose = (next: ReceiptLang) => {
    setLang(next);
    window.localStorage.setItem(RECEIPT_LANG_KEY, next);
  };
  return [lang, choose];
}

/** Two buttons, English and عربي, that switch the receipt on screen and on paper. */
export function ReceiptLangToggle({ lang, onChange, compact = false }: { lang: ReceiptLang; onChange: (lang: ReceiptLang) => void; compact?: boolean }) {
  const { t } = useWorkspace();
  return (
    <span role="group" aria-label={t("Receipt language")} className={`inline-flex ${compact ? "h-9" : "h-12"} shrink-0 rounded-xl border border-line-strong bg-surface p-0.5`}>
      {(["en", "ar"] as const).map((code) => (
        <button key={code} type="button" aria-pressed={lang === code} onClick={() => onChange(code)} className={`min-w-14 rounded-lg px-3 text-sm font-bold transition-colors ${lang === code ? "bg-panel text-white" : "text-ink-soft hover:text-ink"}`}>
          {code === "en" ? "EN" : "عربي"}
        </button>
      ))}
    </span>
  );
}

export function PrintButton({ className = "" }: { className?: string }) {
  const { t } = useWorkspace();
  return (
    <Button variant="secondary" className={className} onClick={() => { if (!printSlipAlone()) window.print(); }}>
      <Printer aria-hidden className="size-4" />
      {t("Print")}
    </Button>
  );
}

// --- Shift forms (shared by the till and the Shifts page) -------------------------------------

export function OpenShiftForm({ registers, presetRegister, onDone, onCancel }: { registers: Register[]; presetRegister?: Register | null; onDone: (shift: Shift) => void; onCancel: () => void }) {
  const { company, name, t } = useWorkspace();
  const free = registers.filter((item) => !item.open_shift);
  const [registerId, setRegisterId] = useState(presetRegister ? String(presetRegister.id) : free[0] ? String(free[0].id) : "");
  const [openingCash, setOpeningCash] = useState("0");
  const action = useAction();
  const submit = () =>
    action.run(async () => {
      const shift = await api.post<Shift>("/pos/shifts/open", { register: idOrNull(registerId), opening_cash: openingCash || "0" });
      onDone(shift);
    });
  return (
    <form onSubmit={onSubmit(submit)} className="flex flex-col gap-4">
      <ErrorBanner error={action.error} />
      <SelectField label={t("Register")} value={registerId} onChange={(e) => setRegisterId(e.target.value)} error={action.field("register")} required>
        {registers.map((item) => (
          <option key={item.id} value={item.id} disabled={Boolean(item.open_shift)}>
            {item.code} · {name(item)}{item.open_shift ? ` (${t("open")})` : ""}
          </option>
        ))}
      </SelectField>
      <TextField label={`${t("Opening float")} (${company.currency})`} inputMode="decimal" value={openingCash} onChange={(e) => setOpeningCash(e.target.value)} error={action.field("opening_cash")} hint={t("Cash in the drawer before the first sale.")} />
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onCancel}>{t("Cancel")}</Button>
        <Button type="submit" pending={action.pending} disabled={!registerId}>{t("Open shift")}</Button>
      </div>
    </form>
  );
}

export function CloseShiftForm({ shift, onDone, onCancel }: { shift: Shift; onDone: (shift: Shift) => void; onCancel: () => void }) {
  const { company, locale, t } = useWorkspace();
  const decimals = decimalsOf(company.currency);
  const [closingCash, setClosingCash] = useState("");
  const [notes, setNotes] = useState("");
  const action = useAction();
  const expected = toMinor(shift.totals.expected_cash, decimals);
  const counted = closingCash === "" ? null : toMinor(closingCash, decimals);
  const difference = counted === null ? null : counted - expected;
  // A difference over a tenth of the expected cash (and at least 20) is probably a typing slip.
  const big = difference !== null && (difference < 0n ? -difference : difference) > (expected / 10n > toMinor("20", decimals) ? expected / 10n : toMinor("20", decimals));
  const submit = () =>
    action.run(async () => {
      const closed = await api.post<Shift>(`/pos/shifts/${shift.id}/close`, { closing_cash: closingCash || "0", notes });
      onDone(closed);
    });
  return (
    <form onSubmit={onSubmit(submit)} className="flex flex-col gap-4">
      <ErrorBanner error={action.error} />
      <div className="rounded-xl border border-line bg-surface-muted/40 px-4 py-3 text-sm">
        <div className="flex items-center justify-between"><span className="text-ink-soft">{t("Expected cash in drawer")}</span><span className="font-semibold tabular-nums">{formatMoney(shift.totals.expected_cash, company.currency, locale)}</span></div>
        <div className="mt-1 text-xs text-ink-faint">{t("Opening float")} {formatMoney(shift.opening_cash, company.currency, locale)} + {t("cash sales")} {formatMoney(shift.totals.by_method.cash, company.currency, locale)}</div>
      </div>
      <TextField label={`${t("Cash counted")} (${company.currency})`} inputMode="decimal" autoFocus required value={closingCash} onChange={(e) => setClosingCash(e.target.value)} error={action.field("closing_cash")} />
      {difference !== null ? (
        <p className={`text-sm font-medium tabular-nums ${difference === 0n ? "text-ink-soft" : difference < 0n ? "text-danger" : "text-warning"}`}>
          {difference === 0n ? t("Drawer balances.") : difference < 0n ? `${t("Short by")} ${formatMoney(fromMinor(-difference, decimals), company.currency, locale)}` : `${t("Over by")} ${formatMoney(fromMinor(difference, decimals), company.currency, locale)}`}
        </p>
      ) : null}
      {big ? <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{t("That's a big difference. Count the drawer again before closing.")}</p> : null}
      <TextAreaField label={t("Notes")} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} required={difference !== null && difference !== 0n} error={action.field("notes")} hint={difference !== null && difference !== 0n ? t("Explain the difference, e.g. change given by mistake.") : undefined} />
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onCancel}>{t("Cancel")}</Button>
        <Button type="submit" pending={action.pending} disabled={closingCash === "" || (difference !== null && difference !== 0n && !notes.trim())}>{t("Close shift")}</Button>
      </div>
    </form>
  );
}
