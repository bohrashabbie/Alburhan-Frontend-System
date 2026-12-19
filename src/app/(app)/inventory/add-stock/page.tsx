"use client";

import { CheckCheck, Layers, PackagePlus, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";

import { ProductPicker } from "@/components/product-picker";
import { RemountOnQuery } from "@/components/remount-on-query";
import { Button, EmptyState, ErrorBanner, Loading, PageHeader, SelectField, TextField } from "@/components/ui";
import { api, withQuery } from "@/lib/api";
import { useAction, useResource } from "@/lib/hooks";
import { decimalsOf, formatAmount } from "@/lib/money";
import { today } from "@/lib/sales";
import type { Page, Product } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

type GridProduct = { id: number; sku: string; name: string; uom: string; model_code: string };
type Country = { id: number; code: string; name: string; currency: string; costs: Record<string, string>; stores: { id: number; name: string; branch_name: string | null; on_hand: Record<string, string> }[] };
type Grid = { products: GridProduct[]; countries: Country[] };
type Picked = { id: number; sku: string; name: string; model_code: string; standard_cost?: string };

const cell = (store: number, product: number) => `${store}:${product}`;
const trim = (value: string) => String(Number(value));

/** The grid of every country and store for the chosen products. Keyed by the product set, so it
 * starts empty for each new choice. */
function StockGrid({ grid, picked, onSaved }: { grid: Grid; picked: Picked[]; onSaved: (message: string) => void }) {
  const { t } = useWorkspace();
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  // Cost per country and product: the average cost there, or (Kuwait, nothing in stock yet) the
  // standard cost from the product list.
  const [costs, setCosts] = useState<Record<string, string>>(() => {
    const start: Record<string, string> = {};
    for (const country of grid.countries) {
      for (const product of grid.products) {
        const average = Number(country.costs[product.id]);
        const standard = Number(picked.find((item) => item.id === product.id)?.standard_cost ?? 0);
        start[`${country.id}:${product.id}`] = average ? trim(String(average)) : country.code === "KW" && standard ? trim(String(standard)) : "";
      }
    }
    return start;
  });
  const [fill, setFill] = useState("");
  const [date, setDate] = useState(today());
  const [reason, setReason] = useState<"opening" | "correction">("opening");
  const [note, setNote] = useState("");
  const [ignoreMinus, setIgnoreMinus] = useState(false);
  const save = useAction();
  const allStores = grid.countries.flatMap((country) => country.stores.map((store) => store.id));
  const toggle = (ids: number[], on: boolean) => setChosen((now) => { const next = new Set(now); ids.forEach((id) => (on ? next.add(id) : next.delete(id))); return next; });
  const setQty = (store: number, product: number, value: string) => {
    setQuantities((now) => ({ ...now, [cell(store, product)]: value }));
    if (Number(value) > 0) toggle([store], true);
  };
  const applyFill = () => {
    if (!fill) return;
    setQuantities((now) => { const next = { ...now }; chosen.forEach((store) => grid.products.forEach((product) => { next[cell(store, product.id)] = fill; })); return next; });
  };
  const entries = grid.countries.flatMap((country) =>
    country.stores.filter((store) => chosen.has(store.id)).flatMap((store) =>
      grid.products
        .map((product) => ({ country, store, product, quantity: Number(quantities[cell(store.id, product.id)] || 0) }))
        .filter((entry) => entry.quantity > 0),
    ),
  );
  const units = entries.reduce((sum, entry) => sum + entry.quantity, 0);
  const storeCount = new Set(entries.map((entry) => entry.store.id)).size;
  const submit = () => save.run(async () => {
    const done = await api.post<{ adjustments: { number: string; warehouse: string }[] }>("/inventory/stock-entry", {
      date, reason, note, ignore_minus: ignoreMinus,
      entries: entries.map((entry) => ({ warehouse: entry.store.id, product: entry.product.id, quantity: String(entry.quantity), unit_cost: costs[`${entry.country.id}:${entry.product.id}`] || null })),
    });
    onSaved(`${t("Stock added")}: ${done.adjustments.map((row) => `${row.warehouse} (${row.number})`).join(", ")}`);
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-[10rem_12rem_1fr]">
        <TextField label={t("Date")} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <SelectField label={t("Reason")} value={reason} onChange={(e) => setReason(e.target.value as "opening" | "correction")}>
          <option value="opening">{t("Opening stock")}</option>
          <option value="correction">{t("Stock received")}</option>
        </SelectField>
        <TextField label={`${t("Note")} (${t("optional")})`} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line-strong bg-surface-muted/40 px-3 py-2.5 text-sm">
            <input type="checkbox" checked={ignoreMinus} onChange={(e) => setIgnoreMinus(e.target.checked)} className="mt-0.5 size-4 shrink-0" />
            <span><span className="font-semibold">{t("Don't take off the minus quantity")}</span><span className="block text-xs text-ink-soft">{t("A product that shows minus in the store starts from zero: minus 2, add 10, shows 10 (not 8).")}</span></span>
          </label>

      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-line bg-surface-muted/40 p-3">
        <Button variant="secondary" onClick={() => toggle(allStores, chosen.size !== allStores.length)}><CheckCheck aria-hidden className="size-4" />{chosen.size === allStores.length ? t("Clear all stores") : t("All stores, every country")}</Button>
        <span className="flex-1" />
        <div className="w-36"><TextField label={t("Quantity")} inputMode="decimal" value={fill} onChange={(e) => setFill(e.target.value)} placeholder="0" /></div>
        <Button disabled={!fill || chosen.size === 0} onClick={applyFill}>{t("Put in every chosen store")}</Button>
      </div>

      <ErrorBanner error={save.error} />
      {grid.countries.map((country) => {
        const ids = country.stores.map((store) => store.id);
        const all = ids.every((id) => chosen.has(id));
        const decimals = decimalsOf(country.currency);
        return (
          <section key={country.id} className="overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-muted/60">
                  <th className="px-3 py-2.5 text-start" colSpan={1}>
                    <label className="flex cursor-pointer items-center gap-2 font-semibold">
                      <input type="checkbox" checked={all} onChange={() => toggle(ids, !all)} className="size-4 accent-accent" aria-label={`${t("All")} ${country.name}`} />
                      {country.name} <span className="font-normal text-ink-soft">· {country.currency}</span>
                    </label>
                  </th>
                  {grid.products.map((product) => (
                    <th key={product.id} className="min-w-32 px-2 py-2.5 text-start font-medium">
                      <span className="block font-mono text-xs">{product.sku}</span>
                    </th>
                  ))}
                </tr>
                <tr className="border-b border-line text-xs text-ink-soft">
                  <td className="px-3 py-2">{t("Unit cost")} ({country.currency})</td>
                  {grid.products.map((product) => (
                    <td key={product.id} className="px-2 py-1.5">
                      <input inputMode="decimal" aria-label={`${t("Unit cost")} ${product.sku} ${country.name}`} value={costs[`${country.id}:${product.id}`] ?? ""} onChange={(e) => setCosts((now) => ({ ...now, [`${country.id}:${product.id}`]: e.target.value }))} placeholder={formatAmount("0", decimals)} className="h-9 w-full rounded-lg border border-line-strong bg-surface px-2 tabular-nums" />
                    </td>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {country.stores.map((store) => (
                  <tr key={store.id} className={chosen.has(store.id) ? "bg-accent/5" : ""}>
                    <td className="px-3 py-2">
                      <label className="flex cursor-pointer items-center gap-2">
                        <input type="checkbox" checked={chosen.has(store.id)} onChange={() => toggle([store.id], !chosen.has(store.id))} className="size-4 accent-accent" />
                        <span><span className="block font-medium">{store.name}</span>{store.branch_name && store.branch_name !== store.name ? <span className="block text-xs text-ink-soft">{store.branch_name}</span> : null}</span>
                      </label>
                    </td>
                    {grid.products.map((product) => (
                      <td key={product.id} className="px-2 py-1.5">
                        <input inputMode="decimal" aria-label={`${product.sku} ${store.name}`} value={quantities[cell(store.id, product.id)] ?? ""} onChange={(e) => setQty(store.id, product.id, e.target.value)} placeholder="0" className="h-9 w-full rounded-lg border border-line-strong bg-surface px-2 tabular-nums" />
                        <span className="mt-0.5 block text-[11px] text-ink-faint tabular-nums">{t("Now")} {trim(store.on_hand[product.id] ?? "0")} {product.uom}</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}

      <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-3 border-t border-line bg-surface/95 py-3 backdrop-blur">
        <span className="text-sm text-ink-soft">{entries.length ? `${trim(String(units))} ${t("units")} · ${storeCount} ${t("stores")}` : t("Choose stores and enter quantities.")}</span>
        <Button disabled={!entries.length} pending={save.pending} onClick={submit}><PackagePlus aria-hidden className="size-4" />{t("Add stock")}</Button>
      </div>
    </div>
  );
}

function AddStock() {
  const { company, t } = useWorkspace();
  const params = useSearchParams();
  const preset = useResource<Product>(params.get("product") ? `/catalog/products/${params.get("product")}` : null);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [dismissed, setDismissed] = useState(false);
  const [done, setDone] = useState("");
  const [round, setRound] = useState(0);
  const list = picked.length || dismissed || !preset.data ? picked : [{ id: preset.data.id, sku: preset.data.sku, name: preset.data.name, model_code: preset.data.model_code, standard_cost: preset.data.standard_cost }];
  const ids = list.map((item) => item.id);
  const grid = useResource<Grid>(ids.length ? withQuery("/inventory/stock-entry", { products: ids.join(","), company: company.id }) : null);
  const model = list.find((item) => item.model_code)?.model_code ?? "";
  const family = useResource<Page<Product>>(model ? withQuery("/catalog/products", { model_code: model, is_active: "true", page_size: 30 }) : null);
  const missing = (family.data?.results ?? []).filter((item) => !ids.includes(item.id));
  const asPicked = (item: Product): Picked => ({ id: item.id, sku: item.sku, name: item.name, model_code: item.model_code, standard_cost: item.standard_cost });
  const add = (item: Product | null) => { if (item && !ids.includes(item.id)) { setPicked([...list, asPicked(item)]); setDone(""); } };
  const remove = (id: number) => { setPicked(list.filter((item) => item.id !== id)); setDismissed(true); };

  return (
    <>
      <PageHeader title={t("Add stock")} description="Choose a product (and its other colours), then enter how many go to each store, in every country, in one go. Each store gets its own posted stock adjustment." />
      <div className="mb-4 flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
        <div className="max-w-xl"><ProductPicker label={t("Product")} value={null} onChange={add} /></div>
        {list.length ? (
          <div className="flex flex-wrap items-center gap-2">
            {list.map((item) => (
              <span key={item.id} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line-strong bg-surface-muted/60 ps-3 pe-1 text-sm">
                <span className="font-mono text-xs">{item.sku}</span>
                <button type="button" aria-label={`${t("Remove")} ${item.sku}`} onClick={() => remove(item.id)} className="grid size-7 place-items-center rounded-full hover:bg-surface"><X aria-hidden className="size-3.5" /></button>
              </span>
            ))}
            {missing.length ? (
              <Button variant="secondary" className="h-9" onClick={() => { setPicked([...list, ...missing.map(asPicked)]); setDone(""); }}>
                <Layers aria-hidden className="size-4" />{t("Add the other colours")} ({missing.length})
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {done ? <p role="status" className="mb-4 rounded-xl border border-accent/40 bg-accent/5 px-4 py-3 text-sm">{done}</p> : null}
      <ErrorBanner error={grid.error} />
      {!list.length ? (
        <EmptyState title={t("Choose a product")} description={t("Then every country and store you can stock appears, ready for quantities.")} />
      ) : !grid.data ? <Loading label={t("Loading…")} /> : grid.data.countries.length === 0 ? (
        <EmptyState title={t("No stores")} description={t("You can't add stock to any store.")} />
      ) : (
        <StockGrid key={`${ids.join(",")}-${round}`} grid={grid.data} picked={list} onSaved={async (message) => { setDone(message); await grid.mutate(); setRound((value) => value + 1); }} />
      )}
    </>
  );
}

export default function AddStockPage() {
  return (
    <Suspense fallback={<Loading />}>
      <RemountOnQuery keys={["product"]}>
        <AddStock />
      </RemountOnQuery>
    </Suspense>
  );
}
