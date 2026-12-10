"use client";

import { ArrowDownRight, ArrowUpRight, BellRing, Check, Flame, Minus, Snail } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Badge, Button, ErrorBanner, Modal, SelectField, TextAreaField, TextField } from "@/components/ui";
import { api, withQuery } from "@/lib/api";
import { useAction, useResource } from "@/lib/hooks";
import type { FastSeller, Page, ProductMovement, SlowSeller, Warehouse } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

/** The fast and slow sellers of the company (and branch) on screen, for the last `days` days. */
export function useProductMovement(days: number, limit: number, enabled = true) {
  const { company, branch } = useWorkspace();
  return useResource<ProductMovement>(enabled ? withQuery("/reports/product-movement", { company: company.id, branch: branch?.id, days, limit }) : null);
}

export function StockNeed({ row }: { row: FastSeller }) {
  const { t } = useWorkspace();
  if (row.status === "out") return <Badge tone="danger">{t("Out of stock")}</Badge>;
  if (row.status === "low") return <Badge tone="warning">{row.days_left} {t("days of stock left")}</Badge>;
  return <Badge tone="success">{t("Enough stock")}</Badge>;
}

export function Trend({ row }: { row: FastSeller }) {
  const Icon = row.trend === "up" ? ArrowUpRight : row.trend === "down" ? ArrowDownRight : Minus;
  const tone = row.trend === "up" ? "text-success" : row.trend === "down" ? "text-danger" : "text-ink-faint";
  return <Icon aria-hidden className={`inline size-4 ${tone}`} />;
}

type Target = { kind: "reorder"; row: FastSeller } | { kind: "clearance"; row: SlowSeller };

/** Pick the showroom or store, and its staff get a note under their bell. */
export function AskShowroom({ target, onClose, onSent }: { target: Target | null; onClose: () => void; onSent: () => void }) {
  const { company, t } = useWorkspace();
  const warehouses = useResource<Page<Warehouse>>(target ? withQuery("/organization/warehouses", { company: company.id, is_active: "true", page_size: 100 }) : null);
  const [place, setPlace] = useState("");
  const [quantity, setQuantity] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const action = useAction();
  const [told, setTold] = useState<number | null>(null);
  const close = () => { setPlace(""); setQuantity(null); setNote(""); setTold(null); action.clear(); onClose(); };
  if (!target) return null;
  const reorder = target.kind === "reorder";
  const amount = quantity ?? (reorder ? target.row.suggested : "");
  const send = () =>
    action.run(async () => {
      const result = await api.post<{ told: number }>(withQuery("/reports/product-movement/", { company: company.id }), {
        product: target.row.product, warehouse: Number(place), kind: target.kind, quantity: reorder ? amount : null, note,
      });
      setTold(result.told);
      onSent();
    });
  return (
    <Modal open onClose={close} title={t(reorder ? "Ask a showroom to reorder" : "Ask a showroom to push this product")}>
      <ErrorBanner error={action.error} />
      {told !== null ? (
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-success-soft text-success"><Check aria-hidden className="size-7" /></span>
          <p className="text-lg font-semibold">{t("Sent")}</p>
          <p className="text-sm text-ink-soft">{told} {t(told === 1 ? "person will see it under the bell." : "people will see it under the bell.")}</p>
          <Button onClick={close}>{t("Done")}</Button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="rounded-xl bg-surface-muted p-3">
            <p className="font-semibold">{target.row.name}</p>
            <p className="font-mono text-xs text-ink-soft">{target.row.sku}</p>
            <p className="mt-1 text-sm text-ink-soft">
              {t("In stock")}: <b className="text-ink">{target.row.stock}</b>
              {reorder ? <> · {t("Sold")}: <b className="text-ink">{target.row.sold}</b></> : null}
            </p>
          </div>
          <SelectField label={t("Showroom or store")} value={place} onChange={(e) => setPlace(e.target.value)} error={action.field("warehouse")}>
            <option value="">—</option>
            {(warehouses.data?.results ?? []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </SelectField>
          {reorder ? <TextField label={t("Quantity to order")} type="number" min={0} value={amount} onChange={(e) => setQuantity(e.target.value)} error={action.field("quantity")} /> : null}
          <TextAreaField label={t("Note (optional)")} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close}>{t("Cancel")}</Button>
            <Button disabled={!place} pending={action.pending} onClick={send}><BellRing aria-hidden className="size-4" />{t("Send")}</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Two cards on the dashboard: what to reorder now, and what is not selling. */
export function MovementCards() {
  const { company, locale, t } = useWorkspace();
  const movement = useProductMovement(30, 5);
  const [target, setTarget] = useState<Target | null>(null);
  const data = movement.data;
  if (!data) return null;
  const money = new Intl.NumberFormat(locale === "ar" ? "ar-KW-u-nu-latn" : "en-GB", { style: "currency", currency: company.currency });
  const hot = data.alerts.length ? data.alerts : data.fast;
  return (
    <div className="mt-4 grid gap-4 xl:grid-cols-2">
      <section className="rounded-2xl border border-line bg-surface p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-bold"><span className="flex size-8 items-center justify-center rounded-lg bg-accent-soft text-accent"><Flame aria-hidden className="size-[18px]" /></span>{t("Selling fast")}</h2>
          <Link href="/reports/product-movement" className="text-sm font-semibold text-link hover:underline">{t("See all")}</Link>
        </div>
        {data.summary.to_reorder ? <p className="mb-2 rounded-lg bg-warning-soft px-3 py-2 text-sm font-medium text-warning">{data.summary.to_reorder} {t("fast-selling products are running out. Reorder them.")}</p> : null}
        {hot.length === 0 ? <p className="text-sm text-ink-soft">{t("No sales in the last 30 days.")}</p> : (
          <ul className="divide-y divide-line text-sm">
            {hot.map((row) => (
              <li key={row.product} className="flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <Link href={`/inventory/items/${row.product}`} className="block truncate font-medium hover:underline">{row.name}</Link>
                  <span className="text-xs text-ink-soft">{t("Sold")} {row.sold} <Trend row={row} /> · {t("In stock")} {row.stock}</span>
                </span>
                <StockNeed row={row} />
                {row.status !== "ok" ? (row.asked ? <Badge tone="neutral">{t("Asked")}</Badge> : <Button className="!h-9 !px-3 !text-sm" onClick={() => setTarget({ kind: "reorder", row })}>{t("Reorder")}</Button>) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="rounded-2xl border border-line bg-surface p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-bold"><span className="flex size-8 items-center justify-center rounded-lg bg-surface-muted text-panel"><Snail aria-hidden className="size-[18px]" /></span>{t("Not selling")}</h2>
          <Link href="/reports/product-movement?tab=slow" className="text-sm font-semibold text-link hover:underline">{t("See all")}</Link>
        </div>
        {data.summary.not_selling ? <p className="mb-2 rounded-lg bg-surface-muted px-3 py-2 text-sm font-medium text-ink-soft">{data.summary.not_selling} {t("products in stock had no sale in 30 days")} · {money.format(Number(data.summary.not_selling_value))}</p> : null}
        {data.slow.length === 0 ? <p className="text-sm text-ink-soft">{t("Everything in stock is selling.")}</p> : (
          <ul className="divide-y divide-line text-sm">
            {data.slow.map((row) => (
              <li key={row.product} className="flex items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  <Link href={`/inventory/items/${row.product}`} className="block truncate font-medium hover:underline">{row.name}</Link>
                  <span className="text-xs text-ink-soft">{t("In stock")} {row.stock} · {row.days_idle === null ? t("never sold here") : `${row.days_idle} ${t("days since last sale")}`}</span>
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{money.format(Number(row.value))}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <AskShowroom target={target} onClose={() => setTarget(null)} onSent={() => movement.mutate()} />
    </div>
  );
}
