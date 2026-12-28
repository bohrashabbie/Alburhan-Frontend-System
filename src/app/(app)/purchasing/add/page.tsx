"use client";

import { CheckCircle2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { AttachmentsField, useAttachments } from "@/components/attachments";
import { ProductPicker } from "@/components/product-picker";
import { SupplierPicker } from "@/components/supplier-picker";
import { Button, ButtonLink, Card, EmptyState, ErrorBanner, PageHeader, SelectField, TextAreaField, TextField } from "@/components/ui";
import { api, idOrNull } from "@/lib/api";
import { onSubmit, useAction } from "@/lib/hooks";
import { useWarehouses, newestFirst } from "@/lib/inventory";
import { decimalsOf, formatAmount, fromMinor, toMinor } from "@/lib/money";
import { today, useMoneyJournals } from "@/lib/sales";
import { StockHint } from "@/lib/stock";
import type { Product, PurchaseOrder, Supplier } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

type Row = { key: number; product: Product; quantity: string; cost: string; discount: string };
type Done = PurchaseOrder & { receipt_number: string | null; bill_number: string | null; payment_number: string | null; bill_due: string | null };

const CELL = "h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-end text-base tabular-nums text-ink";
let nextKey = 1;

/** One screen to buy stock: choose the supplier and warehouse, add the products, press Submit.
 * The purchase order, the goods receipt and the supplier's bill are made behind it. */
export default function AddPurchasePage() {
  const { company, can, name, t } = useWorkspace();
  const warehouses = useWarehouses();
  const journals = useMoneyJournals();
  const mayPay = can("purchasing.payment.create");
  const save = useAction();

  const [date, setDate] = useState(today());
  const [warehouse, setWarehouse] = useState("");
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [status, setStatus] = useState<"received" | "ordered">("received");
  const [rows, setRows] = useState<Row[]>([]);
  const [discount, setDiscount] = useState("");
  const [shipping, setShipping] = useState("");
  const [notes, setNotes] = useState("");
  const [paid, setPaid] = useState("");
  const [journal, setJournal] = useState("");
  const [done, setDone] = useState<Done | null>(null);

  const warehouseValue = warehouse || (warehouses[0] ? String(warehouses[0].id) : "");
  const journalValue = journal || (journals.find((item) => item.journal_type === "cash") ?? journals[0])?.id.toString() || "";
  const currency = supplier?.currency ?? company.currency;
  const decimals = decimalsOf(currency);
  const money = (minor: bigint) => `${formatAmount(minor, decimals)} ${currency}`;

  const gross = (row: Row) => BigInt(Math.round(Number(row.quantity || 0) * Number(row.cost || 0) * 10 ** decimals) || 0);
  const subtotal = (row: Row) => gross(row) - toMinor(row.discount, decimals);
  const goods = rows.reduce((sum, row) => sum + subtotal(row), 0n);
  const total = goods - toMinor(discount, decimals);
  const paidNow = status === "received" && mayPay ? toMinor(paid, decimals) : 0n;

  const addProduct = (product: Product | null) => {
    if (!product) return;
    setDone(null);
    setRows((current) =>
      current.some((row) => row.product.id === product.id)
        ? current.map((row) => (row.product.id === product.id ? { ...row, quantity: String(Number(row.quantity || 0) + 1) } : row))
        : [...current, { key: nextKey++, product, quantity: "1", cost: Number(product.standard_cost) ? product.standard_cost : "", discount: "" }],
    );
  };
  const change = (key: number, patch: Partial<Row>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const [ignoreMinus, setIgnoreMinus] = useState(false);
  const files = useAttachments("/purchasing/orders");
  const submit = () =>
    save.run(async () => {
      const saved = await files.keep(api.post<Done>("/purchasing/orders/quick", {
        date,
        warehouse: idOrNull(warehouseValue),
        supplier: supplier?.id ?? null,
        status,
        notes,
        ignore_minus: ignoreMinus,
        discount: discount || "0",
        shipping: shipping || "0",
        paid_amount: paidNow > 0n ? fromMinor(paidNow, decimals) : "0",
        paid_from: paidNow > 0n ? idOrNull(journalValue) : null,
        lines: rows.map((row) => ({ product: row.product.id, quantity: row.quantity || "0", unit_cost: row.cost || "0", discount: row.discount || "0" })),
      }));
      files.clear();
      setDone(saved);
      setRows([]);
      setSupplier(null);
      setDiscount("");
      setShipping("");
      setNotes("");
      setPaid("");
      setDate(today());
      setStatus("received");
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

  const ready = Boolean(supplier && warehouseValue && rows.length > 0 && total >= 0n);

  return (
    <>
      <PageHeader
        title={t("Add purchase")}
        description={t("Choose the supplier, add the products you bought and press Submit. Stock and what you owe the supplier are updated for you.")}
        actions={<ButtonLink variant="secondary" href="/purchasing/orders">{t("Purchase list")}</ButtonLink>}
      />

      {done ? (
        <div role="status" className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface-muted/50 p-4">
          <CheckCircle2 aria-hidden className="size-7 shrink-0 text-link" />
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold text-ink">
              {t("Purchase saved")}: <span className="font-mono">{done.number}</span>
            </p>
            <p className="text-sm text-ink-soft">
              {done.receipt_number ? t("The goods are in stock.") : t("Ordered. Receive the goods when they arrive.")}
              {done.bill_due !== null ? ` ${t("Still to pay")}: ${formatAmount(done.bill_due, decimalsOf(done.currency))} ${done.currency}` : ""}
            </p>
          </div>
          <Link href={`/purchasing/orders?open=${done.id}`} className="text-sm font-medium text-link underline">{t("Open this purchase")}</Link>
          <ButtonLink variant="secondary" href="/purchasing/orders">{t("Purchase list")}</ButtonLink>
        </div>
      ) : null}

      <form onSubmit={onSubmit(submit)} className="flex flex-col gap-6 pb-10">
        <Card>
          <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
            <TextField label={t("Date")} type="date" required value={date} onChange={(e) => setDate(e.target.value)} error={save.field("date")} />
            <SelectField label={`${t("Warehouse")} *`} required value={warehouseValue} onChange={(e) => setWarehouse(e.target.value)} error={save.field("warehouse")}>
              {warehouses.map((item) => <option key={item.id} value={item.id}>{name(item)}</option>)}
            </SelectField>
            <div className="sm:col-span-2">
              <SupplierPicker label={`${t("Supplier")} *`} value={supplier} error={save.field("supplier")} onChange={setSupplier} />
            </div>
          </div>
          <fieldset className="mt-5">
            <legend className="mb-1.5 text-sm font-medium text-ink">{t("Purchase status")}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {([["received", "Received", "The goods are here. Add them to stock now."], ["ordered", "Ordered", "The goods come later. Stock does not change yet."]] as const).map(([value, label, hint]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={status === value}
                  onClick={() => setStatus(value)}
                  className={`rounded-xl border-2 px-4 py-3 text-start transition-colors ${status === value ? "border-accent bg-accent/10" : "border-line-strong bg-surface hover:bg-surface-muted"}`}
                >
                  <span className="block text-base font-bold text-ink">{t(label)}</span>
                  <span className="block text-sm text-ink-soft">{t(hint)}</span>
                </button>
              ))}
            </div>
          </fieldset>
        </Card>

        <Card title={t("Products")}>
          <ProductPicker label={t("Add a product")} value={null} onChange={addProduct} error={save.field("lines")} />
          {rows.length === 0 ? (
            <div className="mt-4">
              <EmptyState title={t("No products yet")} description={t("Search above and pick each product you bought.")} />
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[46rem] text-sm">
                <thead>
                  <tr className="border-b border-line text-ink-soft">
                    <th className="py-2 pe-3 text-start font-medium">{t("Product")}</th>
                    <th className="w-28 px-1.5 py-2 text-end font-medium">{t("Quantity")}</th>
                    <th className="w-32 px-1.5 py-2 text-end font-medium">{t("Cost each")}</th>
                    <th className="w-28 px-1.5 py-2 text-end font-medium">{t("Discount")}</th>
                    <th className="w-36 px-1.5 py-2 text-end font-medium">{t("Subtotal")}</th>
                    <th className="w-12" />
                  </tr>
                </thead>
                <tbody>
                  {newestFirst(rows).map(({ line: row }) => (
                    <tr key={row.key} className="border-b border-line">
                      <td className="py-2.5 pe-3">
                        <span className="block text-base font-medium text-ink">{name(row.product)}</span>
                        <span className="font-mono text-xs text-ink-soft">{row.product.sku}</span>
                        <StockHint product={row.product.id} />
                      </td>
                      <td className="px-1.5"><input aria-label={t("Quantity")} inputMode="decimal" className={CELL} value={row.quantity} onFocus={(e) => e.target.select()} onChange={(e) => change(row.key, { quantity: e.target.value })} /></td>
                      <td className="px-1.5"><input aria-label={t("Cost each")} inputMode="decimal" placeholder="0" className={CELL} value={row.cost} onFocus={(e) => e.target.select()} onChange={(e) => change(row.key, { cost: e.target.value })} /></td>
                      <td className="px-1.5"><input aria-label={t("Discount")} inputMode="decimal" placeholder="0" className={CELL} value={row.discount} onFocus={(e) => e.target.select()} onChange={(e) => change(row.key, { discount: e.target.value })} /></td>
                      <td className={`px-1.5 text-end text-base font-semibold tabular-nums ${subtotal(row) < 0n ? "text-danger" : "text-ink"}`}>{formatAmount(subtotal(row), decimals)}</td>
                      <td className="text-end">
                        <button type="button" aria-label={t("Remove")} onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))} className="inline-flex size-10 items-center justify-center rounded-lg text-danger hover:bg-danger-soft">
                          <Trash2 aria-hidden className="size-5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
              <TextField label={`${t("Discount")} (${currency})`} inputMode="decimal" placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} error={save.field("discount")} hint={t("Money off the whole purchase.")} />
              <TextField label={`${t("Shipping cost")} (${company.currency})`} inputMode="decimal" placeholder="0" value={shipping} onChange={(e) => setShipping(e.target.value)} error={save.field("shipping")} hint={t("Delivery you paid on top. It is added to the cost of the goods.")} />
              <div className="sm:col-span-2">
                <TextAreaField label={t("Note")} value={notes} onChange={(e) => setNotes(e.target.value)} />
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line-strong bg-surface-muted/40 px-3 py-2.5 text-sm">
            <input type="checkbox" checked={ignoreMinus} onChange={(e) => setIgnoreMinus(e.target.checked)} className="mt-0.5 size-4 shrink-0" />
            <span><span className="font-semibold">{t("Don't take off the minus quantity")}</span><span className="block text-xs text-ink-soft">{t("A product that shows minus in the store starts from zero: minus 2, add 10, shows 10 (not 8).")}</span></span>
          </label>
              </div>
            </div>
          </Card>

          <Card>
            <dl className="flex flex-col gap-2 text-base">
              <div className="flex justify-between"><dt className="text-ink-soft">{t("Products")}</dt><dd className="tabular-nums">{money(goods)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-soft">{t("Discount")}</dt><dd className="tabular-nums">− {money(toMinor(discount, decimals))}</dd></div>
              <div className="flex justify-between border-t border-line pt-3 text-xl font-bold"><dt>{t("Total to pay the supplier")}</dt><dd className={`tabular-nums ${total < 0n ? "text-danger" : ""}`}>{money(total)}</dd></div>
              {toMinor(shipping, 3) > 0n ? <div className="flex justify-between text-sm text-ink-soft"><dt>{t("Shipping cost")}</dt><dd className="tabular-nums">{formatAmount(shipping, decimalsOf(company.currency))} {company.currency}</dd></div> : null}
            </dl>
            {mayPay && status === "received" ? (
              <div className="mt-5 grid gap-x-4 gap-y-5 border-t border-line pt-5 sm:grid-cols-2">
                <TextField label={`${t("Paid now")} (${currency})`} inputMode="decimal" placeholder="0" value={paid} onChange={(e) => setPaid(e.target.value)} error={save.field("paid_amount")} hint={t("Leave empty if you pay later.")} />
                <SelectField label={t("Paid from")} value={journalValue} onChange={(e) => setJournal(e.target.value)} error={save.field("paid_from")} disabled={paidNow <= 0n}>
                  {journals.map((item) => <option key={item.id} value={item.id}>{name(item)}</option>)}
                </SelectField>
                {paidNow > 0n ? <p className="text-base font-medium sm:col-span-2">{t("Still to pay")}: <span className="tabular-nums">{money(total - paidNow)}</span></p> : null}
              </div>
            ) : null}
          </Card>
        </div>

        <ErrorBanner error={save.error} />
        <div className="flex justify-end">
          <Button type="submit" pending={save.pending} disabled={!ready} className="h-14 w-full px-10 text-lg sm:w-auto">
            {t("Submit")}
          </Button>
        </div>
        <AttachmentsField files={files} resource="purchasing.order" />
      </form>
    </>
  );
}
