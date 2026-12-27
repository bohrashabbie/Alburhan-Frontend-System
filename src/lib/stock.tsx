"use client";

import useSWR from "swr";

import { api, withQuery } from "@/lib/api";
import { LINE_INPUT, qty, useWarehouses } from "@/lib/inventory";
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

/** The store one line's goods come from, each store with what it has of the product (the most
 * first). Nothing for a service, which no store holds. */
export function StorePicker({ label, product, value, onChange }: { label: string; product: number; value: number | null; onChange: (warehouse: number | null) => void }) {
  const { name, t } = useWorkspace();
  const stock = useAvailable(product);
  const warehouses = useWarehouses({ countryWide: true });
  if (stock === null) return null;
  const free = (warehouse: number) => Number(stock?.stores.find((store) => store.warehouse === warehouse)?.free ?? 0);
  const sorted = [...warehouses].sort((a, b) => free(b.id) - free(a.id));
  return (
    <select aria-label={label} value={value ?? ""} onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)} className={`${LINE_INPUT} mt-1.5 ${value ? "font-medium" : "text-ink-soft"}`}>
      <option value="">{t("From store: not chosen")}</option>
      {sorted.map((item) => <option key={item.id} value={item.id}>{name(item)}{stock ? ` · ${qty(String(free(item.id)))} ${t("available")}` : ""}</option>)}
    </select>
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
