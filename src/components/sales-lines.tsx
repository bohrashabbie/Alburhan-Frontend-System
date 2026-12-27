"use client";

import { PackagePlus, Plus, ScanBarcode, Trash2 } from "lucide-react";
import { useEffect, useRef } from "react";

import { ProductPicker } from "@/components/product-picker";
import { Badge, Button, IconButton } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { useResource } from "@/lib/hooks";
import { LINE_INPUT, qty, LineNumber, newestFirst } from "@/lib/inventory";
import { decimalsOf, formatAmount, toMinor } from "@/lib/money";
import { fitStores, StockHint, StoresPicker } from "@/lib/stock";
import type { MoreStore, Page, PriceList, Product, SalesLine, SalesSettings } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

export type LineDraft = {
  product: Product | null;
  productId: number | null;
  label: string;
  description: string;
  quantity: string;
  unit_price: string;
  discount_percent: string;
  tax_rate: string;
  /** The store this line's goods come from, when it is chosen line by line. */
  warehouse?: number | null;
  more_stores?: MoreStore[];
  /** What this document already holds for the line in each store: it may use that. */
  own?: Record<number, number>;
  /** Purchasing: the goods-receipt line this bill line clears (kept through edits). */
  receipt_line?: number | null;
  account?: number | null;
};

export const newLine = (tax = "0", discount = "0"): LineDraft => ({
  product: null, productId: null, label: "", description: "", quantity: "1", unit_price: "", discount_percent: discount, tax_rate: tax,
});

/** `held`: the document's goods are reserved, so its own reservation is not "taken". */
export function fromSalesLines(lines: SalesLine[], held = false): LineDraft[] {
  return lines.map((line) => ({
    product: null,
    productId: line.product,
    label: `${line.sku} · ${line.product_name}`,
    description: line.description,
    quantity: qty(line.quantity),
    unit_price: line.unit_price,
    discount_percent: qty(line.discount_percent),
    tax_rate: qty(line.tax_rate),
    warehouse: line.warehouse ?? null,
    more_stores: (line.more_stores ?? []).map((row) => ({ ...row, quantity: qty(row.quantity) })),
    own: held ? Object.fromEntries((line.from_stores ?? []).map((row) => [row.warehouse, Number(row.quantity)])) : undefined,
  }));
}

/** What a sales document can't be saved without, said before anything is sent or opened. */
export function missing(customer: number | null, lines: { productId: number | null }[]) {
  const fields: Record<string, string> = {};
  if (!customer) fields.customer = "Choose the customer from the list, or press New customer.";
  if (!lines.some((line) => line.productId)) fields.lines = "Choose at least one product from the list.";
  return Object.keys(fields).length ? new ApiError(400, "validation_error", "This is not saved yet. Complete these first:", fields) : null;
}

export function toPayload(lines: LineDraft[]) {
  return lines
    .filter((line) => line.productId)
    .map((line) => ({
      product: line.productId,
      description: line.description,
      quantity: line.quantity || "1",
      unit_price: line.unit_price || "0",
      discount_percent: line.discount_percent || "0",
      tax_rate: line.tax_rate || "0",
      warehouse: line.warehouse ?? null,
      more_stores: line.warehouse ? fitStores(line.quantity, line.more_stores) : [],
    }));
}

/** Line totals computed exactly in minor units, mirroring the backend's rounding. */
export function totals(lines: LineDraft[], decimals: number) {
  let net = 0n;
  let tax = 0n;
  for (const line of lines) {
    if (!line.productId) continue;
    const quantity = toMinor(line.quantity || "1", 4);
    const price = toMinor(line.unit_price || "0", decimals);
    const gross = (quantity * price) / 10000n;
    const discount = toMinor(line.discount_percent || "0", 2);
    const lineNet = (gross * (10000n - discount)) / 10000n;
    const rate = toMinor(line.tax_rate || "0", 2);
    const lineTax = (lineNet * rate) / 10000n;
    net += lineNet;
    tax += lineTax;
  }
  return { net, tax, total: net + tax };
}

/** Sales settings and price lists of the current company (for defaults and price lookup). */
export function useSalesDefaults(customerPriceList: number | null | undefined) {
  const { company } = useWorkspace();
  const settings = useResource<SalesSettings>(`/sales/settings/${company.id}`);
  const lists = useResource<Page<PriceList>>(`/catalog/price-lists?company=${company.id}&is_active=true&page_size=100`);
  const priceList =
    (lists.data?.results ?? []).find((item) => item.id === customerPriceList) ??
    (lists.data?.results ?? []).find((item) => item.is_default) ??
    null;
  return { settings: settings.data, priceList };
}

export function SalesLinesEditor({
  lines,
  onChange,
  currency,
  priceListId,
  defaultTax,
  defaultDiscount = "0",
  error,
  priceLabel = "Unit price",
  warehouse,
  buying = false,
  stores = false,
  onOutside,
}: {
  /** Offers to add a product that isn't in the catalogue yet, with its photo (quotations). */
  onOutside?: () => void;
  /** Each line can name the store its goods come from. */
  stores?: boolean;
  /** The store the goods leave from, if one is chosen. */
  warehouse?: number | string | null;
  /** Goods coming in: more than is in stock is normal. */
  buying?: boolean;
  lines: LineDraft[];
  onChange: (lines: LineDraft[]) => void;
  currency: string;
  priceListId: number | null;
  defaultTax: string;
  /** The customer's group discount: the starting discount on each new line. */
  defaultDiscount?: string;
  error?: string;
  /** "Unit cost" on purchasing documents. */
  priceLabel?: string;
}) {
  const { t } = useWorkspace();
  const decimals = decimalsOf(currency);
  const sums = totals(lines, decimals);
  // The latest lines, so a price that arrives after the user has added a line updates the
  // current list instead of an old copy (which would drop the new line).
  const latest = useRef(lines);
  useEffect(() => {
    latest.current = lines;
  }, [lines]);
  const setLine = (index: number, patch: Partial<LineDraft>) => {
    const next = latest.current.map((line, i) => (i === index ? { ...line, ...patch } : line));
    latest.current = next;
    onChange(next);
  };

  const pick = async (index: number, product: Product | null) => {
    // Show the chosen product at once; the price follows when the lookup returns.
    setLine(index, {
      product,
      warehouse: null,
      more_stores: [],
      own: undefined,
      productId: product?.id ?? null,
      label: product ? `${product.sku} · ${product.name}` : "",
    });
    if (!product || !priceListId) return;
    try {
      const quote = await api.get<{ unit_price: string | null }>(
        `/catalog/price-lists/${priceListId}/price?product=${product.id}&quantity=${latest.current[index]?.quantity || "1"}`,
      );
      // Only if the line still holds that product (it may have been changed or removed).
      if (quote.unit_price !== null && latest.current[index]?.productId === product.id) setLine(index, { unit_price: quote.unit_price });
    } catch {
      // No price in the list: the salesperson types one.
    }
  };

  // A scanned barcode: one more of a product already listed, or else the first empty line.
  const scanBox = useRef<HTMLInputElement>(null);
  const scan = (product: Product | null) => {
    if (!product) return;
    const now = latest.current;
    const listed = now.findIndex((line) => line.productId === product.id && !line.description);
    if (listed >= 0) {
      setLine(listed, { quantity: String((Number(now[listed].quantity) || 0) + 1) });
    } else {
      let index = now.findLastIndex((line) => !line.productId);
      if (index < 0) {
        index = now.length;
        latest.current = [...now, newLine(defaultTax, defaultDiscount)];
      }
      pick(index, product);
    }
    scanBox.current?.focus();
  };

  const lineTotal = (line: LineDraft) => {
    const { total } = totals([line], decimals);
    return formatAmount(total, decimals);
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold">{t("Lines")}</h3>
        <span className="flex flex-wrap justify-end gap-2">
          {onOutside ? <Button variant="secondary" onClick={onOutside}><PackagePlus aria-hidden className="size-4" />{t("Outside product")}</Button> : null}
          <Button variant="secondary" onClick={() => onChange([...lines, newLine(defaultTax, defaultDiscount)])}>
            <Plus aria-hidden className="size-4" />
            {t("Add line")}
          </Button>
        </span>
      </div>
      <div className="flex items-start gap-3 rounded-xl border border-line bg-surface-muted/40 px-4 py-3">
        <ScanBarcode aria-hidden className="mt-8 size-6 shrink-0 text-link" />
        <div className="min-w-0 flex-1"><ProductPicker label={t("Scan a barcode, or search a product to add it")} warehouse={warehouse} value={null} onChange={scan} inputRef={scanBox} /></div>
      </div>
      <div className="overflow-visible rounded-xl border border-line">
        <table className="w-full table-fixed text-sm">
          <colgroup>
            {/* Wider when each line names its stores, so their names can be read in full. */}
            <col className={stores ? "w-[41%]" : "w-[34%]"} />
            <col className="w-[11%]" />
            <col className={stores ? "w-[13%]" : "w-[15%]"} />
            <col className={stores ? "w-[7.5%]" : "w-[11%]"} />
            <col className={stores ? "w-[7.5%]" : "w-[10%]"} />
            <col />
            <col className="w-11" />
          </colgroup>
          <thead className="border-b border-line bg-surface-muted/60 text-xs tracking-wide text-ink-soft uppercase">
            <tr>
              <th scope="col" className="px-3 py-2.5 text-start font-medium">{t("Product")}</th>
              <th scope="col" className="px-2 py-2.5 text-end font-medium">{t("Quantity")}</th>
              <th scope="col" className="px-2 py-2.5 text-end font-medium">{t(priceLabel)}</th>
              <th scope="col" className="px-2 py-2.5 text-end font-medium">{t("Disc. %")}</th>
              <th scope="col" className="px-2 py-2.5 text-end font-medium">{t("VAT %")}</th>
              <th scope="col" className="px-3 py-2.5 text-end font-medium">{t("Total")}</th>
              <th scope="col" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {newestFirst(lines).map(({ line, index }) => (
              <tr key={index} className="align-top">
                <td className="px-2 py-2">
                  {line.productId && !line.product ? (
                    <div className="flex h-9 items-center justify-between gap-2 rounded-lg border border-line-strong bg-surface px-2.5 text-sm">
                      <span className="truncate">{line.label}</span>
                      <button type="button" className="shrink-0 text-xs text-ink-soft hover:text-ink" onClick={() => setLine(index, { productId: null, label: "", product: null })}>
                        {t("Change")}
                      </button>
                    </div>
                  ) : (
                    <ProductPicker label="" warehouse={line.warehouse ?? warehouse} value={line.product} onChange={(product) => pick(index, product)} onScan={scan} />
                  )}
                  {stores && line.productId ? <StoresPicker label={`${t("From store")} ${index + 1}`} product={line.productId} quantity={line.quantity} value={line.warehouse ?? null} more={line.more_stores ?? []} own={line.own} onChange={(patch) => setLine(index, patch)} /> : null}
                  <StockHint product={line.productId} warehouse={line.warehouse ?? warehouse} wanted={buying || line.more_stores?.length ? undefined : line.quantity} />
                  <input
                    aria-label={`${t("Description")} ${index + 1}`}
                    placeholder={t("Description (optional)")}
                    value={line.description}
                    onChange={(e) => setLine(index, { description: e.target.value })}
                    className="mt-1.5 h-8 w-full rounded-lg border border-transparent bg-transparent px-2.5 text-xs text-ink-soft placeholder:text-ink-faint hover:border-line focus:border-line-strong focus:bg-surface"
                  />
                </td>
                <td className="px-1.5 py-2">
                  <input aria-label={`${t("Quantity")} ${index + 1}`} inputMode="decimal" value={line.quantity} onChange={(e) => setLine(index, { quantity: e.target.value })} className={`${LINE_INPUT} text-end tabular-nums`} />
                </td>
                <td className="px-1.5 py-2">
                  <input aria-label={`${t(priceLabel)} ${index + 1}`} inputMode="decimal" value={line.unit_price} onChange={(e) => setLine(index, { unit_price: e.target.value })} className={`${LINE_INPUT} text-end tabular-nums`} />
                </td>
                <td className="px-1.5 py-2">
                  <input aria-label={`${t("Discount %")} ${index + 1}`} inputMode="decimal" value={line.discount_percent} onChange={(e) => setLine(index, { discount_percent: e.target.value })} className={`${LINE_INPUT} text-end tabular-nums`} />
                </td>
                <td className="px-1.5 py-2">
                  <input aria-label={`${t("VAT %")} ${index + 1}`} inputMode="decimal" value={line.tax_rate} onChange={(e) => setLine(index, { tax_rate: e.target.value })} className={`${LINE_INPUT} text-end tabular-nums`} />
                </td>
                <td className="px-3 py-2 pt-4 text-end font-medium tabular-nums">{line.productId ? lineTotal(line) : <span className="text-ink-faint">—</span>}</td>
                <td className="px-1 py-2 text-center">
                  <IconButton label={t("Remove line")} disabled={lines.length <= 1} onClick={() => onChange(lines.filter((_, i) => i !== index))}>
                    <Trash2 aria-hidden className="size-4" />
                  </IconButton>
                  <LineNumber index={index} />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-line bg-surface-muted/40 text-sm tabular-nums">
            <tr>
              <td className="px-3 py-2 text-end text-ink-soft" colSpan={5}>{t("Subtotal")}</td>
              <td className="px-3 py-2 text-end">{formatAmount(sums.net, decimals)}</td>
              <td />
            </tr>
            <tr>
              <td className="px-3 py-2 text-end text-ink-soft" colSpan={5}>{t("VAT")}</td>
              <td className="px-3 py-2 text-end">{formatAmount(sums.tax, decimals)}</td>
              <td />
            </tr>
            <tr className="font-semibold">
              <td className="px-3 py-2.5 text-end" colSpan={5}>{t("Grand total")} · {currency}</td>
              <td className="px-3 py-2.5 text-end text-base">{formatAmount(sums.total, decimals)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
    </section>
  );
}

/** Read-only lines of a posted sales document. */
export function SalesLinesView({ lines, currency, extra, under, priceLabel = "Unit price", extraLabel = "Delivered" }: { lines: SalesLine[]; currency: string; extra?: (line: SalesLine) => React.ReactNode; /** Shown under the product name, e.g. the stores a line was taken from. */ under?: (line: SalesLine) => React.ReactNode; priceLabel?: string; extraLabel?: string }) {
  const { t } = useWorkspace();
  const decimals = decimalsOf(currency);
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full text-sm">
        <thead className="border-b border-line bg-surface-muted/60 text-xs tracking-wide whitespace-nowrap text-ink-soft uppercase">
          <tr>
            <th scope="col" className="px-4 py-2.5 text-start font-medium">{t("Product")}</th>
            <th scope="col" className="px-3 py-2.5 text-end font-medium">{t("Quantity")}</th>
            <th scope="col" className="px-3 py-2.5 text-end font-medium">{t(priceLabel)}</th>
            <th scope="col" className="px-3 py-2.5 text-end font-medium">{t("Disc. %")}</th>
            <th scope="col" className="px-3 py-2.5 text-end font-medium">{t("VAT %")}</th>
            <th scope="col" className="px-4 py-2.5 text-end font-medium">{t("Total")}</th>
            {extra ? <th scope="col" className="px-3 py-2.5 text-end font-medium">{t(extraLabel)}</th> : null}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {lines.map((line) => (
            <tr key={line.id}>
              <td className="px-4 py-2.5">
                <span className="font-mono text-xs text-ink-soft">{line.sku}</span> <span className="font-medium">{line.product_name}</span>
                {line.description ? <span className="block text-xs text-ink-soft">{line.description}</span> : null}
                {line.product_type === "service" ? <Badge>{t("Service")}</Badge> : null}
                {line.warehouse_name ? <span className="block text-xs font-medium text-link">{t("From store")}: {(line.from_stores?.length ?? 0) > 1 ? line.from_stores!.map((row) => `${row.name} ${qty(row.quantity)}`).join(" + ") : line.warehouse_name}</span> : null}
                {under ? under(line) : null}
              </td>
              <td className="px-3 py-2.5 text-end tabular-nums">{qty(line.quantity)} {line.uom}</td>
              <td className="px-3 py-2.5 text-end tabular-nums">{formatAmount(line.unit_price, decimals)}</td>
              <td className="px-3 py-2.5 text-end tabular-nums">{Number(line.discount_percent) ? qty(line.discount_percent) : "—"}</td>
              <td className="px-3 py-2.5 text-end tabular-nums">{Number(line.tax_rate) ? qty(line.tax_rate) : "—"}</td>
              <td className="px-4 py-2.5 text-end font-medium tabular-nums">{formatAmount(line.total_amount ?? "0", decimals)}</td>
              {extra ? <td className="px-3 py-2.5 text-end tabular-nums">{extra(line)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
