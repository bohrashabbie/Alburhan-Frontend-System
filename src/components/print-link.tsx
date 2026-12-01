"use client";

import { Printer, Receipt } from "lucide-react";

import { useWorkspace } from "@/lib/workspace";

const STYLE = "inline-flex h-9 items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3.5 text-sm font-medium text-ink hover:bg-surface-muted";

/** Opens the print of a sales document in a new tab (print, or "Save as PDF"): A4 in the
 * Al-Burhan layout, and for invoices and returns also the 80 mm receipt. */
export function PrintLink({ kind, id }: { kind: "quotation" | "invoice" | "delivery" | "credit"; id: number }) {
  const { t } = useWorkspace();
  return (
    <span className="inline-flex gap-1.5">
      <a href={`/print/${kind}/${id}`} target="_blank" rel="noopener" className={STYLE}>
        <Printer aria-hidden className="size-4" />
        {kind === "invoice" || kind === "credit" ? t("A4") : t("Print / PDF")}
      </a>
      {kind === "invoice" || kind === "credit" ? (
        <a href={`/print/${kind}/${id}?format=receipt`} target="_blank" rel="noopener" className={STYLE}>
          <Receipt aria-hidden className="size-4" />
          {t("Receipt")}
        </a>
      ) : null}
    </span>
  );
}
