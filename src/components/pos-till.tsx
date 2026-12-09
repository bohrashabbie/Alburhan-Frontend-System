"use client";

import { Banknote, CreditCard, Gift, Lightbulb, Minus, PauseCircle, Plus, Search, Store, Trash2, UserRound, X } from "lucide-react";
import { type KeyboardEvent, useDeferredValue, useRef, useState } from "react";

import { CustomerPicker } from "@/components/customer-picker";
import { Button, ButtonLink, EmptyState, ErrorBanner, IconButton, Loading, Modal, SelectField, TextField } from "@/components/ui";
import { api, withQuery } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { useAction, useResource } from "@/lib/hooks";
import { decimalsOf, fromMinor, toMinor } from "@/lib/money";
import { CloseShiftForm, formatTime, lineTotals, OpenShiftForm, POS_METHODS, PrintButton, ReceiptSlip, roundUpTo, trimQty, useRegisters } from "@/lib/pos";
import type { Customer, GiftCard, PosCatalog, PosMethod, PosProduct, PosSale, Register, Shift, StoreStock } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

/** Quantities taken from other stores for one line (only when the till's own store is short). */
type SourcePick = { warehouse: number; name: string; quantity: string };
/** `discount` is a percent, or money off the whole line when `discountMode` is "amount". */
type CartLine = { product: PosProduct; quantity: string; discount: string; discountMode?: "percent" | "amount"; sources?: SourcePick[] | null };
type Payment = { method: PosMethod; amount: string; reference: string };

const METHOD_ICONS: Record<PosMethod, typeof Banknote> = { cash: Banknote, knet: CreditCard, card: CreditCard, gift_card: Gift };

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
        <Till key={register.id} register={register} shiftId={open.id} onSold={() => live.mutate()} />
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
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border border-line bg-surface px-4 py-3">
      <div className="min-w-[14rem]">
        {registers.length > 1 ? (
          <SelectField label={t("Register")} value={String(register.id)} onChange={(e) => onPick(Number(e.target.value))}>
            {registers.map((item) => <option key={item.id} value={item.id}>{item.code} · {name(item)}</option>)}
          </SelectField>
        ) : (
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-medium">{t("Register")}</span>
            <span className="text-base font-bold tracking-tight">{register.code} · {name(register)}</span>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-0.5 text-sm">
        <span className="font-medium">{t("Shift")}</span>
        {shift ? (
          <span className="text-ink-soft">
            <span className="font-semibold text-ink">{shift.number}</span> · {t("Opened")} {formatTime(shift.opened_at, locale)} · {shift.opened_by_name}
          </span>
        ) : (
          <span className="text-ink-faint">{t("No shift open")}</span>
        )}
      </div>
      {shift ? (
        <dl className="flex gap-6 text-sm">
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

// --- The till: catalogue on the start side, cart on the end side -------------------------------

function Till({ register, shiftId, onSold }: { register: Register; shiftId: number; onSold: () => void }) {
  const { company, can, locale, name, t } = useWorkspace();
  const decimals = decimalsOf(company.currency);
  const [search, setSearch] = useState("");
  const deferred = useDeferredValue(search);
  const [category, setCategory] = useState<number | null>(null);
  const catalog = useResource<PosCatalog>(withQuery(`/pos/registers/${register.id}/catalog`, { search: deferred.trim(), category, limit: 120 }));
  const taxRate = catalog.data?.tax_rate ?? "0";
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [pickingCustomer, setPickingCustomer] = useState(false);
  const [paying, setPaying] = useState(false);
  const [done, setDone] = useState<PosSale | null>(null);
  // Read once when the till opens (it only ever renders in the browser, after the register loads).
  const [held, setHeld] = useState<HeldSale[]>(() => (typeof window === "undefined" ? [] : readHeld(register.id)));
  const [showHeld, setShowHeld] = useState(false);
  const [storesFor, setStoresFor] = useState<number | null>(null);
  const [sellingCard, setSellingCard] = useState(false);
  const saveHeld = (next: HeldSale[]) => {
    setHeld(next);
    try {
      window.localStorage.setItem(heldKey(register.id), JSON.stringify(next));
    } catch {
      // Private window: the list lives until the page closes.
    }
  };
  const hold = () => {
    saveHeld([{ at: new Date().toISOString(), cart, customer }, ...held]);
    setCart([]);
    setCustomer(null);
  };
  const resume = (index: number) => {
    const sale = held[index];
    if (cart.length) saveHeld([{ at: new Date().toISOString(), cart, customer }, ...held.filter((_, i) => i !== index)]);
    else saveHeld(held.filter((_, i) => i !== index));
    setCart(sale.cart);
    setCustomer(sale.customer);
    setShowHeld(false);
  };
  const searchBox = useRef<HTMLInputElement>(null);
  const money = (minor: bigint) => formatMoney(fromMinor(minor, decimals), company.currency, locale);

  const products = catalog.data?.products ?? [];
  const categories = catalog.data?.categories ?? [];
  const inCart = (product: PosProduct) => cart.find((line) => line.product.id === product.id);
  const soldOut = (product: PosProduct) => product.stock !== null && Number(product.stock) <= 0;
  /** More is wanted than this till's store has, and no other stores were chosen yet. */
  const short = (line: CartLine) => line.product.stock !== null && !line.sources?.length && Number(line.quantity || "0") > Number(line.product.stock);

  const add = (product: PosProduct) => {
    // Nothing here: the cashier picks the stores it comes from straight away.
    if (soldOut(product) && !inCart(product)) setStoresFor(product.id);
    setCart((lines) => {
      const existing = lines.find((line) => line.product.id === product.id);
      if (!existing) return [...lines, { product, quantity: "1", discount: "" }];
      return lines.map((line) => (line === existing ? { ...line, quantity: String(Number(line.quantity) + 1), sources: null } : line));
    });
  };
  const update = (product: PosProduct, patch: Partial<CartLine>) => setCart((lines) => lines.map((line) => (line.product.id === product.id ? { ...line, ...patch } : line)));
  const remove = (product: PosProduct) => setCart((lines) => lines.filter((line) => line.product.id !== product.id));
  const step = (line: CartLine, delta: number) => {
    const next = Number(line.quantity || "0") + delta;
    if (next <= 0) remove(line.product);
    else update(line.product, { quantity: String(next), sources: null });
  };
  const amounts = (line: CartLine) => lineTotals(line.product.price, line.quantity, line.discount, taxRate, decimals, line.discountMode === "amount");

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

  const totals = cart.reduce(
    (sum, line) => {
      const figures = amounts(line);
      return { net: sum.net + figures.net, tax: sum.tax + figures.tax, total: sum.total + figures.total };
    },
    { net: 0n, tax: 0n, total: 0n },
  );
  const itemCount = cart.reduce((sum, line) => sum + Number(line.quantity || "0"), 0);

  const finished = (sale: PosSale) => {
    setDone(sale);
    setCart([]);
    setCustomer(null);
    setPickingCustomer(false);
    setPaying(false);
    onSold();
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      {/* Catalogue */}
      <section className="flex min-w-0 flex-col gap-3">
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 start-3.5 size-5 -translate-y-1/2 text-ink-faint" />
          <input
            ref={searchBox}
            type="search"
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={onSearchKey}
            placeholder={t("Scan or search")}
            aria-label={t("Scan or search")}
            className="h-12 w-full rounded-xl border border-line-strong bg-surface ps-11 pe-4 text-base text-ink placeholder:text-ink-faint"
          />
        </div>
        {categories.length > 1 ? (
          <div className="flex gap-2 overflow-x-auto pb-1">
            <Chip active={category === null} onClick={() => setCategory(null)}>{t("All")}</Chip>
            {categories.map((item) => (
              <Chip key={item.id} active={category === item.id} onClick={() => setCategory(category === item.id ? null : item.id)}>
                {item.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- signed S3 link
                  <img src={item.image} alt="" className="size-6 rounded-full object-cover" />
                ) : null}
                {name(item)}
              </Chip>
            ))}
          </div>
        ) : null}
        <ErrorBanner error={catalog.error} />
        {!catalog.data ? (
          <Loading label={t("Loading…")} />
        ) : !catalog.data.price_list ? (
          <EmptyState title={t("No prices yet.")} description="This register has no valid price list. Set one on the register, or mark a price list as the company default." />
        ) : products.length === 0 ? (
          <EmptyState title={t("No products match.")} description={search ? "Try another word, the SKU or scan the barcode again." : "Add prices to the register's price list to sell products here."} />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {products.map((product) => {
              const line = inCart(product);
              const out = soldOut(product);
              const low = product.stock !== null && !out && Number(product.stock) <= 3;
              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => add(product)}
                  className={`pos-tile group relative flex flex-col overflow-hidden rounded-xl border bg-surface p-2 text-start hover:shadow-md ${out && !line ? "opacity-70" : ""} ${line ? "border-link ring-2 ring-link/20" : "border-line hover:border-line-strong"}`}
                >
                  {line ? <span className="absolute top-3 end-3 z-10 inline-flex min-w-7 items-center justify-center rounded-full bg-link px-2 py-0.5 text-xs font-bold text-white tabular-nums">{trimQty(line.quantity)}</span> : null}
                  {product.stock !== null ? (
                    <span className={`absolute top-3 start-3 z-10 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap tabular-nums shadow-sm ${out ? "bg-danger-soft text-danger" : low ? "bg-warning-soft text-warning" : "bg-surface/90 text-ink-soft"}`}>
                      {out ? t("Other stores") : `${product.stock} ${t("in stock")}`}
                    </span>
                  ) : null}
                  {product.image ? (
                    // eslint-disable-next-line @next/next/no-img-element -- signed S3 link
                    <img src={product.image} alt="" className="aspect-square w-full rounded-lg border border-line bg-surface object-cover" />
                  ) : (
                    <span aria-hidden className="flex aspect-square w-full items-center justify-center rounded-lg bg-surface-muted text-ink-faint">
                      <Lightbulb className="size-10" strokeWidth={1.25} />
                    </span>
                  )}
                  <span className="mt-2 line-clamp-2 min-h-10 text-sm leading-5 font-medium">{name(product)}</span>
                  <span className="font-mono text-[11px] text-ink-soft">{product.sku}</span>
                  <span className="mt-1.5 text-base font-bold tabular-nums">{formatMoney(product.price, company.currency, locale)}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Cart */}
      <aside className="flex flex-col rounded-xl border border-line bg-surface lg:sticky lg:top-20 lg:max-h-[calc(100dvh-11rem)]">
        <div className="border-b border-line px-4 py-3">
          {pickingCustomer ? (
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1"><CustomerPicker label={t("Customer")} value={customer} onChange={(picked) => { setCustomer(picked); if (picked) setPickingCustomer(false); }} /></div>
              <Button variant="secondary" onClick={() => setPickingCustomer(false)}>{t("Cancel")}</Button>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-ink-soft"><UserRound aria-hidden className="size-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{customer ? name(customer) : name({ name: register.walk_in_customer_name, name_ar: register.walk_in_customer_name_ar })}</span>
                {customer ? (
                  <span className="block text-xs text-ink-soft tabular-nums" dir="ltr">{customer.mobile || customer.phone || "—"}</span>
                ) : (
                  <span className="block text-xs text-ink-soft">{t("Default customer for this till")}</span>
                )}
              </span>
              {customer ? (
                <IconButton label={t("Clear")} onClick={() => setCustomer(null)}><X aria-hidden className="size-4" /></IconButton>
              ) : (
                <Button variant="ghost" onClick={() => setPickingCustomer(true)}>{t("Change customer")}</Button>
              )}
            </div>
          )}
        </div>

        <div className="min-h-[12rem] flex-1 overflow-y-auto">
          {cart.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-1 px-4 py-10 text-center">
              <span className="text-base font-bold">{t("Cart is empty")}</span>
              <span className="text-sm text-ink-soft">{t("Tap a product to add it.")}</span>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {cart.map((line) => {
                const figures = amounts(line);
                return (
                  <li key={line.product.id} className="flex flex-col gap-2 px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{name(line.product)}</span>
                        <span className="block text-xs text-ink-soft tabular-nums">{formatMoney(line.product.price, company.currency, locale)} / {line.product.uom}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        <span className="text-sm font-semibold tabular-nums">{money(figures.total)}</span>
                        <IconButton label={t("Remove")} className="-me-2 -mt-1.5" onClick={() => remove(line.product)}><Trash2 aria-hidden className="size-4" /></IconButton>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded-lg border border-line-strong">
                        <button type="button" aria-label={t("Less")} onClick={() => step(line, -1)} className="flex size-9 items-center justify-center rounded-s-lg hover:bg-surface-muted"><Minus aria-hidden className="size-4" /></button>
                        <input
                          aria-label={t("Quantity")}
                          inputMode={line.product.allow_decimal ? "decimal" : "numeric"}
                          value={line.quantity}
                          onChange={(e) => update(line.product, { quantity: e.target.value, sources: null })}
                          className="h-9 w-14 border-x border-line-strong bg-surface text-center text-sm tabular-nums"
                        />
                        <button type="button" aria-label={t("More")} onClick={() => step(line, 1)} className="flex size-9 items-center justify-center rounded-e-lg hover:bg-surface-muted"><Plus aria-hidden className="size-4" /></button>
                      </span>
                      {line.product.stock !== null ? (
                        <IconButton label={t("Take from other stores")} className={short(line) || line.sources?.length ? "text-link" : ""} onClick={() => setStoresFor(line.product.id)}><Store aria-hidden className="size-4" /></IconButton>
                      ) : null}
                      <input aria-label={t("Discount")} inputMode="decimal" value={line.discount} onChange={(e) => update(line.product, { discount: e.target.value })} placeholder={t("Disc.")} className="ms-auto h-9 w-16 rounded-lg border border-line-strong bg-surface px-2 text-end text-sm tabular-nums" />
                      <span className="inline-flex rounded-lg border border-line-strong p-0.5 text-xs" role="group" aria-label={t("Discount as")}>
                        {(["percent", "amount"] as const).map((mode) => (
                          <button key={mode} type="button" aria-pressed={(line.discountMode ?? "percent") === mode} onClick={() => update(line.product, { discountMode: mode, discount: "" })} className={`h-8 min-w-8 rounded-md px-1.5 font-medium ${(line.discountMode ?? "percent") === mode ? "bg-accent text-white" : "text-ink-soft hover:bg-surface-muted"}`}>
                            {mode === "percent" ? "%" : company.currency}
                          </button>
                        ))}
                      </span>
                    </div>
                    {short(line) ? (
                      <button type="button" onClick={() => setStoresFor(line.product.id)} className="self-start rounded-md bg-warning-soft px-2 py-1 text-xs font-medium text-warning">
                        {t("Only")} {trimQty(line.product.stock ?? "0")} {t("here")} · {t("Take the rest from other stores")}
                      </button>
                    ) : null}
                    {line.sources?.length ? (
                      <p className="text-xs text-ink-soft">
                        <Store aria-hidden className="me-1 inline size-3.5 align-[-2px]" />
                        {line.sources.map((source) => `${source.name} ${trimQty(source.quantity)}`).join(" · ")}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="border-t border-line px-4 py-3">
          <dl className="flex flex-col gap-1 text-sm tabular-nums">
            <div className="flex justify-between text-ink-soft"><dt>{t("Subtotal")} · {itemCount} {t("items")}</dt><dd>{money(totals.net)}</dd></div>
            {totals.tax > 0n ? <div className="flex justify-between text-ink-soft"><dt>{t("VAT")} {trimQty(taxRate)}%</dt><dd>{money(totals.tax)}</dd></div> : null}
            <div className="flex justify-between text-lg font-bold"><dt>{t("Total")}</dt><dd>{money(totals.total)}</dd></div>
          </dl>
          <div className="mt-3 flex gap-2">
            <Button variant="secondary" className="h-14 px-4" disabled={cart.length === 0} onClick={() => setCart([])} aria-label={t("Clear cart")}><Trash2 aria-hidden className="size-5" /></Button>
            <Button variant="secondary" className="relative h-14 px-4" disabled={cart.length === 0 && held.length === 0} onClick={() => (cart.length ? hold() : setShowHeld(true))} aria-label={cart.length ? t("Hold this sale") : t("Held sales")} title={cart.length ? t("Hold this sale") : t("Held sales")}>
              <PauseCircle aria-hidden className="size-5" />
              {held.length ? <span className="absolute -end-1 -top-1 flex size-5 items-center justify-center rounded-full bg-link text-[11px] font-semibold text-white">{held.length}</span> : null}
            </Button>
            {can("pos.gift_card.create") ? (
              <Button variant="secondary" className="h-14 px-4" onClick={() => setSellingCard(true)} aria-label={t("Sell a gift card")} title={t("Sell a gift card")}>
                <Gift aria-hidden className="size-5" />
              </Button>
            ) : null}
            <Button className="h-14 flex-1 text-base" disabled={cart.length === 0 || totals.total <= 0n} onClick={() => setPaying(true)}>
              {t("Charge")} {money(totals.total)}
            </Button>
          </div>
        </div>
      </aside>

      {paying ? (
        <PayModal
          total={totals.total}
          decimals={decimals}
          onCancel={() => setPaying(false)}
          onPay={async (payments) => {
            const sale = await api.post<PosSale>("/pos/sales/checkout", {
              shift: shiftId,
              customer: customer?.id ?? null,
              lines: cart.map((line) => ({
                product: line.product.id,
                quantity: line.quantity || "1",
                ...(line.discountMode === "amount" ? { discount_amount: line.discount || "0" } : { discount_percent: line.discount || "0" }),
                sources: (line.sources ?? []).map((source) => ({ warehouse: source.warehouse, quantity: source.quantity })),
              })),
              payments: payments.map((payment) => ({ method: payment.method, amount: payment.amount, reference: payment.reference })),
            });
            finished(sale);
          }}
        />
      ) : null}
      {storesFor !== null && cart.find((line) => line.product.id === storesFor) ? (
        <StoresModal
          register={register}
          line={cart.find((line) => line.product.id === storesFor)!}
          onClose={() => setStoresFor(null)}
          onApply={(quantity, sources) => {
            const line = cart.find((item) => item.product.id === storesFor)!;
            update(line.product, { quantity, sources });
            setStoresFor(null);
          }}
        />
      ) : null}
      {sellingCard ? <SellGiftCard register={register} customer={customer} onClose={() => setSellingCard(false)} /> : null}
      <Modal open={showHeld} onClose={() => setShowHeld(false)} title={t("Held sales")}>
        {held.length === 0 ? <p className="text-sm text-ink-soft">{t("No sales are on hold.")}</p> : (
          <ul className="divide-y divide-line">
            {held.map((sale, index) => (
              <li key={sale.at} className="flex items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{sale.customer?.name ?? t("Walk-in customer")} · {sale.cart.reduce((sum, line) => sum + Number(line.quantity || "0"), 0)} {t("items")}</span>
                  <span className="block truncate text-xs text-ink-soft">{formatTime(sale.at, locale)} · {sale.cart.map((line) => line.product.sku).slice(0, 4).join(", ")}</span>
                </span>
                <Button variant="secondary" className="!h-9" onClick={() => resume(index)}>{t("Resume")}</Button>
                <IconButton label={t("Remove")} onClick={() => saveHeld(held.filter((_, i) => i !== index))}><Trash2 aria-hidden className="size-4" /></IconButton>
              </li>
            ))}
          </ul>
        )}
      </Modal>
      {done ? (
        <Modal open onClose={() => setDone(null)} title={t("Sale complete")}>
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

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors ${active ? "border-accent bg-accent text-white" : "border-line-strong bg-surface text-ink hover:bg-surface-muted"}`}
    >
      {children}
    </button>
  );
}

// --- Payment -----------------------------------------------------------------------------------

function PayModal({ total, decimals, onCancel, onPay }: { total: bigint; decimals: number; onCancel: () => void; onPay: (payments: Payment[]) => Promise<void> }) {
  const { company, locale, t } = useWorkspace();
  const money = (minor: bigint) => formatMoney(fromMinor(minor, decimals), company.currency, locale);
  const [payments, setPayments] = useState<Payment[]>([{ method: "cash", amount: fromMinor(total, decimals), reference: "" }]);
  const action = useAction();

  const amountOf = (payment: Payment) => (payment.amount.trim() ? toMinor(payment.amount, decimals) : 0n);
  const paid = payments.reduce((sum, payment) => sum + amountOf(payment), 0n);
  const nonCash = payments.filter((payment) => payment.method !== "cash").reduce((sum, payment) => sum + amountOf(payment), 0n);
  const remaining = total - paid;
  const change = paid > total ? paid - total : 0n;
  const cardOver = nonCash > total;
  const ready = remaining <= 0n && !cardOver && payments.every((payment) => amountOf(payment) > 0n);

  const set = (index: number, patch: Partial<Payment>) => setPayments((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const addRow = () => setPayments((rows) => [...rows, { method: rows.some((row) => row.method === "knet") ? "cash" : "knet", amount: remaining > 0n ? fromMinor(remaining, decimals) : "", reference: "" }]);
  const quick = [1, 5, 10, 20].map((stepSize) => roundUpTo(total, stepSize, decimals)).filter((value, index, all) => all.indexOf(value) === index && value > total);

  return (
    <Modal open onClose={onCancel} title={t("Charge")}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          action.run(() => onPay(payments));
        }}
        className="flex flex-col gap-4"
      >
        <ErrorBanner error={action.error} />
        <div className="flex items-baseline justify-between rounded-xl bg-panel px-4 py-3 text-panel-ink">
          <span className="text-sm text-panel-ink-soft">{t("Total")}</span>
          <span className="text-3xl font-bold tracking-tight tabular-nums">{money(total)}</span>
        </div>
        <div className="flex flex-col gap-3">
          {payments.map((payment, index) => (
            <div key={index} className="flex flex-col gap-2 rounded-xl border border-line p-3">
              <div className="flex gap-2">
                <div className="inline-flex flex-1 rounded-lg border border-line-strong p-0.5">
                  {POS_METHODS.map(([method, label]) => {
                    const Icon = METHOD_ICONS[method];
                    return (
                      <button key={method} type="button" onClick={() => set(index, { method })} className={`flex h-10 flex-1 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors ${payment.method === method ? "bg-accent text-white" : "text-ink hover:bg-surface-muted"}`}>
                        <Icon aria-hidden className="size-4" />
                        {t(label)}
                      </button>
                    );
                  })}
                </div>
                {payments.length > 1 ? <IconButton label={t("Remove")} className="size-11" onClick={() => setPayments((rows) => rows.filter((_, i) => i !== index))}><X aria-hidden className="size-4" /></IconButton> : null}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <TextField label={payment.method === "cash" ? t("Amount tendered") : t("Amount")} inputMode="decimal" autoFocus={index === payments.length - 1} value={payment.amount} onChange={(e) => set(index, { amount: e.target.value })} onFocus={(e) => e.target.select()} />
                {payment.method !== "cash" ? <TextField label={payment.method === "gift_card" ? t("Gift card number") : t("Reference")} value={payment.reference} onChange={(e) => set(index, { reference: e.target.value })} placeholder={payment.method === "knet" ? "KNET ref." : payment.method === "gift_card" ? "" : "Auth. code"} /> : null}
              </div>
              {payment.method === "gift_card" ? <GiftCardBalance code={payment.reference} /> : null}
              {payment.method === "cash" ? (
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" className="h-9" onClick={() => set(index, { amount: fromMinor(total - (paid - amountOf(payment)) > 0n ? total - (paid - amountOf(payment)) : 0n, decimals) })}>{t("Exact")}</Button>
                  {quick.map((value) => (
                    <Button key={String(value)} variant="secondary" className="h-9 tabular-nums" onClick={() => set(index, { amount: fromMinor(value, decimals) })}>{money(value)}</Button>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
          {payments.length < 3 ? <Button variant="ghost" className="self-start" onClick={addRow}><Plus aria-hidden className="size-4" />{t("Add payment")}</Button> : null}
        </div>
        <dl className="flex flex-col gap-1 rounded-xl border border-line px-4 py-3 text-sm tabular-nums">
          <div className="flex justify-between"><dt className="text-ink-soft">{t("Paid")}</dt><dd className="font-medium">{money(paid)}</dd></div>
          {cardOver ? (
            <div className="flex justify-between text-danger"><dt>{t("KNET / card can't be more than the total.")}</dt><dd>{money(nonCash)}</dd></div>
          ) : remaining > 0n ? (
            <div className="flex justify-between text-danger"><dt>{t("Remaining")}</dt><dd className="font-semibold">{money(remaining)}</dd></div>
          ) : (
            <div className="flex justify-between text-lg font-bold"><dt>{t("Change")}</dt><dd>{money(change)}</dd></div>
          )}
        </dl>
        <div className="flex gap-2">
          <Button variant="secondary" className="h-12" onClick={onCancel}>{t("Cancel")}</Button>
          <Button type="submit" className="h-12 flex-1 text-base" pending={action.pending} disabled={!ready}>{t("Complete sale")}</Button>
        </div>
      </form>
    </Modal>
  );
}

// --- Taking a big order from several stores ------------------------------------------------------

/** Free stock of the line's product in every store of the company. The cashier says how many
 * come from each; the receipt doesn't show it, the back office does. */
function StoresModal({ register, line, onClose, onApply }: { register: Register; line: CartLine; onClose: () => void; onApply: (quantity: string, sources: SourcePick[] | null) => void }) {
  const { locale, name, t } = useWorkspace();
  const stores = useResource<StoreStock[]>(withQuery(`/pos/registers/${register.id}/stock`, { product: line.product.id }));
  const [picked, setPicked] = useState<Record<number, string> | null>(null);
  const rows = stores.data ?? [];
  // Start from what was chosen before, else fill the till's own store first, then the others.
  const initial = (): Record<number, string> => {
    if (line.sources?.length) return Object.fromEntries(line.sources.map((source) => [source.warehouse, source.quantity]));
    let left = Number(line.quantity || "0");
    const fill: Record<number, string> = {};
    for (const row of rows) {
      const take = Math.min(left, Number(row.free));
      if (take > 0) fill[row.warehouse] = String(take);
      left -= take;
    }
    return fill;
  };
  const values = picked ?? (stores.data ? initial() : {});
  const total = rows.reduce((sum, row) => sum + Number(values[row.warehouse] || "0"), 0);
  const over = rows.filter((row) => Number(values[row.warehouse] || "0") > Number(row.free));
  const apply = () => {
    const chosen = rows.filter((row) => Number(values[row.warehouse] || "0") > 0);
    const onlyHere = chosen.length === 1 && chosen[0].is_register_store;
    onApply(String(total), onlyHere ? null : chosen.map((row) => ({ warehouse: row.warehouse, name: name(row), quantity: values[row.warehouse] })));
  };
  return (
    <Modal open onClose={onClose} title={`${t("Take from other stores")} · ${line.product.sku}`}>
      <div className="flex flex-col gap-4">
        <ErrorBanner error={stores.error} />
        {!stores.data ? <Loading label={t("Loading…")} /> : (
          <table className="w-full text-sm">
            <thead className="border-b border-line text-xs tracking-wide text-ink-soft uppercase">
              <tr><th scope="col" className="py-2 text-start font-medium">{t("Store")}</th><th scope="col" className="py-2 text-end font-medium">{t("Free")}</th><th scope="col" className="py-2 text-end font-medium">{t("Take")}</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row) => (
                <tr key={row.warehouse}>
                  <td className="py-2">
                    <span className="block font-medium">{name(row)}{row.is_register_store ? <span className="ms-2 rounded-full bg-surface-muted px-2 py-0.5 text-[11px] text-ink-soft">{t("This till")}</span> : null}</span>
                    {row.branch_name ? <span className="block text-xs text-ink-soft">{row.branch_name}</span> : null}
                  </td>
                  <td className="py-2 text-end tabular-nums">{trimQty(row.free)}</td>
                  <td className="py-2 text-end">
                    <input
                      aria-label={`${t("Take")} ${name(row)}`}
                      inputMode={line.product.allow_decimal ? "decimal" : "numeric"}
                      value={values[row.warehouse] ?? ""}
                      disabled={Number(row.free) <= 0 && !values[row.warehouse]}
                      onChange={(e) => setPicked({ ...values, [row.warehouse]: e.target.value })}
                      placeholder="0"
                      className={`h-9 w-20 rounded-lg border bg-surface px-2 text-end tabular-nums disabled:bg-surface-muted ${Number(values[row.warehouse] || "0") > Number(row.free) ? "border-danger" : "border-line-strong"}`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="flex items-center justify-between rounded-xl bg-surface-muted/60 px-4 py-3 text-sm">
          <span className="text-ink-soft">{t("Quantity")}</span>
          <span className="text-lg font-bold tabular-nums">{new Intl.NumberFormat(locale === "ar" ? "ar-KW-u-nu-latn" : "en-GB").format(total)} {line.product.uom}</span>
        </div>
        {over.length ? <p className="text-sm text-danger">{t("More than the free stock in")} {over.map((row) => name(row)).join(", ")}.</p> : null}
        <p className="text-xs text-ink-soft">{t("Not printed on the receipt. The back office sees which store each item came from.")}</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
          <Button disabled={!stores.data || total <= 0 || over.length > 0} onClick={apply}>{t("Use these quantities")}</Button>
        </div>
      </div>
    </Modal>
  );
}

// --- Gift cards ---------------------------------------------------------------------------------

/** Sell a gift card over the counter: the money goes into this till's cash drawer. */
function SellGiftCard({ register, customer, onClose }: { register: Register; customer: Customer | null; onClose: () => void }) {
  const { company, locale, t } = useWorkspace();
  const [amount, setAmount] = useState("");
  const [code, setCode] = useState("");
  const [sold, setSold] = useState<GiftCard | null>(null);
  const action = useAction();
  const sell = () =>
    action.run(async () => {
      const card = await api.post<GiftCard>("/pos/gift-cards", { company: company.id, code: code.trim(), amount, paid_into: register.cash_journal, customer: customer?.id ?? null });
      setSold(card);
    });
  return (
    <Modal open onClose={onClose} title={t("Sell a gift card")}>
      {sold ? (
        <div className="flex flex-col gap-4">
          <div className="rounded-xl bg-panel px-4 py-5 text-center text-panel-ink">
            <p className="text-sm text-panel-ink-soft">{t("Card number")}</p>
            <p className="mt-1 font-mono text-3xl font-bold tracking-widest">{sold.code}</p>
            <p className="mt-2 text-lg font-semibold tabular-nums">{formatMoney(sold.balance, company.currency, locale)}</p>
          </div>
          <p className="text-sm text-ink-soft">{t("Take the money in cash. Write the number on the card; the customer pays with it by choosing Gift card at the till.")}</p>
          <Button onClick={onClose}>{t("Done")}</Button>
        </div>
      ) : (
        <form onSubmit={(event) => { event.preventDefault(); void sell(); }} className="flex flex-col gap-4">
          <ErrorBanner error={action.error} />
          <TextField label={`${t("Amount")} (${company.currency})`} inputMode="decimal" autoFocus required value={amount} onChange={(e) => setAmount(e.target.value)} error={action.field("amount")} />
          <TextField label={t("Card number")} value={code} onChange={(e) => setCode(e.target.value)} hint={t("Leave empty for a new 8-digit number.")} error={action.field("code")} />
          {customer ? <p className="text-sm text-ink-soft">{t("For")} <span className="font-medium text-ink">{customer.name}</span></p> : null}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
            <Button type="submit" pending={action.pending} disabled={!(Number(amount) > 0)}>{t("Sell card")}</Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

/** Shows what is left on a gift card as soon as its number is typed. */
function GiftCardBalance({ code }: { code: string }) {
  const { company, locale, t } = useWorkspace();
  const term = code.trim();
  const card = useResource<{ code: string; balance: string }>(term.length >= 4 ? withQuery("/pos/gift-cards/check", { company: company.id, code: term }) : null);
  if (term.length < 4) return null;
  if (card.error) return <p className="text-xs text-danger">{card.error.fields.payments ?? card.error.message}</p>;
  if (!card.data) return <p className="text-xs text-ink-soft">{t("Checking the card…")}</p>;
  return <p className="text-xs text-ink-soft">{t("Balance on the card")}: <span className="font-semibold text-ink tabular-nums">{formatMoney(card.data.balance, company.currency, locale)}</span></p>;
}
