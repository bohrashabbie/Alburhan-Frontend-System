"use client";

import { Snowflake } from "lucide-react";
import { useState } from "react";

import { Button, ErrorBanner, SelectField } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import { useWarehouses } from "@/lib/inventory";
import type { Invoice } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

/**
 * The "Reserve stock" choice while an invoice or a quotation is made. `payload` goes with the
 * document: it is saved and its goods are held together, or neither (a store with too little free
 * says so and nothing is saved). Empty for someone whose role can't reserve.
 */
export function useReserve({ permission, held, suggested, show = true }: { permission: string; held?: number | null; suggested?: string; show?: boolean }) {
  const { can } = useWorkspace();
  const warehouses = useWarehouses({ countryWide: true });
  const [on, setOn] = useState(Boolean(held));
  const [picked, setPicked] = useState(held ? String(held) : "");
  const allowed = show && can(permission);
  const store = picked || suggested || (warehouses[0] ? String(warehouses[0].id) : "");
  return { allowed, on, setOn, store, setPicked, warehouses, payload: allowed ? { reserve_at: on && store ? Number(store) : null } : {} };
}

export function ReserveField({ reserve, error, lineStores = false }: { reserve: ReturnType<typeof useReserve>; error?: string; /** Some lines name their own store. */ lineStores?: boolean }) {
  const { name, t } = useWorkspace();
  if (!reserve.allowed) return null;
  return (
    <section className={`flex flex-col gap-3 rounded-xl border px-4 py-3 ${reserve.on ? "border-accent bg-accent-soft/50" : "border-line bg-surface-muted/40"}`}>
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" checked={reserve.on} onChange={(e) => reserve.setOn(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-accent" />
        <span>
          <span className="flex items-center gap-1.5 text-[15px] font-semibold"><Snowflake aria-hidden className="size-4 text-link" />{t("Reserve stock")}</span>
          <span className="block text-sm text-ink-soft">{t("Keeps these goods for this customer until they are delivered.")}{lineStores ? ` ${t("A line with its own store is reserved there.")}` : ""}</span>
        </span>
      </label>
      {reserve.on ? (
        <SelectField label={t("Reserve from")} value={reserve.store} onChange={(e) => reserve.setPicked(e.target.value)} error={error}>
          {reserve.warehouses.map((item) => <option key={item.id} value={item.id}>{name(item)}</option>)}
        </SelectField>
      ) : null}
    </section>
  );
}

/** On an open invoice: where its goods are held, with Release; or the choice to reserve them now. */
export function InvoiceReservation({ doc, onDone }: { doc: Invoice; onDone: () => void }) {
  const { can, name, t } = useWorkspace();
  const action = useAction();
  const warehouses = useWarehouses({ countryWide: true });
  const [store, setStore] = useState(doc.warehouse ? String(doc.warehouse) : "");
  const may = can("sales.invoice.freeze");
  const waiting = doc.delivery_status === "pending" || doc.delivery_status === "partial";
  if (!doc.frozen_warehouse && !(may && waiting && doc.status !== "cancelled")) return null;
  return (
    <section className="flex flex-col gap-2">
      {doc.frozen_warehouse ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-accent-soft px-4 py-3 text-sm">
          <span><Snowflake aria-hidden className="me-2 inline size-4 align-[-3px] text-link" />{t("Stock is reserved for this invoice at")} <span className="font-medium">{doc.frozen_warehouse_name}</span></span>
          {may ? <Button variant="secondary" className="h-9" pending={action.pending} onClick={() => action.run(async () => { await api.post(`/sales/invoices/${doc.id}/unfreeze`); onDone(); })}>{t("Release stock")}</Button> : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-surface-muted/40 px-4 py-3">
          <div className="min-w-[14rem] flex-1">
            <SelectField label={t("Reserve from")} value={store} onChange={(e) => setStore(e.target.value)}>
              <option value="">—</option>
              {warehouses.map((item) => <option key={item.id} value={item.id}>{name(item)}</option>)}
            </SelectField>
          </div>
          <Button variant="secondary" disabled={!store} pending={action.pending} onClick={() => action.run(async () => { await api.post(`/sales/invoices/${doc.id}/freeze`, { warehouse: Number(store) }); onDone(); })}><Snowflake aria-hidden className="size-4" />{t("Reserve stock")}</Button>
        </div>
      )}
      <ErrorBanner error={action.error} />
    </section>
  );
}
