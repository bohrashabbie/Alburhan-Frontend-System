"use client";

import { Banknote, Clock, CreditCard, LayoutGrid, Link2, Maximize, Minus, Package, PauseCircle, Plus, Printer, ReceiptText, ScanBarcode, Search, PackagePlus, ShoppingBag, Star, Store, Tag, Trash2, Target, TrendingUp, Undo2, UserRound, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { type CSSProperties, type KeyboardEvent, type ReactNode, useDeferredValue, useEffect, useRef, useState } from "react";

import { TargetBar } from "@/components/target-bar";
import { CustomerPhone, CustomerPicker } from "@/components/customer-picker";
import { PhoneField } from "@/components/phone-field";
import { ManualProduct } from "@/components/manual-product";
import { LegacyDetails } from "@/components/previous-system";
import type { ReceiptLang } from "@/components/print-parts";
import { Button, ButtonLink, ErrorBanner, IconButton, Loading, Modal, SelectField, TextField } from "@/components/ui";
import { api, withQuery } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { newestFirst } from "@/lib/inventory";
import { useAction, useResource } from "@/lib/hooks";
import { decimalsOf, formatAmount, fromMinor, toMinor } from "@/lib/money";
import { formatTime, lineTotals, POS_METHODS, PrintButton, ReceiptLangToggle, ReceiptSlip, trimQty, useReceiptLang, useRegisters } from "@/lib/pos";
import { today } from "@/lib/sales";
import type { Customer, CustomerGroup, LegacyDocument, Page, PosCatalog, PosMethod, PosProduct, PosSale, Register, StoreStock } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

/** One product of the sale. The discount is for the whole sale; stores are chosen at the end. */
/** `price` is what the salesperson typed; without it the listed price is used. */
type CartLine = { product: PosProduct; quantity: string; price?: string };
const priceOf = (line: CartLine) => line.price ?? line.product.price;
type OrderDiscount = { mode: "percent" | "amount"; value: string };

/** A sale put aside to serve the next customer, kept on this computer until it is taken up again. */
type HeldSale = { at: string; cart: CartLine[]; customer: Customer | null };
const heldKey = (register: number) => `ab_held_sales_${register}`;
function readHeld(register: number): HeldSale[] {
  try {
    return JSON.parse(window.localStorage.getItem(heldKey(register)) ?? "[]") as HeldSale[];
  } catch {
    return [];
  }
}

/** The sale on the screen, kept on this computer as it is made, so leaving the till (another
 * page, a refresh, the computer closing) and coming back finds it as it was. */
type Draft = { savedOn: string; cart: CartLine[]; customer: Customer | null; reference: string; billDate: string; discount: OrderDiscount; shipping: string; sample: boolean };
const draftKey = (register: number) => `ab_till_draft_${register}`;
function readDraft(register: number): Draft | null {
  if (typeof window === "undefined") return null;
  try {
    const draft = JSON.parse(window.localStorage.getItem(draftKey(register)) ?? "null") as Draft | null;
    return draft && Array.isArray(draft.cart) ? draft : null;
  } catch {
    return null;
  }
}

const CARD = "rounded-2xl border border-line bg-surface shadow-[0_1px_2px_rgb(74_20_24/0.04),0_18px_40px_-24px_rgb(74_20_24/0.2)]";

/** A centred message with one action, for the till's "nothing to sell with yet" states. */
function TillNotice({ icon, title, description, action }: { icon: ReactNode; title: string; description: string; action?: ReactNode }) {
  return (
    <div className={`${CARD} flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center`}>
      <span className="flex size-16 items-center justify-center rounded-2xl bg-accent-soft text-link">{icon}</span>
      <h2 className="text-lg font-bold">{title}</h2>
      <p className="max-w-md text-sm text-ink-soft">{description}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

// --- Showroom bar, then the till ------------------------------------------------------------------

/** The till this computer last sold on, when the person can sell on more than one. */
const TILL_KEY = "ab_till";
type TodayFigures = { sales_count: number; sales_total: string; profit: string; /** The shop's target of the month, once one is set. */ month_target: string | null; month_total: string | null; month_returned: string | null };

const reached = (today: TodayFigures) => Math.round((Number(today.month_total) / Number(today.month_target)) * 100);

/**
 * The till: a showroom bar with today's figures, then the sale and the products side by side. Staff
 * never open, close or pick a register: the till of their branch is used and the first sale of the
 * day opens its session on the server. On a computer it fills the window exactly (`offset` is the
 * height taken by whatever is above and below it), so the pay buttons never leave the screen and
 * only the two lists scroll. Used by the ERP's POS area and the stand-alone POS website (/till).
 */
export function TillScreen({ offset = "4rem", fullScreenHref }: { offset?: string; fullScreenHref?: string }) {
  const { can, isAdmin, t } = useWorkspace();
  const { registers, loading, error } = useRegisters();
  const [choice, setChoice] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    const saved = Number(window.localStorage.getItem(TILL_KEY));
    return Number.isFinite(saved) && saved > 0 ? saved : null;
  });
  const register = registers.find((item) => item.id === choice) ?? registers[0] ?? null;
  const today = useResource<TodayFigures>(register ? `/pos/registers/${register.id}/today` : null);
  const [showToday, setShowToday] = useState(false);
  const [receiptLang, setReceiptLang] = useReceiptLang();
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const pick = (id: number) => {
    setChoice(id);
    try {
      window.localStorage.setItem(TILL_KEY, String(id));
    } catch {
      // Private window: the choice lasts until the page closes.
    }
  };

  if (loading) return <Loading label={t("Loading…")} />;
  if (error) return <ErrorBanner error={error} />;
  if (!register) {
    return (
      <TillNotice
        icon={<Store aria-hidden className="size-8" strokeWidth={1.6} />}
        title={t("Selling isn't set up for this branch yet.")}
        description={t("Ask the administrator to set up the till for this branch.")}
        action={can("pos.register.create") ? <ButtonLink href="/pos/registers">{t("Set up the till")}</ButtonLink> : undefined}
      />
    );
  }

  return (
    <div className="flex flex-col gap-2 lg:h-[calc(100dvh-var(--till-offset))] lg:min-h-[30rem]" style={{ "--till-offset": offset } as CSSProperties}>
      <TillBar slot={setSlot} fullScreenHref={fullScreenHref} registers={registers} register={register} today={today.data ?? null} receiptLang={receiptLang} onReceiptLang={setReceiptLang} onPick={pick} onToday={() => setShowToday(true)} />
      <Till key={register.id} slot={slot} register={register} receiptLang={receiptLang} onReceiptLang={setReceiptLang} onSold={() => today.mutate()} />
      {showToday ? <TodayModal register={register} showProfit={isAdmin} onClose={() => setShowToday(false)} /> : null}
    </div>
  );
}

/** One of today's figures; pressing it opens the day's summary. */
function Stat({ icon, label, value, tone, className = "", onClick }: { icon: ReactNode; label: string; value: ReactNode; tone: string; className?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`h-9 shrink-0 items-center gap-2 rounded-lg px-2.5 text-start transition-[filter] hover:brightness-[0.96] ${tone} ${className}`}>
      {icon}
      <span className="flex items-baseline gap-1.5">
        <span className="text-xs font-medium opacity-80">{label}</span>
        <span className="text-sm font-bold tabular-nums">{value}</span>
      </span>
    </button>
  );
}

function TillBar({ registers, register, today, receiptLang, onReceiptLang, onPick, onToday, fullScreenHref, slot }: { slot?: (node: HTMLDivElement | null) => void; fullScreenHref?: string; registers: Register[]; register: Register; today: TodayFigures | null; receiptLang: ReceiptLang; onReceiptLang: (lang: ReceiptLang) => void; onPick: (id: number) => void; onToday: () => void }) {
  const { company, locale, name, t } = useWorkspace();
  return (
    <div className="@container shrink-0">
      <div className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-1.5 py-1 text-sm whitespace-nowrap shadow-[0_1px_2px_rgb(74_20_24/0.04)]">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-on-accent"><Store className="size-4.5" strokeWidth={1.8} /></span>
        <span className="flex shrink-0 items-center gap-1.5 pe-1">
          <span className="hidden text-xs text-ink-soft @[90rem]:inline">{t("Selling at")}</span>
          {registers.length > 1 ? (
            <select aria-label={t("Selling at")} value={String(register.id)} onChange={(e) => onPick(Number(e.target.value))} className="h-8 max-w-[15rem] cursor-pointer truncate rounded-md bg-transparent pe-1 text-sm font-bold">
              {registers.map((item) => <option key={item.id} value={item.id}>{name(item)}</option>)}
            </select>
          ) : (
            <span className="max-w-[15rem] truncate font-bold">{name(register)}</span>
          )}
        </span>
        {today ? (
          <>
            <Stat className="hidden @2xl:flex" tone="bg-surface-muted text-ink" icon={<ReceiptText aria-hidden className="size-4.5 text-ink-soft" />} label={t("Sales today")} value={today.sales_count} onClick={onToday} />
            <Stat className="hidden @lg:flex" tone="bg-gold-soft text-gold-strong" icon={<TrendingUp aria-hidden className="size-4.5" />} label={t("Today's sale")} value={formatMoney(today.sales_total, company.currency, locale)} onClick={onToday} />
            {/* The percentage alone where the bar is short; the amounts too on a wide screen. */}
            {today.month_target ? <Stat className="hidden @[82rem]:flex" tone={reached(today) >= 100 ? "bg-success-soft text-success" : "bg-accent-soft text-accent-strong"} icon={<Target aria-hidden className="size-4.5" />} label={t("Month target")} value={<><span className="hidden @[108rem]:inline">{formatAmount(today.month_total!, 0)} / {formatAmount(today.month_target, 0)} · </span>{reached(today)}%</>} onClick={onToday} /> : null}
          </>
        ) : null}
        <span className="flex-1" />
        {/* Recent sales, Replace and Last receipt: the till puts them here, out of the sale's way. */}
        <div ref={slot} className="flex shrink-0 items-center gap-1.5" />
        <span title={t("Receipt language")} className="hidden @3xl:inline-flex"><ReceiptLangToggle compact lang={receiptLang} onChange={onReceiptLang} /></span>
        {fullScreenHref ? (
          <a href={fullScreenHref} target="_blank" rel="noopener" className="hidden h-9 shrink-0 items-center gap-1.5 rounded-lg border border-line-strong px-2.5 text-[13px] font-semibold text-ink transition-colors hover:bg-surface-muted @[96rem]:flex"><Maximize aria-hidden className="size-4" />{t("Open full-screen till")}</a>
        ) : null}
        <button type="button" title={t("Full screen")} aria-label={t("Full screen")} onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())} className="hidden size-9 shrink-0 items-center justify-center rounded-lg border border-line-strong text-ink-soft transition-colors hover:bg-surface-muted hover:text-ink @lg:flex">
          <Maximize aria-hidden className="size-4.5" />
        </button>
      </div>
    </div>
  );
}

// --- The till: the sale on the start side, products on the end side ------------------------------
// The sale keeps the place it had on the till Al-Burhan's shops used before (customer, the lines,
// Cash / KNET / Link along the bottom); the products get the rest of the window, with the search
// and the categories right above them. One Finalize window takes the payment, the notes and which
// store each product is taken from.

const round = (value: bigint, divisor: bigint) => (value + divisor / 2n) / divisor;

/** What the sale comes to: the discount is for the whole sale and is spread over the lines. */
function figure(cart: CartLine[], discount: OrderDiscount, shipping: string, taxRate: string, decimals: number, sample: boolean) {
  const rate = toMinor(taxRate || "0", 2);
  const gross = cart.map((line) => lineTotals(priceOf(line) || "0", line.quantity, "0", "0", decimals).net);
  const grossTotal = gross.reduce((sum, value) => sum + value, 0n);
  let off = 0n;
  if (sample) off = grossTotal;
  else if (discount.value.trim()) {
    off = discount.mode === "percent" ? round(grossTotal * toMinor(discount.value, 2), 10000n) : toMinor(discount.value, decimals);
    if (off < 0n) off = 0n;
    if (off > grossTotal) off = grossTotal;
  }
  let left = off;
  const offs = gross.map((value, index) => {
    const share = index === gross.length - 1 || grossTotal === 0n ? left : (off * value) / grossTotal;
    const taken = share > value ? value : share;
    left -= taken;
    return taken;
  });
  const ship = sample || !shipping.trim() ? 0n : toMinor(shipping, decimals);
  const tax = gross.reduce((sum, value, index) => sum + round((value - offs[index]) * rate, 10000n), 0n) + round(ship * rate, 10000n);
  return { gross, grossTotal, off, offs, ship, tax, total: grossTotal - off + ship + tax };
}

const PAY_STYLE: Record<"cash" | "knet" | "link", string> = {
  cash: "bg-gold text-white shadow-[0_8px_18px_-8px_rgb(173_127_34/0.7)] hover:bg-gold-strong",
  knet: "bg-ink text-white shadow-[0_8px_18px_-8px_rgb(74_20_24/0.6)] hover:bg-ink/85",
  link: "bg-accent text-on-accent shadow-[0_8px_18px_-8px_rgb(138_24_28/0.6)] hover:bg-accent-strong",
};
const PAY_ICON: Record<PosMethod, typeof Banknote> = { cash: Banknote, knet: CreditCard, card: CreditCard, link: Link2, gift_card: CreditCard };

/** A product's photo, or a tinted box when it has none (one tint per category, so shelves of the
 * same kind look alike). */
function Thumb({ product, className, icon = "size-8" }: { product: PosProduct; className: string; icon?: string }) {
  if (product.image) {
    // eslint-disable-next-line @next/next/no-img-element -- signed S3 link
    return <img src={product.image} alt="" loading="lazy" className={`${className} bg-white object-contain`} />;
  }
  return (
    <span aria-hidden className={`${className} pos-thumb flex items-center justify-center text-ink-faint`}>
      <Package className={icon} strokeWidth={1.3} />
    </span>
  );
}

function Till({ register, receiptLang, onReceiptLang, onSold, slot }: { slot: HTMLDivElement | null; register: Register; receiptLang: ReceiptLang; onReceiptLang: (lang: ReceiptLang) => void; onSold: () => void }) {
  const { company, locale, name, can, isAdmin, t } = useWorkspace();
  const decimals = decimalsOf(company.currency);
  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search);
  const [category, setCategory] = useState<number | null>(null);
  const [brand, setBrand] = useState<number | null>(null);
  const [featured, setFeatured] = useState(false);
  const catalog = useResource<PosCatalog>(withQuery(`/pos/registers/${register.id}/catalog`, { search: deferred.trim(), category, brand, featured: featured ? "1" : undefined, limit: 120 }));
  const taxRate = catalog.data?.tax_rate ?? "0";
  // An unfinished sale left on this computer comes back as it was.
  const [draft] = useState(() => readDraft(register.id));
  const [cart, setCart] = useState<CartLine[]>(draft?.cart ?? []);
  const [customer, setCustomer] = useState<Customer | null>(draft?.customer ?? null);
  const [reference, setReference] = useState(draft?.reference ?? "");
  // The bill's date, as on the previous system's till: today unless the cashier picks an earlier
  // day. A sale left yesterday on "today" comes back on today, not on yesterday.
  const [billDate, setBillDate] = useState(draft && draft.billDate !== draft.savedOn ? draft.billDate : today());
  const [discount, setDiscount] = useState<OrderDiscount>(draft?.discount ?? { mode: "amount", value: "" });
  const [shipping, setShipping] = useState(draft?.shipping ?? "");
  const [sample, setSample] = useState(draft?.sample ?? false);
  useEffect(() => {
    try {
      if (!cart.length && !customer && !reference) window.localStorage.removeItem(draftKey(register.id));
      else window.localStorage.setItem(draftKey(register.id), JSON.stringify({ savedOn: today(), cart, customer, reference, billDate, discount, shipping, sample } satisfies Draft));
    } catch {
      // Private window: the sale lives until the page closes.
    }
  }, [register.id, cart, customer, reference, billDate, discount, shipping, sample]);
  const [newProduct, setNewProduct] = useState<string | null>(null);
  const [paying, setPaying] = useState<"cash" | "knet" | "link" | null>(null);
  const [done, setDone] = useState<PosSale | null>(null);
  const [lastSale, setLastSale] = useState<PosSale | null>(null);
  const [panel, setPanel] = useState<"categories" | "brands" | "customer" | "sales" | "replace" | "held" | null>(null);
  // Read once when the till opens (it only ever renders in the browser, after the register loads).
  const [held, setHeld] = useState<HeldSale[]>(() => (typeof window === "undefined" ? [] : readHeld(register.id)));
  // The lists stay as they were while a search or filter is loading, so nothing jumps.
  const [lists, setLists] = useState<{ categories: PosCatalog["categories"]; brands: NonNullable<PosCatalog["brands"]> }>({ categories: [], brands: [] });
  if (catalog.data && catalog.data.categories !== lists.categories) setLists({ categories: catalog.data.categories, brands: catalog.data.brands ?? [] });
  const searchBox = useRef<HTMLInputElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    rail.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [category, featured, lists]);
  const money = (minor: bigint) => formatAmount(fromMinor(minor, decimals), decimals);

  const saveHeld = (next: HeldSale[]) => {
    setHeld(next);
    try {
      window.localStorage.setItem(heldKey(register.id), JSON.stringify(next));
    } catch {
      // Private window: the list lives until the page closes.
    }
  };
  const clear = () => {
    setCart([]);
    setCustomer(null);
    setReference("");
    setBillDate(today());
    setDiscount({ mode: "amount", value: "" });
    setShipping("");
    setSample(false);
  };
  const hold = () => {
    saveHeld([{ at: new Date().toISOString(), cart, customer }, ...held]);
    clear();
  };
  const resume = (index: number) => {
    const sale = held[index];
    saveHeld(cart.length ? [{ at: new Date().toISOString(), cart, customer }, ...held.filter((_, i) => i !== index)] : held.filter((_, i) => i !== index));
    setCart(sale.cart.map((line) => ({ product: line.product, quantity: line.quantity, price: line.price })));
    setCustomer(sale.customer);
    setPanel(null);
  };

  const products = catalog.data?.products ?? [];
  const { categories, brands } = lists;
  const inCart = (product: PosProduct) => cart.find((line) => line.product.id === product.id);
  // The line whose quantity and price are open for change: the one just added, or the one tapped.
  const [open, setOpen] = useState<number | null>(null);
  const openLine = useRef<HTMLLIElement>(null);
  useEffect(() => {
    openLine.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [open]);
  const add = (product: PosProduct) => {
    setOpen(product.id);
    addLine(product);
  };
  const addLine = (product: PosProduct) =>
    setCart((lines) => {
      const existing = lines.find((line) => line.product.id === product.id);
      if (!existing) return [...lines, { product, quantity: "1" }];
      return lines.map((line) => (line === existing ? { ...line, quantity: String(Number(line.quantity || "0") + 1) } : line));
    });
  const setQuantity = (product: PosProduct, quantity: string) => setCart((lines) => lines.map((line) => (line.product.id === product.id ? { ...line, quantity } : line)));
  const setPrice = (product: PosProduct, price: string) => setCart((lines) => lines.map((line) => (line.product.id === product.id ? { ...line, price: price.replace(/[^\d.]/g, "") } : line)));
  const remove = (product: PosProduct) => setCart((lines) => lines.filter((line) => line.product.id !== product.id));
  const step = (line: CartLine, delta: number) => {
    const next = Number(line.quantity || "0") + delta;
    if (next <= 0) remove(line.product);
    else setQuantity(line.product, String(next));
  };

  const isCode = (item: PosProduct, code: string) => item.barcode === code || item.sku.toLowerCase() === code.toLowerCase();
  const [notFound, setNotFound] = useState("");
  // A scanner types the code and Enter faster than the products load: the code is looked up in
  // the whole catalogue, whatever category or brand is chosen, and added by itself.
  const lookUp = async (code: string) => {
    setSearch("");
    try {
      const found = await api.get<PosCatalog>(withQuery(`/pos/registers/${register.id}/catalog`, { search: code, limit: 120 }));
      const hit = found.products.find((item) => isCode(item, code)) ?? (found.products.length === 1 ? found.products[0] : null);
      if (hit) return add(hit);
      if (!found.products.length) return setNotFound(code);
    } catch {
      // What was typed comes back below and the list loads for it.
    }
    setSearch((current) => current || code);
  };
  // A scan while no box is active (a button was pressed just before) goes to the search box.
  useEffect(() => {
    const catchScan = (event: globalThis.KeyboardEvent) => {
      if (event.key.length !== 1 || event.key === " " || event.ctrlKey || event.metaKey || event.altKey) return;
      if ((event.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable=true]") || document.querySelector("dialog[open], [role=dialog]")) return;
      searchBox.current?.focus();
    };
    window.addEventListener("keydown", catchScan);
    return () => window.removeEventListener("keydown", catchScan);
  }, []);

  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const term = search.trim();
    if (!term) return;
    setNotFound("");
    const hit = products.find((item) => isCode(item, term)) ?? (products.length === 1 && deferred.trim() === term ? products[0] : null);
    if (hit) {
      add(hit);
      setSearch("");
    } else if (deferred.trim() !== term || !catalog.data) lookUp(term);
    else if (!products.length) setNotFound(term);
  };

  const figures = figure(cart, discount, shipping, taxRate, decimals, sample);
  const itemCount = cart.reduce((sum, line) => sum + Number(line.quantity || "0"), 0);
  const canPay = cart.length > 0 && cart.every((line) => Number(line.quantity) > 0 && (sample || Number(priceOf(line)) > 0));

  const finished = (sale: PosSale) => {
    setDone(sale);
    setLastSale(sale);
    clear();
    setPaying(null);
    onSold();
  };
  const showAll = () => { setCategory(null); setBrand(null); setFeatured(false); };
  const chip = (on: boolean) => `flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition-colors ${on ? "bg-accent text-on-accent" : "bg-surface-muted text-ink hover:bg-line"}`;
  const pick = (on: boolean) => `flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors ${on ? "border-accent bg-accent-soft text-link" : "border-line-strong bg-surface text-ink hover:bg-surface-muted"}`;
  const field = "h-8 w-16 @[30rem]:w-14 @[30rem]:min-w-12 @[30rem]:flex-1 rounded-lg border border-line bg-surface px-2 text-end text-[13px] font-semibold tabular-nums transition-colors focus:border-accent disabled:bg-surface-muted";
  const minor = "flex h-9 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-[13px] font-semibold text-ink transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:text-ink-faint disabled:hover:bg-surface";
  const brandName = brand !== null ? name(brands.find((item) => item.id === brand) ?? { name: "" }) : "";

  const extras = (
    <>
      <button type="button" onClick={() => setPanel("sales")} className={minor}><Clock aria-hidden className="size-4 shrink-0" /><span className="truncate">{t("Recent sales")}</span></button>
      <button type="button" onClick={() => setPanel("replace")} className={minor}><Undo2 aria-hidden className="size-4 shrink-0" /><span className="truncate">{t("Replace")}</span></button>
      <button type="button" disabled={!lastSale} onClick={() => setDone(lastSale)} title={t("Print last receipt")} className={minor}><Printer aria-hidden className="size-4 shrink-0" /><span className="truncate">{t("Last receipt")}</span></button>
    </>
  );

  return (
    <div className="grid min-h-0 flex-1 gap-2 lg:grid-cols-[clamp(26rem,42vw,40rem)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
      {slot ? createPortal(extras, slot) : null}
      {/* The sale */}
      <section aria-label={t("Current sale")} className={`${CARD} @container flex min-h-0 min-w-0 flex-col overflow-hidden`}>
        <div className="flex items-center gap-1.5 p-2">
          <div className="min-w-0 flex-1">
            {customer ? (
              <div className="flex h-10 items-center justify-between gap-2 rounded-xl border border-accent/30 bg-accent-soft/60 ps-3 pe-1.5 text-sm">
                <span className="flex min-w-0 items-center gap-2"><UserRound aria-hidden className="size-4 shrink-0 text-link" /><span className="truncate font-semibold">{name(customer)}</span><span className="shrink-0 text-xs text-ink-soft"><CustomerPhone customer={customer} /></span></span>
                <button type="button" aria-label={t("Clear")} onClick={() => setCustomer(null)} className="flex size-8 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-surface"><X aria-hidden className="size-4" /></button>
              </div>
            ) : (
              <CustomerPicker label="" allowAdd={false} value={null} onChange={setCustomer} />
            )}
          </div>
          {/* The bill's date, as on the previous system's till: today unless an earlier day is picked. */}
          <label title={t("Bill date")} className={`flex h-10 w-[8.25rem] shrink-0 items-center gap-1 rounded-xl border ps-2 pe-1 text-sm ${billDate !== today() ? "border-warning bg-warning-soft text-warning" : "border-line-strong bg-surface"}`}>
            <span className="sr-only">{t("Bill date")}</span>
            <input type="date" value={billDate} max={today()} onChange={(e) => setBillDate(e.target.value || today())} className="h-7 min-w-0 flex-1 bg-transparent text-[13px] font-semibold tabular-nums outline-none" />
          </label>
          {can("partners.customer.create") ? (
            <button type="button" aria-label={t("Add customer")} title={t("Add customer")} onClick={() => setPanel("customer")} className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-link transition-colors hover:bg-accent hover:text-on-accent"><Plus aria-hidden className="size-5" /></button>
          ) : null}
          {held.length ? (
            <button type="button" onClick={() => setPanel("held")} title={t("Held sales")} className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-gold-soft px-2 text-[13px] font-semibold text-gold-strong transition-[filter] hover:brightness-95">
              <span className="hidden @[38rem]:inline">{t("Held sales")}</span>
              <span className="flex min-w-5 items-center justify-center rounded-full bg-gold px-1 text-xs font-bold text-white tabular-nums">{held.length}</span>
            </button>
          ) : null}
          <button type="button" disabled={cart.length === 0} onClick={hold} title={t("Hold this sale")} aria-label={t("Hold this sale")} className="flex h-10 shrink-0 items-center gap-1 rounded-xl px-2 text-[13px] font-semibold text-ink-soft transition-colors hover:bg-surface-muted hover:text-ink disabled:cursor-not-allowed disabled:text-ink-faint disabled:hover:bg-transparent">
            <PauseCircle aria-hidden className="size-4.5" /><span className="hidden @[34rem]:inline">{t("Hold")}</span>
          </button>
          <button type="button" disabled={cart.length === 0} onClick={clear} title={t("Cancel")} aria-label={t("Clear")} className="flex h-10 shrink-0 items-center gap-1 rounded-xl px-2 text-[13px] font-semibold text-danger transition-colors hover:bg-danger-soft disabled:cursor-not-allowed disabled:text-ink-faint disabled:hover:bg-transparent">
            <Trash2 aria-hidden className="size-4" /><span className="hidden @[34rem]:inline">{t("Clear")}</span>
          </button>
        </div>

        <div className="min-h-[8rem] flex-1 overflow-y-auto border-t border-line">
          {cart.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-6 py-8 text-center">
              <span className="flex size-16 items-center justify-center rounded-2xl bg-surface-muted text-ink-faint"><ShoppingBag aria-hidden className="size-8" strokeWidth={1.5} /></span>
              <p className="font-semibold">{t("The sale is empty")}</p>
              <p className="max-w-xs text-sm text-balance text-ink-soft">{t("Tap a product, or scan its barcode, to start the sale.")}</p>
            </div>
          ) : (
            <ul aria-label={t("Current sale")} className="divide-y divide-line">
              {newestFirst(cart).map(({ line, index }) => {
                const short = line.product.stock !== null && Number(line.quantity || "0") > Number(line.product.stock);
                const title = name(line.product);
                const priced = Number(priceOf(line)) > 0;
                const isOpen = open === line.product.id;
                return (
                  <li key={line.product.id} ref={isOpen ? openLine : undefined} className={`cart-in transition-colors ${isOpen ? "bg-accent-soft/45" : ""}`}>
                    {/* The line reads as text; a tap opens its quantity, price and remove. */}
                    <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : line.product.id)} className={`flex w-full items-center gap-2.5 px-2.5 py-1.5 text-start ${isOpen ? "" : "hover:bg-surface-muted/60"}`}>
                      <span className={`flex h-9 min-w-9 shrink-0 items-center justify-center rounded-xl px-1.5 text-[13px] font-bold tabular-nums transition-colors ${isOpen ? "bg-accent text-on-accent shadow-[0_6px_14px_-8px_rgb(138_24_28/0.8)]" : "bg-surface-muted text-ink"}`}>{trimQty(line.quantity || "0")}</span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm leading-5 font-semibold text-ink" title={title}>{title}</span>
                        <span className="flex min-w-0 items-center gap-1.5 text-xs leading-4 text-ink-soft tabular-nums">
                          {line.product.sku !== title ? <span className="truncate font-mono">{line.product.sku}</span> : null}
                          {line.product.sku !== title ? <span aria-hidden className="text-ink-faint">·</span> : null}
                          <span className="shrink-0">{priced ? formatAmount(priceOf(line), decimals) : "—"} / {line.product.uom}</span>
                          {!priced && !sample ? <span className="shrink-0 rounded bg-warning-soft px-1 font-semibold text-warning">{t("Type the price")}</span> : null}
                          {short ? <span title={t("choose other stores when you finalize")} className="shrink-0 rounded bg-warning-soft px-1 font-semibold whitespace-nowrap text-warning">{t("Only")} {trimQty(line.product.stock ?? "0")} {t("here")}</span> : null}
                        </span>
                      </span>
                      <span className="shrink-0 text-[15px] font-bold text-ink tabular-nums">{money(figures.gross[index])}</span>
                    </button>
                    {isOpen ? (
                      <div className="flex items-center gap-2 ps-[3.4rem] pe-2.5 pb-2">
                        <span className="flex items-center rounded-full border border-line bg-surface p-0.5">
                          <button type="button" aria-label={t("Less")} onClick={() => step(line, -1)} className="flex size-8 items-center justify-center rounded-full text-ink transition-colors hover:bg-accent hover:text-on-accent"><Minus aria-hidden className="size-4" /></button>
                          <input aria-label={`${t("Quantity")} ${title}`} inputMode={line.product.allow_decimal ? "decimal" : "numeric"} value={line.quantity} onChange={(e) => setQuantity(line.product, e.target.value)} onFocus={(e) => e.target.select()} className="input-bare h-8 w-12 border-0 bg-transparent px-0 text-center text-[15px] font-bold tabular-nums" />
                          <button type="button" aria-label={t("More")} onClick={() => step(line, 1)} className="flex size-8 items-center justify-center rounded-full text-ink transition-colors hover:bg-accent hover:text-on-accent"><Plus aria-hidden className="size-4" /></button>
                        </span>
                        <span aria-hidden className="text-ink-faint">×</span>
                        <label className={`flex h-9 min-w-0 flex-1 items-center gap-1.5 rounded-xl border bg-surface ps-2.5 pe-1 ${priced ? "border-line-strong" : "border-warning bg-warning-soft/40"}`}>
                          <span className="shrink-0 text-[11px] font-semibold text-ink-soft uppercase">{t("Price")}</span>
                          <input aria-label={`${t("Price")} ${title}`} inputMode="decimal" value={priceOf(line)} onChange={(e) => setPrice(line.product, e.target.value)} onFocus={(e) => e.target.select()} placeholder="0" className="input-bare h-7 min-w-0 flex-1 border-0 bg-transparent px-1 text-end text-[13px] font-semibold tabular-nums" />
                        </label>
                        <button type="button" onClick={() => remove(line.product)} className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-[13px] font-semibold text-danger transition-colors hover:bg-danger-soft"><Trash2 aria-hidden className="size-4" />{t("Remove")}</button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex flex-col gap-1.5 border-t border-line bg-surface-muted/50 p-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13px]">
            <label className="flex shrink-0 items-center gap-1.5 @[30rem]:flex-[1.6]">
              <span className="text-ink-soft">{t("Discount")}</span>
              <input aria-label={t("Discount")} inputMode="decimal" disabled={sample} value={discount.value} onChange={(e) => setDiscount({ ...discount, value: e.target.value })} onFocus={(e) => e.target.select()} placeholder="0" className={field} />
              <span className="inline-flex shrink-0 rounded-lg border border-line-strong bg-surface p-0.5 text-xs" role="group" aria-label={t("Discount as")}>
                {(["amount", "percent"] as const).map((mode) => (
                  <button key={mode} type="button" aria-pressed={discount.mode === mode} onClick={() => setDiscount({ mode, value: "" })} className={`h-7 min-w-8 rounded-md px-1.5 font-bold ${discount.mode === mode ? "bg-panel text-white" : "text-ink-soft hover:bg-surface-muted"}`}>{mode === "percent" ? "%" : company.currency}</button>
                ))}
              </span>
            </label>
            <label className="flex shrink-0 items-center gap-1.5 @[30rem]:flex-1">
              <span className="text-ink-soft">{t("Shipping")}</span>
              <input aria-label={t("Shipping")} inputMode="decimal" disabled={sample} value={shipping} onChange={(e) => setShipping(e.target.value)} onFocus={(e) => e.target.select()} placeholder="0" className={field} />
            </label>
            <input aria-label={t("Reference")} value={reference} onChange={(e) => setReference(e.target.value)} placeholder={t("Reference")} className="h-8 w-16 min-w-16 rounded-lg border border-line bg-surface px-2 text-[13px] transition-colors focus:border-accent @[30rem]:flex-1" />
            {can("sales.discount.approve") || isAdmin ? (
              <label title={t("Unit Price unchanged, Grand Total 0")} className={`ms-auto flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold whitespace-nowrap ${sample ? "border-warning bg-warning-soft text-warning" : "border-line-strong bg-surface text-ink-soft"}`}>
                <input type="checkbox" checked={sample} onChange={(e) => setSample(e.target.checked)} className="size-4" />
                {t("Sample invoice")}
              </label>
            ) : null}
          </div>
          <div className="grand-total flex items-center justify-between gap-3 rounded-2xl px-4 py-2 text-white">
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-sm font-semibold">{t("Grand Total")}</span>
              <span className="line-clamp-2 text-xs text-white/70 tabular-nums">{cart.length} {t("Items")} ({trimQty(String(itemCount))}) · {t("Total")} {money(figures.grossTotal)}{figures.off > 0n && !sample ? ` · −${money(figures.off)}` : ""}{figures.ship > 0n ? ` · +${money(figures.ship)}` : ""}{figures.tax > 0n ? ` · ${t("VAT")} ${money(figures.tax)}` : ""}</span>
            </span>
            <span className="flex shrink-0 items-baseline gap-1.5">
              <span className="text-[1.75rem] leading-8 font-bold tracking-tight tabular-nums">{money(figures.total)}</span>
              <span className="text-sm font-semibold text-white/70">{company.currency}</span>
            </span>
          </div>
          {!sample && cart.some((line) => !(Number(priceOf(line)) > 0)) ? <p className="rounded-lg bg-warning-soft px-3 py-2 text-sm font-semibold text-warning">{t("Type the price of the highlighted products to continue.")}</p> : null}
          <div className="grid grid-cols-3 gap-2">
            {(["cash", "knet", "link"] as const).map((method) => {
              const Icon = PAY_ICON[method];
              return (
                <button key={method} type="button" disabled={!canPay} onClick={() => setPaying(method)} className={`flex h-12 items-center justify-center gap-2 rounded-2xl text-[15px] font-bold transition-transform active:scale-[0.98] [@media(max-height:820px)]:h-11 ${canPay ? PAY_STYLE[method] : "cursor-not-allowed border border-line bg-surface text-ink-faint"}`}>
                  <Icon aria-hidden className="size-5" />
                  {t(method === "cash" ? "Cash" : method === "knet" ? "KNET" : "Link")}
                </button>
              );
            })}
          </div>
          {slot ? null : <div className="grid grid-cols-3 gap-2">{extras}</div>}
        </div>
      </section>

      {/* Products */}
      <section aria-label={t("Products")} className={`${CARD} flex min-h-0 min-w-0 flex-col overflow-hidden`}>
        <div className="flex flex-col gap-2 border-b border-line p-2">
          {notFound ? <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{t("No product has this code:")} <span className="font-mono">{notFound}</span></p> : null}
          <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 start-4 size-5 -translate-y-1/2 text-ink-faint" />
            <input ref={searchBox} type="text" enterKeyHint="search" autoComplete="off" autoFocus value={search} onChange={(e) => { setSearch(e.target.value); setNotFound(""); }} onKeyDown={onSearchKey} placeholder={t("Scan/Search product by name/code")} aria-label={t("Scan/Search product by name/code")} className="h-11 w-full rounded-xl border border-line-strong bg-surface-muted/60 ps-12 pe-12 text-base font-medium transition-colors placeholder:font-normal placeholder:text-ink-faint focus:bg-surface" />
            {search ? (
              <button type="button" aria-label={t("Clear")} onClick={() => { setSearch(""); searchBox.current?.focus(); }} className="absolute top-1/2 end-2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-ink-soft hover:bg-surface-muted"><X aria-hidden className="size-4.5" /></button>
            ) : (
              <ScanBarcode aria-hidden className="pointer-events-none absolute top-1/2 end-4 size-5 -translate-y-1/2 text-ink-faint" />
            )}
          </div>
          <button type="button" onClick={() => setNewProduct("")} title={t("Product not in the catalogue")} className="flex h-11 shrink-0 items-center gap-2 rounded-xl border border-dashed border-accent/50 bg-accent-soft/50 px-3.5 text-sm font-semibold text-link transition-colors hover:bg-accent hover:text-on-accent">
            <PackagePlus aria-hidden className="size-5" /><span className="hidden xl:inline">{t("New product")}</span>
          </button>
          </div>
          <div className="flex items-center gap-2">
            <div ref={rail} className="chip-rail flex min-w-0 flex-1 gap-1.5 overflow-x-auto pe-6" onWheel={(e) => { if (e.deltaY) e.currentTarget.scrollLeft += e.deltaY * (getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1); }}>
              <button type="button" aria-pressed={category === null && brand === null && !featured} onClick={showAll} className={chip(category === null && brand === null && !featured)}>{t("All")}</button>
              <button type="button" aria-pressed={featured} onClick={() => { setFeatured(!featured); setCategory(null); setBrand(null); }} className={chip(featured)}><Star aria-hidden className="size-4" />{t("Featured")}</button>
              {categories.map((item) => (
                <button key={item.id} type="button" aria-pressed={category === item.id} onClick={() => { setCategory(category === item.id ? null : item.id); setBrand(null); setFeatured(false); }} className={chip(category === item.id)}>{name(item)}</button>
              ))}
            </div>
            <button type="button" onClick={() => setPanel("categories")} className={pick(false)}><LayoutGrid aria-hidden className="size-4" />{t("Category")}</button>
            <button type="button" onClick={() => setPanel("brands")} className={pick(brand !== null)}><Tag aria-hidden className="size-4" /><span className="max-w-32 truncate">{brandName || t("Brand")}</span></button>
          </div>
        </div>
        <div className="pos-shelf min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-2">
          <ErrorBanner error={catalog.error} />
          {!catalog.data ? (
            catalog.error ? null : (
              <div role="status" aria-label={t("Loading…")} className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-2.5">
                {Array.from({ length: 18 }, (_, index) => <span key={index} className="h-[5rem] animate-pulse rounded-2xl bg-surface" />)}
              </div>
            )
          ) : !catalog.data.price_list ? (
            <div className="flex h-full flex-col items-center justify-center gap-1 px-6 py-12 text-center">
              <p className="font-semibold">{t("No prices yet.")}</p>
              <p className="max-w-sm text-sm text-ink-soft">This register has no valid price list. Set one on the register, or mark a price list as the company default.</p>
            </div>
          ) : products.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-6 py-12 text-center">
              <span className="flex size-16 items-center justify-center rounded-2xl bg-surface text-ink-faint"><Search aria-hidden className="size-8" strokeWidth={1.5} /></span>
              <p className="font-semibold">{t("No products match.")}</p>
              <p className="max-w-sm text-sm text-ink-soft">{search ? "Try another word, the SKU or scan the barcode again." : "Add prices to the register's price list to sell products here."}</p>
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                {search || category !== null || brand !== null || featured ? <Button variant="secondary" onClick={() => { setSearch(""); showAll(); searchBox.current?.focus(); }}>{t("Show all products")}</Button> : null}
                <Button onClick={() => setNewProduct(search.trim())}><PackagePlus aria-hidden className="size-4" />{t("Product not in the catalogue")}</Button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2">
              {products.map((product) => {
                const line = inCart(product);
                const out = product.stock !== null && Number(product.stock) <= 0;
                const title = name(product);
                return (
                  <button key={product.id} type="button" onClick={() => add(product)} className={`pos-tile group relative flex min-h-[4.5rem] min-w-0 items-stretch gap-2.5 rounded-2xl border bg-surface p-1.5 pe-2.5 text-start ${line ? "pos-tile-on border-accent" : "border-line hover:border-accent/40"}`}>
                    <span className="relative shrink-0">
                      <Thumb product={product} className="size-[3.75rem] rounded-xl" icon="size-5" />
                      {line ? <span className="absolute -start-1.5 -top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-bold text-on-accent tabular-nums ring-2 ring-surface">{trimQty(line.quantity)}</span> : null}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col py-0.5">
                      <span className="line-clamp-2 text-[13px] leading-[1.1rem] font-semibold text-ink" title={title}>{title}</span>
                      {product.sku !== title ? <span className="mt-0.5 truncate font-mono text-[11px] text-ink-faint">{product.sku}</span> : null}
                      <span className="mt-auto flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 pt-1">
                        {Number(product.price) > 0 ? (
                          <span className="flex shrink-0 items-baseline gap-1"><span className="text-base leading-5 font-bold text-ink tabular-nums">{formatAmount(product.price, decimals)}</span><span className="text-[10px] font-semibold text-ink-faint uppercase">{company.currency}</span></span>
                        ) : (
                          <span className="shrink-0 rounded-md bg-warning-soft px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-warning">{t("Type the price")}</span>
                        )}
                        {product.stock !== null ? (
                          <span className={`ms-auto flex min-w-0 items-center gap-1 text-[11px] font-semibold whitespace-nowrap tabular-nums ${out ? "text-warning" : "text-success"}`}>
                            <span aria-hidden className={`size-1.5 rounded-full ${out ? "bg-warning" : "bg-success"}`} />
                            {out ? t("Other stores") : `${trimQty(product.stock)} ${t("in stock")}`}
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {paying ? (
        <FinalizeSale
          register={register}
          cart={cart}
          total={figures.total}
          decimals={decimals}
          method={paying}
          onCancel={() => setPaying(null)}
          onSubmit={async (details) => {
            const sale = await api.post<PosSale>("/pos/sales/checkout", {
              register: register.id,
              customer: customer?.id ?? null,
              reference,
              date: billDate,
              sample,
              shipping: fromMinor(figures.ship, decimals),
              lines: cart.map((line, index) => ({
                product: line.product.id,
                quantity: line.quantity || "1",
                unit_price: priceOf(line) || "0",
                ...(sample ? {} : { discount_amount: fromMinor(figures.offs[index], decimals) }),
                sources: details.sources[line.product.id] ?? [],
              })),
              payments: details.payments,
              sale_note: details.saleNote,
              staff_note: details.staffNote,
              payment_note: details.paymentNote,
            });
            finished(sale);
          }}
        />
      ) : null}
      {panel === "categories" || panel === "brands" ? (
        <Modal open wide onClose={() => setPanel(null)} title={t(panel === "categories" ? "Category" : "Brand")}>
          <div className="grid max-h-[65vh] grid-cols-2 gap-2 overflow-y-auto p-0.5 sm:grid-cols-3">
            {[{ id: null as number | null, name: t("All"), name_ar: t("All") }, ...(panel === "categories" ? categories : brands)].map((item) => {
              const on = (panel === "categories" ? category : brand) === item.id && (item.id !== null || (category === null && brand === null));
              return (
                <button key={item.id ?? "all"} type="button" aria-pressed={on} onClick={() => { setFeatured(false); setCategory(panel === "categories" ? item.id : null); setBrand(panel === "brands" ? item.id : null); setPanel(null); }} className={`flex min-h-14 items-center justify-center rounded-xl border px-3 py-2 text-center text-sm font-semibold transition-colors ${on ? "border-accent bg-accent-soft text-link" : "border-line-strong hover:border-accent hover:bg-accent-soft/50"}`}>{item.id === null ? item.name : name(item)}</button>
              );
            })}
          </div>
        </Modal>
      ) : null}
      {newProduct !== null ? (
        <ManualProduct
          warehouseId={String(register.warehouse)}
          warehouseName={register.warehouse_name}
          endpoint={`/pos/registers/${register.id}/manual-product`}
          askPrice
          startName={newProduct}
          addLabel="Add to sale"
          onClose={() => setNewProduct(null)}
          onSaved={(answer) => {
            const product = (answer as { product: PosProduct | null }).product;
            if (product) {
              setCart((lines) => [...lines, { product, quantity: "1" }]);
              setSearch("");
            }
            setNewProduct(null);
            catalog.mutate();
          }}
        />
      ) : null}
      {panel === "customer" ? <AddCustomer onClose={() => setPanel(null)} onCreated={(created) => { setCustomer(created); setPanel(null); }} /> : null}
      {panel === "sales" || panel === "replace" ? <SalesLookup register={register} replace={panel === "replace"} onClose={() => setPanel(null)} onShow={(sale) => { setPanel(null); setDone(sale); }} /> : null}
      <Modal open={panel === "held"} onClose={() => setPanel(null)} title={t("Held sales")}>
        {held.length === 0 ? <p className="py-6 text-center text-sm text-ink-soft">{t("No sales are on hold.")}</p> : (
          <ul className="divide-y divide-line">
            {held.map((sale, index) => (
              <li key={sale.at} className="flex items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{sale.customer?.name ?? t("Walk-in customer")} · {sale.cart.reduce((sum, line) => sum + Number(line.quantity || "0"), 0)} {t("items")}</span>
                  <span className="block truncate text-xs text-ink-soft">{formatTime(sale.at, locale)} · {sale.cart.map((line) => line.product.sku).slice(0, 4).join(", ")}</span>
                </span>
                <Button variant="secondary" className="!h-10" onClick={() => resume(index)}>{t("Resume")}</Button>
                <IconButton label={t("Remove")} onClick={() => saveHeld(held.filter((_, i) => i !== index))}><Trash2 aria-hidden className="size-4" /></IconButton>
              </li>
            ))}
          </ul>
        )}
      </Modal>
      {done ? (
        <Modal open onClose={() => setDone(null)} title={done.number}>
          <div className="flex flex-col gap-4">
            {Number(done.change_given) > 0 ? (
              <div className="flex items-center justify-between rounded-2xl bg-gold-soft px-4 py-3 text-gold-strong">
                <span className="text-sm font-semibold">{t("Change")}</span>
                <span className="text-2xl font-bold tabular-nums">{formatMoney(done.change_given, company.currency, locale)}</span>
              </div>
            ) : null}
            <div className="print-area"><ReceiptSlip sale={done} lang={receiptLang} /></div>
            {/* Pinned to the bottom of the dialog: a long receipt must not push Print out of reach. */}
            <div className="sticky bottom-0 z-10 -mx-5 -mb-5 flex flex-wrap gap-2 border-t border-line bg-surface px-5 py-3">
              <ReceiptLangToggle lang={receiptLang} onChange={onReceiptLang} />
              <PrintButton className="h-12 flex-1" />
              <Button autoFocus className="h-12 flex-1" onClick={() => { setDone(null); searchBox.current?.focus(); }}>{t("New sale")}</Button>
            </div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

// --- Finalize sale: payment, notes and which store each product is taken from -------------------

type PayRow = { id: number; method: PosMethod; amount: string; reference: string };
type Finalized = { payments: { method: PosMethod; amount: string; reference: string }[]; sources: Record<number, { warehouse: number; quantity: string }[]>; saleNote: string; staffNote: string; paymentNote: string };
const QUICK_CASH = [1, 5, 10, 20, 50, 100];

function FinalizeSale({ register, cart, total, decimals, method: firstMethod, onCancel, onSubmit }: { register: Register; cart: CartLine[]; total: bigint; decimals: number; method: PosMethod; onCancel: () => void; onSubmit: (details: Finalized) => Promise<void> }) {
  const { company, name, t } = useWorkspace();
  const money = (minor: bigint) => formatAmount(fromMinor(minor, decimals), decimals);
  // One payment row to start with; "Split payment" adds more (part cash, part KNET and so on).
  const [rows, setRows] = useState<PayRow[]>([{ id: 1, method: firstMethod, amount: fromMinor(total, decimals), reference: "" }]);
  const [paymentNote, setPaymentNote] = useState("");
  const [saleNote, setSaleNote] = useState("");
  const [staffNote, setStaffNote] = useState("");
  const action = useAction();

  // Where the goods come from: every store's free stock for the products of this sale.
  const stocked = cart.filter((line) => line.product.stock !== null);
  const stores = useResource<Record<string, StoreStock[]>>(stocked.length ? withQuery(`/pos/registers/${register.id}/stores`, { products: stocked.map((line) => line.product.id).join(",") }) : null);
  const [picked, setPicked] = useState<Record<number, Record<number, string>>>({});
  const freeEverywhere = (line: CartLine) => (stores.data?.[line.product.id] ?? []).reduce((sum, row) => sum + Number(row.free), 0);
  /** Not enough in all the stores together: the rest may come off one store, which goes below zero. */
  const short = (line: CartLine) => Boolean(stores.data) && Number(line.quantity || "0") > freeEverywhere(line);
  /** Until the cashier changes it, the whole line comes from this till's own showroom, also when
   * it has none (it goes below zero and is put right later). Another store is the cashier's choice. */
  const suggestion = (line: CartLine): Record<number, string> => {
    const rows = stores.data?.[line.product.id] ?? [];
    const home = rows.find((row) => row.is_register_store) ?? rows[0];
    return home ? { [home.warehouse]: String(Number(line.quantity || "0")) } : {};
  };
  const picks = (line: CartLine) => picked[line.product.id] ?? suggestion(line);
  const chosen = (line: CartLine) => Object.values(picks(line)).reduce((sum, value) => sum + Number(value || "0"), 0);
  const storesOk = !stocked.length || (Boolean(stores.data) && stocked.every((line) => {
    return chosen(line) === Number(line.quantity);
  }));

  const minorOf = (value: string) => toMinor(value, decimals);
  const paid = rows.reduce((sum, row) => sum + minorOf(row.amount), 0n);
  const cashIn = rows.filter((row) => row.method === "cash").reduce((sum, row) => sum + minorOf(row.amount), 0n);
  const due = total > paid ? total - paid : 0n;
  const change = paid > total ? paid - total : 0n;
  const problem = paid - cashIn > total
    ? t("KNET, card and Link can't be more than the total.")
    : change > cashIn
      ? t("Only cash can be more than the total (the change).")
      : "";
  const update = (id: number, patch: Partial<PayRow>) => {
    setRows((current) => {
      const next = current.map((row) => (row.id === id ? { ...row, ...patch } : row));
      // Typing a second (or later) amount: the first row takes whatever is left of the bill.
      if (patch.amount !== undefined && next.length > 1 && next[0].id !== id) {
        const others = next.slice(1).reduce((sum, row) => sum + minorOf(row.amount), 0n);
        next[0] = { ...next[0], amount: fromMinor(total > others ? total - others : 0n, decimals) };
      }
      return next;
    });
  };
  const split = () => {
    const used = new Set(rows.map((row) => row.method));
    const method = (["knet", "cash", "link", "card"] as PosMethod[]).find((code) => !used.has(code)) ?? "knet";
    setRows([...rows, { id: Math.max(...rows.map((row) => row.id)) + 1, method, amount: due > 0n ? fromMinor(due, decimals) : "", reference: "" }]);
  };
  const firstCash = rows.find((row) => row.method === "cash");
  const ready = !problem && storesOk;

  const submit = () =>
    action.run(() =>
      onSubmit({
        payments: rows.filter((row) => minorOf(row.amount) > 0n).map((row) => ({ method: row.method, amount: fromMinor(minorOf(row.amount), decimals), reference: row.method === "cash" ? "" : row.reference })),
        sources: Object.fromEntries(stocked.map((line) => {
          const rows = (stores.data?.[line.product.id] ?? []).filter((row) => Number(picks(line)[row.warehouse] || "0") > 0);
          const onlyHere = rows.length === 1 && rows[0].is_register_store;
          return [line.product.id, onlyHere ? [] : rows.map((row) => ({ warehouse: row.warehouse, quantity: picks(line)[row.warehouse] }))];
        })),
        saleNote,
        staffNote,
        paymentNote,
      }),
    );
  const area = "h-11 min-h-11 w-full resize-y rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm";

  return (
    <Modal open wide onClose={onCancel} title={t("Finalize Sale")}>
      <form onSubmit={(event) => { event.preventDefault(); if (ready) void submit(); }} className="flex flex-col gap-4">
        <ErrorBanner error={action.error} />
        <div className="flex items-baseline justify-between rounded-xl bg-panel px-4 py-3 text-panel-ink">
          <span className="text-sm text-panel-ink-soft">{t("Grand Total")}</span>
          <span className="text-3xl font-bold tracking-tight tabular-nums">{money(total)} <span className="text-base font-semibold">{company.currency}</span></span>
        </div>
        {total > 0n ? (
          <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
            <div className="flex flex-col gap-2.5">
              {rows.map((row, index) => (
                <div key={row.id} className="flex flex-wrap items-end gap-2 rounded-2xl border border-line bg-surface-muted/50 p-3">
                  <span role="group" aria-label={t("Paid by")} className="flex flex-wrap gap-1.5">
                    {POS_METHODS.map(([code, label]) => {
                      const Icon = PAY_ICON[code];
                      return (
                        <button key={code} type="button" aria-pressed={row.method === code} onClick={() => update(row.id, { method: code })} className={`flex h-11 min-w-16 items-center gap-1.5 rounded-xl px-3 text-sm font-bold transition-colors ${row.method === code ? "bg-panel text-white" : "border border-line-strong bg-surface text-ink hover:bg-surface-muted"}`}><Icon aria-hidden className="size-4" />{t(label)}</button>
                      );
                    })}
                  </span>
                  <label className="flex min-w-24 flex-1 flex-col gap-1 text-xs font-semibold text-ink-soft">
                    {row.method === "cash" ? t("Cash received") : t("Amount")}
                    <input inputMode="decimal" autoFocus={index === rows.length - 1} value={row.amount} onChange={(e) => update(row.id, { amount: e.target.value })} onFocus={(e) => e.target.select()} placeholder="0" className="h-11 rounded-xl border border-line-strong bg-surface px-3 text-end text-lg font-bold text-ink tabular-nums" />
                  </label>
                  {row.method !== "cash" ? (
                    <label className="flex min-w-24 flex-1 flex-col gap-1 text-xs font-semibold text-ink-soft">
                      {t("Reference")}
                      <input value={row.reference} onChange={(e) => update(row.id, { reference: e.target.value })} placeholder={row.method === "knet" ? "KNET ref." : ""} className="h-11 rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink" />
                    </label>
                  ) : null}
                  {rows.length > 1 ? <IconButton label={t("Remove")} onClick={() => setRows(rows.filter((other) => other.id !== row.id))}><Trash2 aria-hidden className="size-4 text-danger" /></IconButton> : null}
                </div>
              ))}
              {rows.length < 4 ? (
                <button type="button" onClick={split} className="flex h-11 items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong text-sm font-semibold text-ink-soft transition-colors hover:border-ink-faint hover:text-ink">
                  <Plus aria-hidden className="size-4" />{t("Split payment (e.g. part cash, part KNET)")}
                </button>
              ) : null}
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-line px-4 py-2.5">
                  <span className="block text-xs font-medium text-ink-soft">{t("Paid")}</span>
                  <span className="block text-xl font-bold tabular-nums">{money(paid)}</span>
                </div>
                {due > 0n ? (
                  <div className="rounded-xl bg-warning-soft px-4 py-2.5 text-warning">
                    <span className="block text-xs font-medium">{t("Balance left due")}</span>
                    <span className="block text-xl font-bold tabular-nums">{money(due)}</span>
                  </div>
                ) : (
                  <div className="rounded-xl bg-gold-soft px-4 py-2.5 text-gold-strong">
                    <span className="block text-xs font-medium">{t("Change")}</span>
                    <span className="block text-xl font-bold tabular-nums">{money(change)}</span>
                  </div>
                )}
              </div>
              {problem ? <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{problem}</p> : null}
            </div>
            {firstCash ? (
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold">{t("Quick Cash")}</span>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-2">
                  {QUICK_CASH.map((value) => (
                    <button key={value} type="button" onClick={() => setRows(rows.map((row) => (row.id === firstCash.id ? { ...row, amount: fromMinor((rows.length === 1 && minorOf(row.amount) === total ? 0n : minorOf(row.amount)) + minorOf(String(value)), decimals) } : row)))} className="h-10 rounded-xl border border-line-strong bg-surface text-sm font-bold tabular-nums hover:bg-surface-muted">+{value}</button>
                  ))}
                </div>
                <button type="button" onClick={() => setRows(rows.map((row) => (row.id === firstCash.id ? { ...row, amount: rows.length === 1 ? fromMinor(total, decimals) : "" } : row)))} className="h-10 rounded-xl bg-danger-soft text-sm font-semibold text-danger hover:brightness-95">{t("Clear")}</button>
              </div>
            ) : null}
          </div>
        ) : null}

        {stocked.length ? (
          <section className="rounded-xl border border-line">
            <div className="border-b border-line px-4 py-2">
              <p className="text-sm font-semibold">{t("Take the goods from")}</p>
              <p className="text-xs text-ink-soft">{t("Not printed on the receipt. The back office sees which store each item came from.")}</p>
            </div>
            {!stores.data ? <div className="p-4">{stores.error ? <ErrorBanner error={stores.error} /> : <Loading label={t("Loading…")} />}</div> : (
              <ul className="max-h-72 divide-y divide-line overflow-y-auto">
                {stocked.map((line) => {
                  const rows = stores.data?.[line.product.id] ?? [];
                  const values = picks(line);
                  const wrong = chosen(line) !== Number(line.quantity);
                  return (
                    <li key={line.product.id} className="px-4 py-2.5">
                      <p className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate"><span className="font-mono text-xs text-ink-soft">{line.product.sku}</span> <span className="font-medium">{name(line.product)}</span></span><span className="shrink-0 font-bold tabular-nums">{trimQty(line.quantity)} {line.product.uom}</span></p>
                      <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {rows.map((row) => {
                          const over = Number(values[row.warehouse] || "0") > Number(row.free);
                          const minus = over;
                          return (
                            <label key={row.warehouse} className={`store-chip flex min-w-0 items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs ${over ? (minus ? "bg-warning-soft" : "bg-danger-soft") : Number(values[row.warehouse] || "0") > 0 ? "bg-accent-soft" : "bg-surface-muted/70"}`}>
                              <span className="min-w-0"><span className="block truncate font-semibold" title={name(row)}>{name(row)}</span><span className="block text-ink-soft tabular-nums">{trimQty(row.free)} {t("free")}</span></span>
                              <input aria-label={`${line.product.sku} ${name(row)}`} inputMode={line.product.allow_decimal ? "decimal" : "numeric"} value={values[row.warehouse] ?? ""} onChange={(e) => setPicked({ ...picked, [line.product.id]: { ...values, [row.warehouse]: e.target.value } })} onFocus={(e) => e.target.select()} placeholder="0" className="h-9 w-14 shrink-0 rounded-lg border border-line bg-surface px-1 text-center text-sm font-semibold tabular-nums disabled:bg-surface-muted" />
                            </label>
                          );
                        })}
                      </div>
                      {wrong ? <p className="mt-1 text-xs font-medium text-danger">{t("Chosen")} {trimQty(String(chosen(line)))} {t("of")} {trimQty(line.quantity)}</p> : null}
                      {!short(line) && rows.some((row) => Number(values[row.warehouse] || "0") > Number(row.free)) ? <p className="mt-1.5 rounded-lg bg-warning-soft px-2.5 py-1.5 text-xs font-medium text-warning">{t("The highlighted store does not have this much. It will show a minus quantity until stock is added.")}</p> : null}
                      {short(line) ? <p className="mt-1.5 rounded-lg bg-warning-soft px-2.5 py-1.5 text-xs font-medium text-warning">{t("Not enough in any store. The rest is taken from the store you choose, which will show a minus quantity until stock is added.")} ({t("short by")} {trimQty(String(Number(line.quantity) - freeEverywhere(line)))})</p> : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1 text-sm font-medium">{t("Payment Note")}<textarea value={paymentNote} onChange={(e) => setPaymentNote(e.target.value)} className={area} /></label>
          <label className="flex flex-col gap-1 text-sm font-medium">{t("Sale Note")}<textarea value={saleNote} onChange={(e) => setSaleNote(e.target.value)} className={area} /></label>
          <label className="flex flex-col gap-1 text-sm font-medium">{t("Staff Note")}<textarea value={staffNote} onChange={(e) => setStaffNote(e.target.value)} className={area} /></label>
        </div>
        {/* Pinned to the bottom of the dialog, so Submit is in reach on a short screen. */}
        <div className="sticky bottom-0 z-10 -mx-5 -mb-5 flex gap-2 border-t border-line bg-surface px-5 py-3">
          <Button variant="secondary" className="h-13" onClick={onCancel}>{t("Cancel")}</Button>
          <Button type="submit" className="h-13 flex-1 text-base" pending={action.pending} disabled={!ready}><span>{t("Submit")}{total > 0n ? <span className="tabular-nums opacity-80"> · {money(total)}</span> : null}</span></Button>
        </div>
      </form>
    </Modal>
  );
}

// --- Add customer, as the old till asked for it -------------------------------------------------

const CUSTOMER_TYPES: [Customer["customer_type"], string][] = [["individual", "Individual"], ["business", "Business"], ["contractor", "Contractor"], ["government", "Government"]];

function AddCustomer({ onClose, onCreated }: { onClose: () => void; onCreated: (customer: Customer) => void }) {
  const { company, name, t } = useWorkspace();
  const groups = useResource<Page<CustomerGroup>>(`/partners/customer-groups?company=${company.id}&is_active=true&page_size=200`);
  const [group, setGroup] = useState<string | null>(null);
  const [type, setType] = useState<Customer["customer_type"]>("individual");
  const [customerName, setCustomerName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const action = useAction();
  const list = groups.data?.results ?? [];
  const groupId = group ?? (list[0] ? String(list[0].id) : "");
  const missing = !customerName.trim() || !phone;
  return (
    <Modal open onClose={onClose} title={t("Add Customer")}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          action.run(async () => {
            onCreated(await api.post<Customer>("/partners/customers", { company: company.id, group: groupId ? Number(groupId) : null, customer_type: type, name: customerName.trim(), email, mobile: phone, address: address.trim(), area: city.trim() }));
          });
        }}
      >
        <p className="text-xs text-ink-soft italic">{t("The field labels marked with * are required input fields.")}</p>
        <ErrorBanner error={action.error} hideFields />
        {list.length ? (
          <SelectField label={`${t("Customer Group")} *`} value={groupId} onChange={(e) => setGroup(e.target.value)} error={action.field("group")}>
            {list.map((item) => <option key={item.id} value={item.id}>{name(item)}</option>)}
          </SelectField>
        ) : null}
        <SelectField label={`${t("Customer Type")} *`} value={type} onChange={(e) => setType(e.target.value as Customer["customer_type"])}>
          {CUSTOMER_TYPES.map(([code, label]) => <option key={code} value={code}>{t(label)}</option>)}
        </SelectField>
        <TextField label={`${t("Name")} *`} autoFocus required value={customerName} onChange={(e) => setCustomerName(e.target.value)} error={action.field("name")} />
        <TextField label={t("Email")} type="email" placeholder="example@example.com" value={email} onChange={(e) => setEmail(e.target.value)} error={action.field("email")} />
        <PhoneField label={`${t("Phone Number")} *`} required value={phone} onChange={setPhone} error={action.field("mobile")} />
        <TextField label={t("Address")} value={address} onChange={(e) => setAddress(e.target.value)} error={action.field("address")} />
        <TextField label={t("City")} value={city} onChange={(e) => setCity(e.target.value)} error={action.field("area")} />
        <div className="flex gap-2 pt-1">
          <Button variant="secondary" className="h-12" onClick={onClose}>{t("Cancel")}</Button>
          <Button type="submit" className="h-12 flex-1 text-base" pending={action.pending} disabled={missing}>{t("Submit")}</Button>
        </div>
      </form>
    </Modal>
  );
}

// --- Recent sales, search an invoice, replace ----------------------------------------------------

function SalesLookup({ register, replace, onClose, onShow }: { register: Register; replace: boolean; onClose: () => void; onShow: (sale: PosSale) => void }) {
  const { company, locale, can, t } = useWorkspace();
  const [term, setTerm] = useState("");
  const deferred = useDeferredValue(term);
  const sales = useResource<Page<PosSale>>(withQuery("/pos/sales", { company: company.id, register: deferred.trim() ? undefined : register.id, search: deferred.trim(), page_size: 15 }));
  const rows = sales.data?.results ?? [];
  // A search also looks through the previous system's invoices.
  type OldRow = { source?: string; id: number; number: string; date: string | null; customer_name: string; customer_phone?: string; branch_name: string; sale_status?: string; total: string; amount_paid: string; amount_due: string; details?: LegacyDocument["details"] };
  const older = useResource<Page<OldRow>>(deferred.trim() && can("sales.invoice.view") ? withQuery("/sales/invoices/all", { company: company.id, search: deferred.trim(), page_size: 30 }) : null);
  const oldRows = (older.data?.results ?? []).filter((row) => row.source === "old");
  const [oldOpen, setOldOpen] = useState<OldRow | null>(null);
  const bring = useAction();
  const router = useRouter();
  // An old invoice is brought here first; then the usual return opens on it.
  const returnOld = (row: OldRow) => bring.run(async () => {
    const invoice = await api.post<{ id: number }>(withQuery(`/sales/invoices/old/${Math.abs(row.id)}/adopt`, { company: company.id }));
    router.push(`/sales/credit-notes?invoice=${invoice.id}`);
  });
  if (oldOpen) {
    return <LegacyDetails doc={{ id: -oldOpen.id, kind: "sale", number: oldOpen.number, date: oldOpen.date, party: oldOpen.customer_name, phone: oldOpen.customer_phone ?? "", warehouse: oldOpen.branch_name, status: oldOpen.sale_status ?? "", payment_status: "", total: oldOpen.total, paid: oldOpen.amount_paid, due: oldOpen.amount_due, details: oldOpen.details ?? {} }} onClose={() => setOldOpen(null)} />;
  }
  return (
    <Modal open wide onClose={onClose} title={t(replace ? "Replace" : "Recent sales")}>
      <div className="flex flex-col gap-3">
        {replace ? <p className="text-sm text-ink-soft">{t("Find the invoice, then take the goods back. Sell the replacement as a new sale.")}</p> : null}
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 start-3.5 size-5 -translate-y-1/2 text-ink-faint" />
          <input type="search" autoFocus value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t("Invoice number, customer name or phone")} aria-label={t("Search Invoice")} className="h-12 w-full rounded-lg border border-line-strong bg-surface ps-11 pe-4 text-base" />
        </div>
        <ErrorBanner error={sales.error ?? bring.error} />
        {!sales.data ? <Loading label={t("Loading…")} /> : rows.length === 0 ? (oldRows.length ? null : <p className="py-6 text-center text-sm text-ink-soft">{t("No sales found.")}</p>) : (
          <ul className="max-h-[55vh] divide-y divide-line overflow-y-auto">
            {rows.map((sale) => (
              <li key={sale.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{sale.number}{sale.status === "voided" ? <span className="ms-2 rounded bg-danger-soft px-1.5 py-0.5 text-xs text-danger">{t("Voided")}</span> : null}</span>
                  <span className="block truncate text-xs text-ink-soft">{sale.date} {formatTime(sale.created_at, locale)} · {sale.customer_name}</span>
                </span>
                <span className="font-bold tabular-nums">{formatMoney(sale.total, sale.currency, locale)}</span>
                <Button variant="secondary" className="!h-10" onClick={() => onShow(sale)}><Printer aria-hidden className="size-4" />{t("Receipt")}</Button>
                {sale.status !== "voided" && can("sales.credit_note.create") ? <ButtonLink href={`/sales/credit-notes?invoice=${sale.invoice}`} variant={replace ? "primary" : "secondary"} className="!h-10"><Undo2 aria-hidden className="size-4" />{t("Return")}</ButtonLink> : null}
              </li>
            ))}
          </ul>
        )}
        {oldRows.length ? (
          <ul className="max-h-[40vh] divide-y divide-line overflow-y-auto border-t border-line">
            {oldRows.map((row) => (
              <li key={row.id} className="flex items-center gap-2">
                <button type="button" onClick={() => setOldOpen(row)} className="flex min-w-0 flex-1 flex-wrap items-center gap-3 py-2.5 text-start hover:bg-surface-muted/60">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{row.number}</span>
                    <span className="block truncate text-xs text-ink-soft">{row.date} · {row.customer_name}{row.customer_phone && row.customer_phone !== row.customer_name ? ` · ${row.customer_phone}` : ""} · {row.branch_name}</span>
                  </span>
                  <span className="text-end">
                    <span className="block font-bold tabular-nums">{formatMoney(row.total, company.currency, locale)}</span>
                    {Number(row.amount_due) > 0 ? <span className="block text-xs font-semibold text-warning tabular-nums">{t("Due")} {formatMoney(row.amount_due, company.currency, locale)}</span> : null}
                  </span>
                </button>
                {can("sales.credit_note.create") ? <Button variant={replace ? "primary" : "secondary"} className="!h-10" pending={bring.pending} onClick={() => returnOld(row)}><Undo2 aria-hidden className="size-4" />{t("Return")}</Button> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Modal>
  );
}

function TodayModal({ register, showProfit, onClose }: { register: Register; showProfit: boolean; onClose: () => void }) {
  const { company, locale, t } = useWorkspace();
  const today = useResource<TodayFigures>(`/pos/registers/${register.id}/today`);
  return (
    <Modal open onClose={onClose} title={t("Today's sale")}>
      <ErrorBanner error={today.error} />
      {!today.data ? <Loading label={t("Loading…")} /> : (
        <dl className="divide-y divide-line">
          <div className="flex justify-between py-3"><dt className="text-ink-soft">{t("Sales count")}</dt><dd className="text-lg font-bold tabular-nums">{today.data.sales_count}</dd></div>
          <div className="flex justify-between py-3"><dt className="text-ink-soft">{t("Today's sale")}</dt><dd className="text-2xl font-bold tabular-nums">{formatMoney(today.data.sales_total, company.currency, locale)}</dd></div>
          {showProfit ? <div className="flex justify-between py-3"><dt className="text-ink-soft">{t("Today's profit")}</dt><dd className="text-lg font-bold tabular-nums">{formatMoney(today.data.profit, company.currency, locale)}</dd></div> : null}
          {today.data.month_target ? (
            <div className="flex flex-col gap-2 py-3">
              <div className="flex justify-between gap-4"><dt className="text-ink-soft">{t("Sold this month, after returns")}</dt><dd className="text-lg font-bold tabular-nums">{formatMoney(today.data.month_total!, company.currency, locale)}</dd></div>
              {Number(today.data.month_returned) ? <div className="flex justify-between gap-4 text-sm"><dt className="text-ink-soft">{t("Returned this month")}</dt><dd className="tabular-nums">{formatMoney(today.data.month_returned!, company.currency, locale)}</dd></div> : null}
              <div className="flex justify-between gap-4"><dt className="text-ink-soft">{t("Target of the month")}</dt><dd className="text-lg font-bold tabular-nums">{formatMoney(today.data.month_target, company.currency, locale)}</dd></div>
              <TargetBar percent={reached(today.data)} />
            </div>
          ) : null}
        </dl>
      )}
    </Modal>
  );
}
