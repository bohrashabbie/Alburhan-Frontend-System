"use client";

import { X } from "lucide-react";
import useSWR from "swr";

import { api, withQuery } from "@/lib/api";
import { LINE_INPUT, qty, useWarehouses } from "@/lib/inventory";
import type { MoreStore } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

type StoreStock = { warehouse: number; name: string; name_ar: string; free: string; reserved: string | null };
type Available = { uom: string; free: string; stores: StoreStock[] };

// Every line of a form asks for its own product; what is asked in the same moment goes to the
// server as one request.
type Waiting = { id: number; resolve: (value: Available | null) => void; reject: (error: unknown) => void };
const waiting = new Map<number, Waiting[]>();

function ask(company: number, id: number) {
  return new Promise<Available | null>((resolve, reject) => {
    const queue = waiting.get(company);
    if (queue) {
      queue.push({ id, resolve, reject });
      return;
    }
    waiting.set(company, [{ id, resolve, reject }]);
    window.setTimeout(async () => {
      const batch = waiting.get(company) ?? [];
      waiting.delete(company);
      const ids = [...new Set(batch.map((item) => item.id))];
      for (let start = 0; start < ids.length; start += 100) {
        const part = ids.slice(start, start + 100);
        const mine = batch.filter((item) => part.includes(item.id));
        try {
          const found = await api.get<Record<string, Available>>(withQuery("/inventory/available", { company, products: part.join(",") }));
          mine.forEach((item) => item.resolve(found[item.id] ?? null));
        } catch (error) {
          mine.forEach((item) => item.reject(error));
        }
      }
    }, 20);
  });
}

/** What can be given of a product now: in all stores and store by store (on hand less reserved). */
export function useAvailable(product: number | null | undefined) {
  const { company } = useWorkspace();
  return useSWR(product ? ["available", company.id, product] : null, () => ask(company.id, product!), { dedupingInterval: 5_000 }).data;
}

const tone = (free: number) => (free > 0 ? "bg-success-soft text-success" : "bg-danger-soft text-danger");

/** The quantity at the front of a product in a list to choose from. */
export function StockBadge({ product, warehouse }: { product: number; warehouse?: number | string | null }) {
  const { t } = useWorkspace();
  const stock = useAvailable(product);
  if (stock === null) return null; // a service: nothing to count
  if (!stock) return <span className="inline-block min-w-14 shrink-0 rounded-md bg-surface-muted px-1.5 py-1 text-center text-xs text-ink-faint">…</span>;
  const here = warehouse ? (stock.stores.find((store) => String(store.warehouse) === String(warehouse))?.free ?? "0") : stock.free;
  return (
    <span className={`inline-block min-w-14 shrink-0 rounded-md px-1.5 py-1 text-center text-sm font-bold tabular-nums ${tone(Number(here))}`} title={t("Available")}>
      {qty(here)}
    </span>
  );
}

const sumOf = (more: MoreStore[]) => more.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0);
const rounded = (value: number) => String(Math.round(value * 10_000) / 10_000);

/** The other stores of a line as they can be saved: never as much as the whole line, which its
 * own store has a part of. Used when a quantity is made smaller afterwards. */
export function fitStores(quantity: string, more: MoreStore[] | undefined): MoreStore[] {
  let room = Number(quantity || "1");
  const fitted: MoreStore[] = [];
  for (const row of more ?? []) {
    const wanted = Number(row.quantity) || 0;
    if (wanted <= 0 || wanted >= room) continue;
    fitted.push(row);
    room -= wanted;
  }
  return fitted;
}

/** The stores one line's goods come from. First one store, each shown with what it has (the most
 * first); when it hasn't enough, the store for the rest, and so on until the quantity is met.
 * `own` is what this document already holds in each store, which it may use. Nothing for a
 * service, which no store holds. */
export function StoresPicker({ label, product, quantity, value, more, own = {}, onChange }: { label: string; product: number; quantity: string; value: number | null; more: MoreStore[]; own?: Record<number, number>; onChange: (patch: { warehouse: number | null; more_stores: MoreStore[] }) => void }) {
  const { name, t } = useWorkspace();
  const stock = useAvailable(product);
  const warehouses = useWarehouses({ countryWide: true });
  if (stock === null) return null;
  const free = (warehouse: number) => Number(stock?.stores.find((store) => store.warehouse === warehouse)?.free ?? 0) + (own[warehouse] ?? 0);
  const sorted = [...warehouses].sort((a, b) => free(b.id) - free(a.id));
  const taken = new Set([value, ...more.map((row) => row.warehouse)]);
  const wanted = Number(quantity) || 0;
  const first = wanted - sumOf(more);
  // Still without a store: what the first store and each other store hasn't of its part.
  const short = stock && value ? Math.max(first - Math.max(free(value), 0), 0) : 0;
  const options = (current: number | null) =>
    sorted
      .filter((item) => item.id === current || !taken.has(item.id))
      .map((item) => <option key={item.id} value={item.id}>{name(item)}{stock ? ` · ${qty(rounded(free(item.id)))} ${t("available")}` : ""}</option>);
  const changeMore = (index: number, patch: Partial<MoreStore>) => onChange({ warehouse: value, more_stores: more.map((row, i) => (i === index ? { ...row, ...patch } : row)) });
  const addRest = (store: number) => {
    const has = Math.max(free(store), 0);
    onChange({ warehouse: value, more_stores: [...more, { warehouse: store, quantity: rounded(has > 0 ? Math.min(has, short) : short) }] });
  };
  return (
    <div className="mt-1.5 flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        {more.length ? <span className="w-14 shrink-0 text-center text-sm font-bold tabular-nums" title={t("Quantity from this store")}>{qty(rounded(first))}</span> : null}
        <select aria-label={label} value={value ?? ""} onChange={(event) => onChange({ warehouse: event.target.value ? Number(event.target.value) : null, more_stores: [] })} className={`${LINE_INPUT} ${value ? "font-medium" : "text-ink-soft"}`}>
          <option value="">{t("From store: not chosen")}</option>
          {options(value)}
        </select>
      </div>
      {more.map((row, index) => (
        <div key={row.warehouse} className="flex items-center gap-1.5">
          <input aria-label={`${t("Quantity from this store")} ${index + 2}`} inputMode="decimal" value={row.quantity} onChange={(event) => changeMore(index, { quantity: event.target.value.replace(/[^\d.]/g, "") })} className={`${LINE_INPUT} !w-14 shrink-0 !px-1 text-center font-bold tabular-nums`} />
          <select aria-label={`${label} · ${index + 2}`} value={row.warehouse} onChange={(event) => changeMore(index, { warehouse: Number(event.target.value) })} className={`${LINE_INPUT} font-medium`}>{options(row.warehouse)}</select>
          <button type="button" aria-label={t("Remove this store")} onClick={() => onChange({ warehouse: value, more_stores: more.filter((_, i) => i !== index) })} className="shrink-0 rounded-md p-1 text-ink-soft hover:bg-surface-muted"><X aria-hidden className="size-4" /></button>
        </div>
      ))}
      {first <= 0 && more.length ? <p className="text-xs font-medium text-danger">{t("The other stores give more than the quantity of the line.")}</p> : null}
      {short > 0 && taken.size <= warehouses.length ? (
        <label className="flex flex-col gap-1 rounded-lg border border-warning/40 bg-warning-soft/50 px-2 py-1.5 text-xs">
          <span className="font-semibold text-warning">{qty(rounded(short))} {t("more needed. From which store?")}</span>
          <select value="" onChange={(event) => { if (event.target.value) addRest(Number(event.target.value)); }} className={LINE_INPUT}>
            <option value="">{t("Choose the store")}</option>
            {options(null)}
          </select>
        </label>
      ) : null}
    </div>
  );
}

/** Under a chosen product: how much there is to give, in the store it leaves from or, where no
 * store is chosen, in each store. Turns red when more is typed than there is. */
export function StockHint({ product, warehouse, wanted }: { product: number | null | undefined; warehouse?: number | string | null; wanted?: string }) {
  const { name, t } = useWorkspace();
  const stock = useAvailable(product);
  if (!product || !stock) return null;
  const here = warehouse ? stock.stores.find((store) => String(store.warehouse) === String(warehouse)) : undefined;
  const free = Number(warehouse ? (here?.free ?? 0) : stock.free);
  const over = Number(wanted) > free;
  const reserved = warehouse ? Number(here?.reserved ?? 0) : stock.stores.reduce((sum, store) => sum + Number(store.reserved ?? 0), 0);
  const others = stock.stores.filter((store) => Number(store.free) && String(store.warehouse) !== String(warehouse ?? ""));
  return (
    <span className="mt-1 block px-1 text-xs leading-5 text-ink-soft tabular-nums">
      <span className={`font-semibold ${over || free <= 0 ? "text-danger" : "text-success"}`}>
        {t("Available")}: {qty(String(free))} {stock.uom}
      </span>
      {reserved ? <span className="text-warning"> · {t("Reserved")}: {qty(String(reserved))}</span> : null}
      {others.length ? (
        <span className="block" title={others.map((store) => `${name(store)} ${qty(store.free)}`).join("\n")}>
          {warehouse ? `${t("Other stores")}: ` : ""}
          {others.slice(0, 4).map((store) => `${name(store)} ${qty(store.free)}`).join(" · ")}
          {others.length > 4 ? ` · +${others.length - 4}` : ""}
        </span>
      ) : null}
    </span>
  );
}
