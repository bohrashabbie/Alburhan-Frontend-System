"use client";

import { Banknote, Briefcase, Clock, CreditCard, LayoutGrid, Lightbulb, Link2, Maximize, Minus, PauseCircle, Plus, Printer, Search, ShoppingBag, Star, Tag, Trash2, Undo2, UserRound, X } from "lucide-react";
import { type KeyboardEvent, useDeferredValue, useEffect, useRef, useState } from "react";

import { CustomerPhone, CustomerPicker } from "@/components/customer-picker";
import { PhoneField } from "@/components/phone-field";
import { Button, ButtonLink, EmptyState, ErrorBanner, IconButton, Loading, Modal, SelectField, TextField } from "@/components/ui";
import { api, withQuery } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { useAction, useResource } from "@/lib/hooks";
import { decimalsOf, formatAmount, fromMinor, toMinor } from "@/lib/money";
import { CloseShiftForm, formatTime, lineTotals, OpenShiftForm, POS_METHODS, PrintButton, ReceiptSlip, trimQty, useRegisters } from "@/lib/pos";
import type { Customer, CustomerGroup, Page, PosCatalog, PosMethod, PosProduct, PosSale, Register, Shift, StoreStock } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

/** One product of the sale. The discount is for the whole sale; stores are chosen at the end. */
type CartLine = { product: PosProduct; quantity: string };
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

// --- Register + shift, then the till -------------------------------------------------------------

/** The till: register + shift bar, then the catalogue and cart. Used by the ERP's POS area and the
 * stand-alone POS website (/till). */
export function TillScreen() {
  const { can, name, t } = useWorkspace();
  const { registers, loading, error, refresh } = useRegisters();
  const [choice, setChoice] = useState<number | null>(null);
  const register = registers.find((item) => item.id === choice) ?? registers.find((item) => item.open_shift) ?? registers[0] ?? null;
  const open = register?.open_shift ?? null;
  const live = useResource<Shift>(open ? `/pos/shifts/${open.id}` : null);
  const [opening, setOpening] = useState(false);
  const [closing, setClosing] = useState(false);

  if (loading) return <Loading label={t("Loading…")} />;
  if (error) return <ErrorBanner error={error} />;
  if (!register) {
    return (
      <EmptyState
        title={t("No registers in this branch yet.")}
        description="Add a register under POS → Registers: it needs a warehouse, a price list, the cash and card journals and a walk-in customer."
        action={can("pos.register.create") ? <ButtonLink href="/pos/registers">{t("Registers")}</ButtonLink> : undefined}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ShiftBar registers={registers} register={register} shift={live.data ?? null} onPick={setChoice} onOpen={() => setOpening(true)} onClose={() => setClosing(true)} />
      {!open ? (
        <EmptyState
          title={t("No shift open")}
          description={t("Open a shift on this register to start selling.")}
          action={can("pos.shift.open") ? <Button onClick={() => setOpening(true)}>{t("Open shift")}</Button> : undefined}
        />
      ) : (
        <Till key={register.id} register={register} shift={live.data ?? null} onSold={() => live.mutate()} onCloseShift={() => setClosing(true)} />
      )}
      {opening ? (
        <Modal open onClose={() => setOpening(false)} title={`${t("Open shift")} · ${name(register)}`}>
          <OpenShiftForm registers={registers} presetRegister={register} onDone={() => { setOpening(false); refresh(); }} onCancel={() => setOpening(false)} />
        </Modal>
      ) : null}
      {closing && live.data ? (
        <Modal open onClose={() => setClosing(false)} title={`${t("Close shift")} · ${live.data.number}`}>
          <CloseShiftForm shift={live.data} onDone={() => { setClosing(false); refresh(); }} onCancel={() => setClosing(false)} />
        </Modal>
      ) : null}
    </div>
  );
}

function ShiftBar({ registers, register, shift, onPick, onOpen, onClose }: { registers: Register[]; register: Register; shift: Shift | null; onPick: (id: number) => void; onOpen: () => void; onClose: () => void }) {
  const { company, locale, can, name, t } = useWorkspace();
  const money = (value: string) => formatMoney(value, company.currency, locale);
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-line bg-surface px-4 py-2">
      <div>
        {registers.length > 1 ? (
          <SelectField label={t("Register")} value={String(register.id)} onChange={(e) => onPick(Number(e.target.value))}>
            {registers.map((item) => <option key={item.id} value={item.id}>{item.code} · {name(item)}</option>)}
          </SelectField>
        ) : (
          <span className="text-base font-bold tracking-tight">{register.code} · {name(register)}</span>
        )}
      </div>
      <div className="text-sm">
        {shift ? (
          <span className="text-ink-soft">
            <span className="font-semibold text-ink">{shift.number}</span> · {t("Opened")} {formatTime(shift.opened_at, locale)} · {shift.opened_by_name}
          </span>
        ) : (
          <span className="text-ink-faint">{t("No shift open")}</span>
        )}
      </div>
      {shift ? (
        <dl className="flex gap-5 text-sm [&>div]:flex [&>div]:items-baseline [&>div]:gap-1.5">
          <div><dt className="text-ink-soft">{t("Sales count")}</dt><dd className="font-semibold tabular-nums">{shift.totals.sales_count}</dd></div>
          <div><dt className="text-ink-soft">{t("Net sales")}</dt><dd className="font-semibold tabular-nums">{money(shift.totals.net_total)}</dd></div>
          <div><dt className="text-ink-soft">{t("Expected cash in drawer")}</dt><dd className="font-semibold tabular-nums">{money(shift.totals.expected_cash)}</dd></div>
        </dl>
      ) : null}
      <span className="flex-1" />
      {shift ? (can("pos.shift.close") ? <Button variant="secondary" onClick={onClose}>{t("Close shift")}</Button> : null) : can("pos.shift.open") ? <Button onClick={onOpen}>{t("Open shift")}</Button> : null}
    </div>
  );
}

// --- The till: the sale on the start side, products on the end side ------------------------------
// Laid out like the till Al-Burhan's shops used before (date, reference, customer, the sale table,
// Cash / KNET / Link along the bottom; Category / Brand / Featured over the products), with fewer
// steps: discount and shipping are typed in place, and one Finalize window takes the payment, the
// notes and which store each product is taken from.

const round = (value: bigint, divisor: bigint) => (value + divisor / 2n) / divisor;

/** What the sale comes to: the discount is for the whole sale and is spread over the lines. */
function figure(cart: CartLine[], discount: OrderDiscount, shipping: string, taxRate: string, decimals: number, sample: boolean) {
  const rate = toMinor(taxRate || "0", 2);
  const gross = cart.map((line) => lineTotals(line.product.price, line.quantity, "0", "0", decimals).net);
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
  cash: "bg-success text-white hover:bg-success-strong",
  knet: "bg-accent text-white hover:bg-accent-strong",
  link: "bg-accent-soft text-accent-strong hover:brightness-95",
};

function Till({ register, shift, onSold, onCloseShift }: { register: Register; shift: Shift | null; onSold: () => void; onCloseShift: () => void }) {
  const { company, locale, name, can, isAdmin, t } = useWorkspace();
  const decimals = decimalsOf(company.currency);
  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search);
  const [category, setCategory] = useState<number | null>(null);
  const [brand, setBrand] = useState<number | null>(null);
  const [featured, setFeatured] = useState(false);
  const catalog = useResource<PosCatalog>(withQuery(`/pos/registers/${register.id}/catalog`, { search: deferred.trim(), category, brand, featured: featured ? "1" : undefined, limit: 120 }));
  const taxRate = catalog.data?.tax_rate ?? "0";
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [reference, setReference] = useState("");
  const [discount, setDiscount] = useState<OrderDiscount>({ mode: "amount", value: "" });
  const [shipping, setShipping] = useState("");
  const [sample, setSample] = useState(false);
  const [paying, setPaying] = useState<"cash" | "knet" | "link" | null>(null);
  const [done, setDone] = useState<PosSale | null>(null);
  const [lastSale, setLastSale] = useState<PosSale | null>(null);
  const [panel, setPanel] = useState<"categories" | "brands" | "customer" | "sales" | "replace" | "register" | "today" | "held" | null>(null);
  // Read once when the till opens (it only ever renders in the browser, after the register loads).
  const [held, setHeld] = useState<HeldSale[]>(() => (typeof window === "undefined" ? [] : readHeld(register.id)));
  const searchBox = useRef<HTMLInputElement>(null);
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
    setCart(sale.cart.map((line) => ({ product: line.product, quantity: line.quantity })));
    setCustomer(sale.customer);
    setPanel(null);
  };

  const products = catalog.data?.products ?? [];
  const categories = catalog.data?.categories ?? [];
  const brands = catalog.data?.brands ?? [];
  const inCart = (product: PosProduct) => cart.find((line) => line.product.id === product.id);
  const add = (product: PosProduct) =>
    setCart((lines) => {
      const existing = lines.find((line) => line.product.id === product.id);
      if (!existing) return [...lines, { product, quantity: "1" }];
      return lines.map((line) => (line === existing ? { ...line, quantity: String(Number(line.quantity || "0") + 1) } : line));
    });
  const setQuantity = (product: PosProduct, quantity: string) => setCart((lines) => lines.map((line) => (line.product.id === product.id ? { ...line, quantity } : line)));
  const remove = (product: PosProduct) => setCart((lines) => lines.filter((line) => line.product.id !== product.id));
  const step = (line: CartLine, delta: number) => {
    const next = Number(line.quantity || "0") + delta;
    if (next <= 0) remove(line.product);
    else setQuantity(line.product, String(next));
  };

  const onSearchKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const term = search.trim();
    if (!term) return;
    const hit = products.find((item) => item.barcode === term || item.sku.toLowerCase() === term.toLowerCase()) ?? (products.length === 1 ? products[0] : null);
    if (hit) {
      add(hit);
      setSearch("");
    }
  };

  const figures = figure(cart, discount, shipping, taxRate, decimals, sample);
  const itemCount = cart.reduce((sum, line) => sum + Number(line.quantity || "0"), 0);
  const canPay = cart.length > 0 && cart.every((line) => Number(line.quantity) > 0);

  const finished = (sale: PosSale) => {
    setDone(sale);
    setLastSale(sale);
    clear();
    setPaying(null);
    onSold();
  };
  const box = "h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm";
  const filterStyle = (on: boolean) => `flex h-12 items-center justify-center gap-2 rounded-xl border text-base font-semibold ${on ? "border-accent bg-accent text-white" : "border-line-strong bg-surface text-ink hover:bg-surface-muted"}`;
  const tool = "flex size-11 items-center justify-center rounded-lg border border-line-strong bg-surface text-ink hover:bg-surface-muted";
  const filterName = category !== null ? name(categories.find((item) => item.id === category) ?? { name: "" }) : brand !== null ? name(brands.find((item) => item.id === brand) ?? { name: "" }) : featured ? t("Featured") : "";

  // The sale panel ends at the bottom of the screen, so the pay buttons are always in view.
  const salePanel = useRef<HTMLElement>(null);
  const [fit, setFit] = useState<number | null>(null);
  useEffect(() => {
    const measure = () => {
      const panel = salePanel.current;
      if (!panel || window.innerWidth < 1024) return setFit(null);
      setFit(Math.max(460, window.innerHeight - (panel.getBoundingClientRect().top + window.scrollY) - 12));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(420px,5fr)_7fr]">
      {/* The sale: stays on screen, so the pay buttons never scroll away */}
      <section ref={salePanel} style={fit ? { maxHeight: fit } : undefined} className="flex min-w-0 flex-col rounded-xl border border-line bg-surface">
        <div className="grid gap-2 p-3 sm:grid-cols-[8.5rem_1fr]">
          <input aria-label={t("Date")} readOnly value={new Date().toLocaleDateString("en-GB").replaceAll("/", "-")} className={`${box} bg-surface-muted/50 tabular-nums`} />
          <input aria-label={t("Reference")} value={reference} onChange={(e) => setReference(e.target.value)} placeholder={t("Type reference number")} className={box} />
          <div className="flex items-end gap-2 sm:col-span-2">
            <div className="min-w-0 flex-1">
              {customer ? (
                <div className="flex h-11 items-center justify-between gap-2 rounded-lg border border-line-strong bg-surface px-3 text-sm">
                  <span className="flex min-w-0 items-center gap-2"><UserRound aria-hidden className="size-4 shrink-0 text-ink-soft" /><span className="truncate font-semibold">{name(customer)}</span><span className="text-xs text-ink-soft"><CustomerPhone customer={customer} /></span></span>
                  <button type="button" aria-label={t("Clear")} onClick={() => setCustomer(null)} className="rounded-md p-1 text-ink-soft hover:bg-surface-muted"><X aria-hidden className="size-4" /></button>
                </div>
              ) : (
                <CustomerPicker label="" allowAdd={false} value={null} onChange={setCustomer} />
              )}
            </div>
            {can("partners.customer.create") ? (
              <button type="button" aria-label={t("Add customer")} title={t("Add customer")} onClick={() => setPanel("customer")} className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-link text-link hover:bg-link/10"><Plus aria-hidden className="size-5" /></button>
            ) : null}
          </div>
          <p className="text-xs text-ink-soft sm:col-span-2">
            {customer ? null : <>{t("No customer chosen")}: {name({ name: register.walk_in_customer_name, name_ar: register.walk_in_customer_name_ar })} · </>}
            {register.warehouse_name ?? name(register)} · {name(company)}
          </p>
          <div className="relative sm:col-span-2">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 start-3.5 size-5 -translate-y-1/2 text-ink-faint" />
            <input ref={searchBox} type="search" autoFocus value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={onSearchKey} placeholder={t("Scan/Search product by name/code")} aria-label={t("Scan/Search product by name/code")} className="h-12 w-full rounded-lg border border-line-strong bg-surface ps-11 pe-4 text-base placeholder:text-ink-faint" />
          </div>
        </div>

        <div className="min-h-[6rem] flex-1 overflow-y-auto border-t border-line">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface text-start text-[13px] font-semibold">
              <tr className="border-b border-line">
                <th scope="col" className="px-3 py-2 text-start">{t("Product")}</th>
                <th scope="col" className="px-2 py-2 text-end">{t("Price")}</th>
                <th scope="col" className="px-2 py-2 text-center">{t("Quantity")}</th>
                <th scope="col" className="px-2 py-2 text-end">{t("SubTotal")}</th>
                <th scope="col" className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {cart.map((line, index) => {
                const short = line.product.stock !== null && Number(line.quantity || "0") > Number(line.product.stock);
                return (
                  <tr key={line.product.id}>
                    <td className="px-3 py-2">
                      <span className="block font-medium">{name(line.product)}</span>
                      <span className="block font-mono text-[11px] text-ink-soft">{line.product.sku}</span>
                      {short ? <span className="mt-0.5 inline-block rounded bg-warning-soft px-1.5 py-0.5 text-[11px] font-medium text-warning">{t("Only")} {trimQty(line.product.stock ?? "0")} {t("here")} · {t("choose other stores when you finalize")}</span> : null}
                    </td>
                    <td className="px-2 py-2 text-end tabular-nums">{formatAmount(line.product.price, decimals)}</td>
                    <td className="px-2 py-2">
                      <span className="mx-auto flex w-fit items-center rounded-lg border border-line-strong">
                        <button type="button" aria-label={t("Less")} onClick={() => step(line, -1)} className="flex size-10 items-center justify-center rounded-s-lg hover:bg-surface-muted"><Minus aria-hidden className="size-4" /></button>
                        <input aria-label={t("Quantity")} inputMode={line.product.allow_decimal ? "decimal" : "numeric"} value={line.quantity} onChange={(e) => setQuantity(line.product, e.target.value)} onFocus={(e) => e.target.select()} className="h-10 w-14 border-x border-line-strong bg-surface text-center text-base font-semibold tabular-nums" />
                        <button type="button" aria-label={t("More")} onClick={() => step(line, 1)} className="flex size-10 items-center justify-center rounded-e-lg hover:bg-surface-muted"><Plus aria-hidden className="size-4" /></button>
                      </span>
                    </td>
                    <td className="px-2 py-2 text-end font-semibold tabular-nums">{money(figures.gross[index])}</td>
                    <td className="pe-2"><IconButton label={t("Remove")} onClick={() => remove(line.product)}><Trash2 aria-hidden className="size-4 text-danger" /></IconButton></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {cart.length === 0 ? <p className="px-4 py-12 text-center text-sm text-ink-soft">{t("Tap a product, or scan its barcode, to start the sale.")}</p> : null}
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-line px-4 py-2 text-sm">
          <div className="flex items-center justify-between"><span className="text-ink-soft">{t("Items")}</span><span className="font-semibold tabular-nums">{cart.length} ({trimQty(String(itemCount))})</span></div>
          <div className="flex items-center justify-between"><span className="text-ink-soft">{t("Total")}</span><span className="font-semibold tabular-nums">{money(figures.grossTotal)}</span></div>
          <label className="flex items-center justify-between gap-2">
            <span className="text-ink-soft">{t("Discount")}</span>
            <span className="flex items-center gap-1">
              <input aria-label={t("Discount")} inputMode="decimal" disabled={sample} value={discount.value} onChange={(e) => setDiscount({ ...discount, value: e.target.value })} onFocus={(e) => e.target.select()} placeholder="0" className="h-10 w-20 rounded-lg border border-line-strong bg-surface px-2 text-end tabular-nums disabled:bg-surface-muted" />
              <span className="inline-flex rounded-lg border border-line-strong p-0.5 text-xs" role="group" aria-label={t("Discount as")}>
                {(["amount", "percent"] as const).map((mode) => (
                  <button key={mode} type="button" aria-pressed={discount.mode === mode} onClick={() => setDiscount({ mode, value: "" })} className={`h-8 min-w-8 rounded-md px-1.5 font-semibold ${discount.mode === mode ? "bg-accent text-white" : "text-ink-soft hover:bg-surface-muted"}`}>{mode === "percent" ? "%" : company.currency}</button>
                ))}
              </span>
            </span>
          </label>
          <label className="flex items-center justify-between gap-2">
            <span className="text-ink-soft">{t("Shipping")}</span>
            <input aria-label={t("Shipping")} inputMode="decimal" disabled={sample} value={shipping} onChange={(e) => setShipping(e.target.value)} onFocus={(e) => e.target.select()} placeholder="0" className="h-10 w-24 rounded-lg border border-line-strong bg-surface px-2 text-end tabular-nums disabled:bg-surface-muted" />
          </label>
          {figures.off > 0n && !sample ? <div className="col-span-2 flex justify-between text-xs text-ink-soft"><span>{t("Discount given")}</span><span className="tabular-nums">−{money(figures.off)}</span></div> : null}
          {figures.tax > 0n ? <div className="col-span-2 flex justify-between text-xs text-ink-soft"><span>{t("VAT")} {trimQty(taxRate)}%</span><span className="tabular-nums">{money(figures.tax)}</span></div> : null}
        </div>
        <div className="flex items-baseline justify-between gap-3 bg-panel px-4 py-2.5 text-panel-ink">
          <span className="text-base font-medium text-panel-ink-soft">{t("Grand Total")}</span>
          <span className="text-3xl font-bold tabular-nums">{money(figures.total)}</span>
        </div>
        {can("sales.discount.approve") || isAdmin ? (
          <label className="flex items-center gap-2 px-4 py-1.5 text-sm">
            <input type="checkbox" checked={sample} onChange={(e) => setSample(e.target.checked)} className="size-5" />
            <span>{t("Sample invoice")} <span className="text-xs text-ink-soft">({t("Unit Price unchanged, Grand Total 0")})</span></span>
          </label>
        ) : null}

        <div className="grid grid-cols-3 gap-2 border-t border-line p-2.5">
          {(["cash", "knet", "link"] as const).map((method) => (
            <button key={method} type="button" disabled={!canPay} onClick={() => setPaying(method)} className={`flex h-14 items-center justify-center gap-2 rounded-xl text-base font-bold disabled:opacity-40 ${PAY_STYLE[method]}`}>
              {method === "cash" ? <Banknote aria-hidden className="size-5" /> : method === "knet" ? <CreditCard aria-hidden className="size-5" /> : <Link2 aria-hidden className="size-5" />}
              {t(method === "cash" ? "Cash" : method === "knet" ? "KNET" : "Link")}
            </button>
          ))}
          <button type="button" disabled={cart.length === 0} onClick={clear} className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-danger-soft text-sm font-semibold text-danger hover:brightness-95 disabled:opacity-40"><X aria-hidden className="size-4" />{t("Cancel")}</button>
          <button type="button" onClick={() => setPanel("sales")} className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface text-sm font-semibold text-ink hover:bg-surface-muted"><Clock aria-hidden className="size-4" />{t("Recent sales")}</button>
          <button type="button" onClick={() => setPanel("replace")} className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-surface text-sm font-semibold text-ink hover:bg-surface-muted"><Undo2 aria-hidden className="size-4" />{t("Replace")}</button>
        </div>
      </section>

      {/* Products */}
      <section className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button type="button" className={`${tool} relative`} title={cart.length ? t("Hold this sale") : t("Held sales")} aria-label={cart.length ? t("Hold this sale") : t("Held sales")} onClick={() => (cart.length ? hold() : setPanel("held"))}>
            <PauseCircle aria-hidden className="size-5" />
            {held.length ? <span className="absolute -end-1 -top-1 flex size-5 items-center justify-center rounded-full bg-link text-[11px] font-semibold text-white">{held.length}</span> : null}
          </button>
          <button type="button" className={tool} title={t("Full screen")} aria-label={t("Full screen")} onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}><Maximize aria-hidden className="size-5" /></button>
          <button type="button" className={tool} disabled={!lastSale} title={t("Print last receipt")} aria-label={t("Print last receipt")} onClick={() => setDone(lastSale)}><Printer aria-hidden className="size-5" /></button>
          <button type="button" className={tool} title={t("Cash register details")} aria-label={t("Cash register details")} onClick={() => setPanel("register")}><Briefcase aria-hidden className="size-5" /></button>
          <button type="button" className={tool} title={t("Today's sale")} aria-label={t("Today's sale")} onClick={() => setPanel("today")}><ShoppingBag aria-hidden className="size-5" /></button>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <button type="button" onClick={() => setPanel("categories")} className={filterStyle(category !== null)}><LayoutGrid aria-hidden className="size-4.5" />{t("Category")}</button>
          <button type="button" onClick={() => setPanel("brands")} className={filterStyle(brand !== null)}><Tag aria-hidden className="size-4.5" />{t("Brand")}</button>
          <button type="button" onClick={() => { setFeatured(!featured); setCategory(null); setBrand(null); }} className={filterStyle(featured)}><Star aria-hidden className="size-4.5" />{t("Featured")}</button>
        </div>
        {filterName ? (
          <button type="button" onClick={() => { setCategory(null); setBrand(null); setFeatured(false); }} className="inline-flex h-9 w-fit items-center gap-2 rounded-full bg-accent px-3.5 text-sm font-medium text-white">
            {filterName}<X aria-hidden className="size-4" /><span className="sr-only">{t("Show all products")}</span>
          </button>
        ) : null}
        <ErrorBanner error={catalog.error} />
        {!catalog.data ? (
          <Loading label={t("Loading…")} />
        ) : !catalog.data.price_list ? (
          <EmptyState title={t("No prices yet.")} description="This register has no valid price list. Set one on the register, or mark a price list as the company default." />
        ) : products.length === 0 ? (
          <EmptyState title={t("No products match.")} description={search ? "Try another word, the SKU or scan the barcode again." : "Add prices to the register's price list to sell products here."} />
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {products.map((product) => {
              const line = inCart(product);
              const out = product.stock !== null && Number(product.stock) <= 0;
              return (
                <button key={product.id} type="button" onClick={() => add(product)} className={`pos-tile relative flex flex-col overflow-hidden rounded-lg border bg-surface p-2 text-center hover:shadow-md ${line ? "border-link ring-2 ring-link/20" : "border-line hover:border-line-strong"}`}>
                  {line ? <span className="absolute top-2 end-2 z-10 inline-flex min-w-7 items-center justify-center rounded-full bg-link px-2 py-0.5 text-xs font-bold text-white tabular-nums">{trimQty(line.quantity)}</span> : null}
                  {product.stock !== null ? (
                    <span className={`absolute top-2 start-2 z-10 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap tabular-nums shadow-sm ${out ? "bg-danger-soft text-danger" : "bg-surface/90 text-ink-soft"}`}>{out ? t("Other stores") : `${product.stock} ${t("in stock")}`}</span>
                  ) : null}
                  {product.image ? (
                    // eslint-disable-next-line @next/next/no-img-element -- signed S3 link
                    <img src={product.image} alt="" className="aspect-[4/3] w-full rounded-md bg-surface object-contain" />
                  ) : (
                    <span aria-hidden className="flex aspect-[4/3] w-full items-center justify-center rounded-md bg-surface-muted text-ink-faint"><Lightbulb className="size-9" strokeWidth={1.25} /></span>
                  )}
                  <span className="mt-1.5 font-mono text-[11px] text-ink-soft">{product.sku}</span>
                  <span className="line-clamp-2 min-h-10 text-sm leading-5 font-medium">{name(product)}</span>
                  <span className="mt-1 text-base font-bold tabular-nums">{formatMoney(product.price, company.currency, locale)}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {paying ? (
        <FinalizeSale
          register={register}
          cart={cart}
          total={figures.total}
          decimals={decimals}
          method={paying}
          walkIn={!customer}
          onCancel={() => setPaying(null)}
          onSubmit={async (details) => {
            const sale = await api.post<PosSale>("/pos/sales/checkout", {
              shift: shift?.id ?? register.open_shift?.id,
              customer: customer?.id ?? null,
              reference,
              sample,
              shipping: fromMinor(figures.ship, decimals),
              lines: cart.map((line, index) => ({
                product: line.product.id,
                quantity: line.quantity || "1",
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
          <div className="grid max-h-[65vh] grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3">
            <button type="button" onClick={() => { setCategory(null); setBrand(null); setPanel(null); }} className="h-14 rounded-lg border border-line-strong text-sm font-semibold hover:bg-surface-muted">{t("All")}</button>
            {(panel === "categories" ? categories : brands).map((item) => (
              <button key={item.id} type="button" onClick={() => { setFeatured(false); if (panel === "categories") { setCategory(item.id); setBrand(null); } else { setBrand(item.id); setCategory(null); } setPanel(null); }} className="h-14 rounded-lg border border-line-strong px-2 text-sm font-semibold hover:bg-surface-muted">{name(item)}</button>
            ))}
          </div>
        </Modal>
      ) : null}
      {panel === "customer" ? <AddCustomer onClose={() => setPanel(null)} onCreated={(created) => { setCustomer(created); setPanel(null); }} /> : null}
      {panel === "sales" || panel === "replace" ? <SalesLookup register={register} replace={panel === "replace"} onClose={() => setPanel(null)} onShow={(sale) => { setPanel(null); setDone(sale); }} /> : null}
      {panel === "register" ? (
        <Modal open onClose={() => setPanel(null)} title={t("Cash register details")}>
          {shift ? (
            <div className="flex flex-col gap-4">
              <dl className="divide-y divide-line text-sm">
                <div className="flex justify-between py-2"><dt className="text-ink-soft">{t("Shift")}</dt><dd className="font-semibold">{shift.number}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-ink-soft">{t("Opened")}</dt><dd>{formatTime(shift.opened_at, locale)} · {shift.opened_by_name}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-ink-soft">{t("Sales count")}</dt><dd className="font-semibold tabular-nums">{shift.totals.sales_count}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-ink-soft">{t("Net sales")}</dt><dd className="font-semibold tabular-nums">{formatMoney(shift.totals.net_total, company.currency, locale)}</dd></div>
                <div className="flex justify-between py-2 text-base"><dt className="font-semibold">{t("Expected cash in drawer")}</dt><dd className="font-bold tabular-nums">{formatMoney(shift.totals.expected_cash, company.currency, locale)}</dd></div>
              </dl>
              {can("pos.shift.close") ? <Button variant="secondary" className="h-12" onClick={() => { setPanel(null); onCloseShift(); }}>{t("Close shift")}</Button> : null}
            </div>
          ) : <Loading label={t("Loading…")} />}
        </Modal>
      ) : null}
      {panel === "today" ? <TodayModal register={register} showProfit={isAdmin} onClose={() => setPanel(null)} /> : null}
      <Modal open={panel === "held"} onClose={() => setPanel(null)} title={t("Held sales")}>
        {held.length === 0 ? <p className="text-sm text-ink-soft">{t("No sales are on hold.")}</p> : (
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
            <div className="print-area"><ReceiptSlip sale={done} /></div>
            {Number(done.change_given) > 0 ? (
              <div className="flex items-center justify-between rounded-xl border border-line bg-surface-muted/50 px-4 py-3">
                <span className="text-sm font-medium">{t("Change")}</span>
                <span className="text-2xl font-bold tabular-nums">{formatMoney(done.change_given, company.currency, locale)}</span>
              </div>
            ) : null}
            <div className="flex gap-2">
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

type Finalized = { payments: { method: PosMethod; amount: string; reference: string }[]; sources: Record<number, { warehouse: number; quantity: string }[]>; saleNote: string; staffNote: string; paymentNote: string };
const QUICK_CASH = [1, 5, 10, 20, 50, 100];

function FinalizeSale({ register, cart, total, decimals, method: firstMethod, walkIn, onCancel, onSubmit }: { register: Register; cart: CartLine[]; total: bigint; decimals: number; method: PosMethod; walkIn: boolean; onCancel: () => void; onSubmit: (details: Finalized) => Promise<void> }) {
  const { company, name, t } = useWorkspace();
  const money = (minor: bigint) => formatAmount(fromMinor(minor, decimals), decimals);
  const [method, setMethod] = useState<PosMethod>(firstMethod);
  const [received, setReceived] = useState(fromMinor(total, decimals));
  const [paying, setPaying] = useState(fromMinor(total, decimals));
  const [payRef, setPayRef] = useState("");
  const [paymentNote, setPaymentNote] = useState("");
  const [saleNote, setSaleNote] = useState("");
  const [staffNote, setStaffNote] = useState("");
  const action = useAction();

  // Where the goods come from: every store's free stock for the products of this sale.
  const stocked = cart.filter((line) => line.product.stock !== null);
  const stores = useResource<Record<string, StoreStock[]>>(stocked.length ? withQuery(`/pos/registers/${register.id}/stores`, { products: stocked.map((line) => line.product.id).join(",") }) : null);
  const [picked, setPicked] = useState<Record<number, Record<number, string>>>({});
  /** Until the cashier changes it: this till's store first, then the stores with the most. */
  const suggestion = (line: CartLine): Record<number, string> => {
    let left = Number(line.quantity || "0");
    const fill: Record<number, string> = {};
    for (const row of stores.data?.[line.product.id] ?? []) {
      const take = Math.min(left, Number(row.free));
      if (take > 0) fill[row.warehouse] = String(take);
      left -= take;
    }
    return fill;
  };
  const picks = (line: CartLine) => picked[line.product.id] ?? suggestion(line);
  const chosen = (line: CartLine) => Object.values(picks(line)).reduce((sum, value) => sum + Number(value || "0"), 0);
  const storesOk = !stocked.length || (Boolean(stores.data) && stocked.every((line) => {
    const rows = stores.data?.[line.product.id] ?? [];
    return chosen(line) === Number(line.quantity) && rows.every((row) => Number(picks(line)[row.warehouse] || "0") <= Number(row.free));
  }));

  const payMinor = paying.trim() ? toMinor(paying, decimals) : 0n;
  const receivedMinor = method === "cash" ? (received.trim() ? toMinor(received, decimals) : 0n) : payMinor;
  const due = total - payMinor;
  const change = receivedMinor > payMinor ? receivedMinor - payMinor : 0n;
  const problem = payMinor > total ? t("Paying amount can't be more than the total.") : receivedMinor < payMinor ? t("Received amount is less than the paying amount.") : due > 0n && walkIn ? t("Choose the customer to leave a balance due.") : "";
  const ready = !problem && storesOk;

  const submit = () =>
    action.run(() =>
      onSubmit({
        payments: payMinor > 0n ? [{ method, amount: method === "cash" && due <= 0n ? fromMinor(receivedMinor, decimals) : fromMinor(payMinor, decimals), reference: payRef }] : [],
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
  const area = "min-h-16 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm";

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
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {POS_METHODS.filter(([code]) => code !== "gift_card").map(([code, label]) => (
                  <button key={code} type="button" aria-pressed={method === code} onClick={() => setMethod(code)} className={`h-11 rounded-lg border text-sm font-semibold ${method === code ? "border-accent bg-accent text-white" : "border-line-strong hover:bg-surface-muted"}`}>{t(label)}</button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                {method === "cash" ? <TextField label={t("Received Amount")} inputMode="decimal" autoFocus value={received} onChange={(e) => setReceived(e.target.value)} onFocus={(e) => e.target.select()} /> : <TextField label={t("Reference")} value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder={method === "knet" ? "KNET ref." : ""} />}
                <TextField label={t("Paying Amount")} inputMode="decimal" value={paying} onChange={(e) => setPaying(e.target.value)} onFocus={(e) => e.target.select()} />
              </div>
              <div className="flex items-center justify-between rounded-xl border border-line px-4 py-2.5">
                {due > 0n ? (
                  <><span className="text-sm font-medium text-warning">{t("Balance left due")}</span><span className="text-xl font-bold text-warning tabular-nums">{money(due)}</span></>
                ) : (
                  <><span className="text-sm font-medium">{t("Change")}</span><span className="text-2xl font-bold tabular-nums">{money(change)}</span></>
                )}
              </div>
              {problem ? <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm font-medium text-danger">{problem}</p> : null}
            </div>
            {method === "cash" ? (
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold">{t("Quick Cash")}</span>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-2">
                  {QUICK_CASH.map((value) => (
                    <button key={value} type="button" onClick={() => setReceived(fromMinor((received.trim() && toMinor(received, decimals) !== total ? toMinor(received, decimals) : 0n) + toMinor(String(value), decimals), decimals))} className="h-10 rounded-lg border border-line-strong bg-surface text-sm font-bold tabular-nums hover:bg-surface-muted">+{value}</button>
                  ))}
                </div>
                <button type="button" onClick={() => setReceived(fromMinor(total, decimals))} className="h-10 rounded-lg bg-danger-soft text-sm font-semibold text-danger hover:brightness-95">{t("Clear")}</button>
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
              <ul className="max-h-64 divide-y divide-line overflow-y-auto">
                {stocked.map((line) => {
                  const rows = stores.data?.[line.product.id] ?? [];
                  const values = picks(line);
                  const wrong = chosen(line) !== Number(line.quantity);
                  return (
                    <li key={line.product.id} className="px-4 py-2.5">
                      <p className="flex items-baseline justify-between gap-3 text-sm"><span className="min-w-0 truncate"><span className="font-mono text-xs text-ink-soft">{line.product.sku}</span> <span className="font-medium">{name(line.product)}</span></span><span className="shrink-0 font-bold tabular-nums">{trimQty(line.quantity)} {line.product.uom}</span></p>
                      <div className="mt-1.5 flex flex-wrap gap-2">
                        {rows.filter((row) => row.is_register_store || Number(row.free) > 0 || values[row.warehouse]).map((row) => {
                          const over = Number(values[row.warehouse] || "0") > Number(row.free);
                          return (
                            <label key={row.warehouse} className={`flex items-center gap-2 rounded-lg border px-2 py-1 text-xs ${over ? "border-danger bg-danger-soft" : Number(values[row.warehouse] || "0") > 0 ? "border-link bg-link/5" : "border-line"}`}>
                              <span><span className="font-semibold">{name(row)}</span> <span className="text-ink-soft tabular-nums">· {trimQty(row.free)} {t("free")}</span></span>
                              <input aria-label={`${line.product.sku} ${name(row)}`} inputMode={line.product.allow_decimal ? "decimal" : "numeric"} value={values[row.warehouse] ?? ""} disabled={Number(row.free) <= 0 && !values[row.warehouse]} onChange={(e) => setPicked({ ...picked, [line.product.id]: { ...values, [row.warehouse]: e.target.value } })} onFocus={(e) => e.target.select()} placeholder="0" className="h-9 w-14 rounded-md border border-line-strong bg-surface px-1 text-center text-sm font-semibold tabular-nums disabled:bg-surface-muted" />
                            </label>
                          );
                        })}
                      </div>
                      {wrong ? <p className="mt-1 text-xs font-medium text-danger">{t("Chosen")} {trimQty(String(chosen(line)))} {t("of")} {trimQty(line.quantity)}{chosen(line) < Number(line.quantity) && rows.reduce((sum, row) => sum + Number(row.free), 0) < Number(line.quantity) ? ` · ${t("not enough stock in any store")}` : ""}</p> : null}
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
        <div className="flex gap-2">
          <Button variant="secondary" className="h-13" onClick={onCancel}>{t("Cancel")}</Button>
          <Button type="submit" className="h-13 flex-1 text-base" pending={action.pending} disabled={!ready}>{t("Submit")}</Button>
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
  const missing = !customerName.trim() || !phone || !address.trim() || !city.trim();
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
        <TextField label={`${t("Address")} *`} required value={address} onChange={(e) => setAddress(e.target.value)} error={action.field("address")} />
        <TextField label={`${t("City")} *`} required value={city} onChange={(e) => setCity(e.target.value)} error={action.field("area")} />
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
  return (
    <Modal open wide onClose={onClose} title={t(replace ? "Replace" : "Recent sales")}>
      <div className="flex flex-col gap-3">
        {replace ? <p className="text-sm text-ink-soft">{t("Find the invoice, then take the goods back. Sell the replacement as a new sale.")}</p> : null}
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 start-3.5 size-5 -translate-y-1/2 text-ink-faint" />
          <input type="search" autoFocus value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t("Invoice number, customer name or phone")} aria-label={t("Search Invoice")} className="h-12 w-full rounded-lg border border-line-strong bg-surface ps-11 pe-4 text-base" />
        </div>
        <ErrorBanner error={sales.error} />
        {!sales.data ? <Loading label={t("Loading…")} /> : rows.length === 0 ? <p className="py-6 text-center text-sm text-ink-soft">{t("No sales found.")}</p> : (
          <ul className="max-h-[55vh] divide-y divide-line overflow-y-auto">
            {rows.map((sale) => (
              <li key={sale.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{sale.number}{sale.status === "voided" ? <span className="ms-2 rounded bg-danger-soft px-1.5 py-0.5 text-[11px] text-danger">{t("Voided")}</span> : null}</span>
                  <span className="block truncate text-xs text-ink-soft">{sale.date} {formatTime(sale.created_at, locale)} · {sale.customer_name}</span>
                </span>
                <span className="font-bold tabular-nums">{formatMoney(sale.total, sale.currency, locale)}</span>
                <Button variant="secondary" className="!h-10" onClick={() => onShow(sale)}><Printer aria-hidden className="size-4" />{t("Receipt")}</Button>
                {sale.status !== "voided" && can("sales.credit_note.create") ? <ButtonLink href={`/sales/credit-notes?invoice=${sale.invoice}`} className="!h-10"><Undo2 aria-hidden className="size-4" />{t("Return")}</ButtonLink> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

function TodayModal({ register, showProfit, onClose }: { register: Register; showProfit: boolean; onClose: () => void }) {
  const { company, locale, t } = useWorkspace();
  const today = useResource<{ sales_count: number; sales_total: string; profit: string }>(`/pos/registers/${register.id}/today`);
  return (
    <Modal open onClose={onClose} title={t("Today's sale")}>
      <ErrorBanner error={today.error} />
      {!today.data ? <Loading label={t("Loading…")} /> : (
        <dl className="divide-y divide-line">
          <div className="flex justify-between py-3"><dt className="text-ink-soft">{t("Sales count")}</dt><dd className="text-lg font-bold tabular-nums">{today.data.sales_count}</dd></div>
          <div className="flex justify-between py-3"><dt className="text-ink-soft">{t("Today's sale")}</dt><dd className="text-2xl font-bold tabular-nums">{formatMoney(today.data.sales_total, company.currency, locale)}</dd></div>
          {showProfit ? <div className="flex justify-between py-3"><dt className="text-ink-soft">{t("Today's profit")}</dt><dd className="text-lg font-bold tabular-nums">{formatMoney(today.data.profit, company.currency, locale)}</dd></div> : null}
        </dl>
      )}
    </Modal>
  );
}
