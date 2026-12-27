"use client";

import { Badge } from "@/components/ui";
import { useResource } from "@/lib/hooks";
import type { Page, StockStatus, Warehouse } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

export const STOCK_STATUSES: [StockStatus, string][] = [
  ["available", "Available"],
  ["in_transit", "In transit"],
  ["damaged", "Damaged"],
  ["returned", "Returned"],
];

/** Active warehouses of the current company, limited to the user's branch where applicable. */
/**
 * Warehouses to choose from. Stock documents of a store use that store's warehouses (plus
 * company-level ones); `countryWide` lists every warehouse of the country, e.g. a projects office
 * drawing from the Main Warehouse.
 */
export function useWarehouses({ countryWide = false }: { countryWide?: boolean } = {}) {
  const { company, branch, companyWide, branches } = useWorkspace();
  const { data } = useResource<Page<Warehouse>>(
    `/organization/warehouses?company=${company.id}&is_active=true&page_size=200`,
  );
  const all = data?.results ?? [];
  if (countryWide || (companyWide && !branch)) return all;
  // A chosen branch (or a branch-only user) works with that branch's warehouses plus company-level ones.
  const allowed = new Set(branch ? [branch.id] : branches.map((item) => item.id));
  return all.filter((item) => item.branch === null || allowed.has(item.branch));
}

/** The lines of a form with the newest on top, so what was just added is always in sight under the
 * search box. Only the way they are shown: they are saved and printed in the order typed. */
export function newestFirst<T>(lines: T[], reverse = true) {
  const shown = lines.map((line, index) => ({ line, index }));
  return reverse ? shown.reverse() : shown;
}

/** The place of a line on the document, as it will be printed. */
export function LineNumber({ index }: { index: number }) {
  return <span className="mt-1 block text-center text-xs text-ink-soft tabular-nums">{index + 1}</span>;
}

/** "12" for whole units, "2.5" for fractions: trims the API's 4 fixed decimals. */
export function qty(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return "—";
  const text = String(value);
  if (!text.includes(".")) return text;
  const trimmed = text.replace(/\.?0+$/, "");
  return trimmed === "" || trimmed === "-" ? "0" : trimmed;
}

export function DocStatus({ status, draft = "Draft" }: { status: string; /** What a draft is called here (a transfer's is a request). */ draft?: string }) {
  const { t } = useWorkspace();
  const tone =
    status === "posted" || status === "received" || status === "active"
      ? "success"
      : status === "in_transit" || status === "partial"
        ? "warning"
        : "neutral";
  const label: Record<string, string> = {
    draft,
    posted: "Posted",
    in_transit: "In transit",
    partial: "Partly received",
    received: "Received",
    active: "Active",
    released: "Released",
    fulfilled: "Fulfilled",
  };
  return <Badge tone={tone}>{t(label[status] ?? status)}</Badge>;
}

export const LINE_INPUT =
  "h-9 w-full min-w-0 rounded-lg border border-line-strong bg-surface px-2.5 text-sm placeholder:text-ink-faint disabled:bg-surface-muted disabled:text-ink-soft";
