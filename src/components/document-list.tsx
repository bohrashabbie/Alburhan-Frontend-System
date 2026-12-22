"use client";

import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, Suspense, useState } from "react";

import { Button, EmptyState, ErrorBanner, Loading, PageHeader, SearchField, SelectField, Table, TextField } from "@/components/ui";
import { withQuery } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useResource } from "@/lib/hooks";
import { decimalsOf } from "@/lib/money";
import type { Page } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

/**
 * One column of a document list. Cells stay on one line (dates, numbers and amounts never break);
 * set `wrap` for a column of longer text, such as a job title with its address.
 */
export type DocColumn<T> = {
  label: string;
  render: (row: T) => ReactNode;
  align?: "start" | "end";
  wrap?: boolean;
  /** Adds the column up in a Total row under the list: the amount of one row. */
  sum?: (row: T) => string | number;
  /** The name of this column's figure in the list's own totals of every page, when it sends them. */
  sumKey?: string;
};

/** A document's date, with the time it was made under it. Without a time (the previous system kept
 * only the date) or when it was made on another day than its date, the date alone. */
export function DateAndTime({ date, at }: { date: string | null | undefined; at?: string | null }) {
  const { locale } = useWorkspace();
  const made = at ? new Date(at) : null;
  const sameDay = made && date && `${made.getFullYear()}-${String(made.getMonth() + 1).padStart(2, "0")}-${String(made.getDate()).padStart(2, "0")}` === date;
  return (
    <span className="tabular-nums whitespace-nowrap">
      {formatDate(date, locale)}
      {sameDay ? <span className="block text-xs text-ink-soft">{made.toLocaleTimeString(locale === "ar" ? "ar-KW-u-nu-latn" : "en-GB", { hour: "2-digit", minute: "2-digit", hour12: true })}</span> : null}
    </span>
  );
}

/** Page numbers as the previous system showed them: 1 2 3 4 5 … 116, around the current page. */
function pageNumbers(page: number, pages: number): (number | "…")[] {
  const near = new Set([1, pages, page - 1, page, page + 1]);
  if (page <= 4) [2, 3, 4, 5].forEach((n) => near.add(n));
  if (page >= pages - 3) [pages - 4, pages - 3, pages - 2, pages - 1].forEach((n) => near.add(n));
  const list = [...near].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  list.forEach((n, index) => {
    if (index && n - list[index - 1] > 1) out.push("…");
    out.push(n);
  });
  return out;
}

type DocumentListProps<T> = {
  title: string;
  description: string;
  endpoint: string;
  createPermission: string;
  newLabel: string;
  statuses: [string, string][];
  columns: DocColumn<T>[];
  extraFilters?: ReactNode;
  /** Where `?open=<id>` reads the document, when the list itself comes from another path. */
  openEndpoint?: string;
  /** A "Showroom" filter, like the previous system's Warehouse filter on its lists. */
  showroomFilter?: boolean;
  /** Fixed filters added to every request, e.g. { is_proforma: "true" }. */
  query?: Record<string, string | number | undefined>;
  /** Extra buttons shown before "New" in the page header. */
  actions?: ReactNode;
  /** An "Action" cell at the end of every row. `open` opens the row, `reload` refreshes the list. */
  rowActions?: (row: T, helpers: { open: () => void; reload: () => void }) => ReactNode;
  renderOpen: (open: T | "new", close: () => void) => ReactNode;
};

/**
 * A list of documents (transfers, adjustments, counts…) with search, status and date filters,
 * and a "New" button. The caller renders the editor/viewer for the open row.
 * Deep links: `?open=<id>` opens that document, `?new=1` opens a blank one (the command palette
 * and cross-page buttons use these).
 */
export function DocumentList<T extends { id: number; status: string }>(props: DocumentListProps<T>) {
  return (
    <Suspense fallback={<Loading />}>
      <DocumentListInner<T> {...props} />
    </Suspense>
  );
}

function DocumentListInner<T extends { id: number; status: string }>({
  title,
  description,
  endpoint,
  createPermission,
  newLabel,
  statuses,
  columns,
  extraFilters,
  showroomFilter = false,
  openEndpoint,
  query,
  actions,
  rowActions,
  renderOpen,
}: DocumentListProps<T>) {
  const { company, branches, can, locale, name, t } = useWorkspace();
  const [showroom, setShowroom] = useState("");
  const [size, setSize] = useState("50");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<T | "new" | null>(null);
  const list = useResource<Page<T> & { totals?: Record<string, string> }>(
    withQuery(endpoint, { company: company.id, ...query, search: search.trim(), status, branch: showroomFilter ? showroom : undefined, date_from: from, date_to: to, page, page_size: size === "50" ? undefined : size }),
  );
  const rows = list.data?.results ?? [];
  const summed = columns.some((column) => column.sum);
  const money = (value: number) => value.toLocaleString("en-US", { minimumFractionDigits: decimalsOf(company.currency), maximumFractionDigits: decimalsOf(company.currency) });
  const shownFrom = list.data && list.data.count ? (page - 1) * Number(size) + 1 : 0;
  const shownTo = list.data ? Math.min(list.data.count, page * Number(size)) : 0;
  const pages = list.data ? Math.max(1, Math.ceil(list.data.count / Number(size))) : 1;
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  // A search handed over in the link (the top search bar opens old invoices this way).
  const asked = params.get("search") ?? "";
  const [seen, setSeen] = useState("");
  if (asked !== seen) {
    setSeen(asked);
    setSearch(asked);
    setPage(1);
  }
  const linkedId = params.get("open");
  const wantsNew = params.get("new") === "1" && can(createPermission);
  const linked = useResource<T>(linkedId ? `${openEndpoint ?? endpoint}/${linkedId}` : null);
  const close = () => {
    setOpen(null);
    list.mutate();
  };
  const closeLink = () => {
    router.replace(pathname, { scroll: false });
    list.mutate();
  };
  const set = (setter: (value: string) => void) => (event: { target: { value: string } }) => {
    setter(event.target.value);
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title={t(title)}
        description={t(description)}
        actions={
          actions || can(createPermission) ? (
            <>
              {actions}
              {can(createPermission) ? (
                <Button variant={actions ? "secondary" : "primary"} onClick={() => setOpen("new")}>
                  <Plus aria-hidden className="size-5" />
                  {t(newLabel)}
                </Button>
              ) : null}
            </>
          ) : null
        }
      />
      {/* Two filters a row on a phone (search gets its own), so the list isn't pushed off the screen. */}
      <div className={`mb-2.5 grid grid-cols-2 gap-2 ${showroomFilter && extraFilters && branches.length > 1 ? "lg:grid-cols-6" : "lg:grid-cols-5"}`}>
        <div className="col-span-2 lg:col-span-1">
          <SearchField label={t("Search")} placeholder={t("Search…")} value={search} onChange={set(setSearch)} />
        </div>
        {/* Without an extra filter the status takes a whole row, so From and To pair up below it. */}
        <div className={extraFilters ? "" : "col-span-2 lg:col-span-1"}>
          <SelectField label={t("Status")} value={status} onChange={set(setStatus)}>
            <option value="">{t("All")}</option>
            {statuses.map(([value, label]) => (
              <option key={value} value={value}>
                {t(label)}
              </option>
            ))}
          </SelectField>
        </div>
        {showroomFilter && branches.length > 1 ? (
          <SelectField label={t("Showroom")} value={showroom} onChange={set(setShowroom)}>
            <option value="">{t("All")}</option>
            {branches.map((item) => <option key={item.id} value={item.id}>{name(item)}</option>)}
          </SelectField>
        ) : null}
        {extraFilters}
        <TextField label={t("From")} type="date" value={from} onChange={set(setFrom)} />
        <TextField label={t("To")} type="date" value={to} onChange={set(setTo)} />
      </div>
      <ErrorBanner error={list.error} />
      {!list.data ? (
        list.error ? null : <Loading label={t("Loading…")} />
      ) : rows.length === 0 ? (
        search || status || showroom || from || to ? (
          <EmptyState title={t("No matches")} description={t("Nothing matches these filters. Clear them to see everything.")} action={<Button variant="secondary" onClick={() => { setSearch(""); setStatus(""); setShowroom(""); setFrom(""); setTo(""); setPage(1); }}>{t("Clear filters")}</Button>} />
        ) : (
          <EmptyState
            title={locale === "ar" ? `لا توجد ${t(title)} بعد` : `No ${title.toLowerCase()} yet`}
            description={t(description)}
            action={can(createPermission) ? <Button onClick={() => setOpen("new")}><Plus aria-hidden className="size-5" />{t(newLabel)}</Button> : undefined}
          />
        )
      ) : (
        <>
          <Table
            dense
            pinned
            lastStuck={Boolean(rowActions)}
            head={[...columns.map((column) => t(column.label)), ...(rowActions ? [t("Action")] : [])]}
            foot={
              summed ? (
                <>
                  <tr>
                    {columns.map((column, index) => (
                      <td key={column.label} className={`px-3 py-2.5 whitespace-nowrap ${column.sum ? "text-end tabular-nums" : ""}`}>
                        {index === 0 ? t("Total") : column.sum ? money(rows.reduce((total, row) => total + (Number(column.sum!(row)) || 0), 0)) : null}
                      </td>
                    ))}
                    {rowActions ? <td /> : null}
                  </tr>
                  {list.data.totals && pages > 1 ? (
                    <tr className="text-ink-soft [&>td]:shadow-[inset_0_1px_0_var(--line)]">
                      {columns.map((column, index) => (
                        <td key={column.label} className={`px-3 py-2 whitespace-nowrap ${column.sumKey ? "text-end tabular-nums" : ""}`}>
                          {index === 0 ? `${t("All pages")} (${list.data!.count.toLocaleString()})` : column.sumKey && list.data!.totals?.[column.sumKey] !== undefined ? money(Number(list.data!.totals[column.sumKey])) : null}
                        </td>
                      ))}
                      {rowActions ? <td /> : null}
                    </tr>
                  ) : null}
                </>
              ) : undefined
            }
          >
            {rows.map((row) => (
              <tr key={row.id} onClick={() => setOpen(row)} className="cursor-pointer">
                {columns.map((column) => (
                  <td key={column.label} className={`px-3 py-1.5 align-middle ${column.wrap ? "min-w-48" : "whitespace-nowrap"} ${column.align === "end" ? "text-end tabular-nums" : ""}`}>
                    {column.render(row)}
                  </td>
                ))}
                {rowActions ? (
                  <td className="px-3 py-1 align-middle whitespace-nowrap" onClick={(event) => event.stopPropagation()}>
                    {rowActions(row, { open: () => setOpen(row), reload: () => list.mutate() })}
                  </td>
                ) : null}
              </tr>
            ))}
          </Table>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-soft">
            <label className="flex items-center gap-2">
              <select aria-label={t("records per page")} value={size} onChange={set(setSize)} className="control-select h-9 rounded-xl border border-line-strong bg-surface ps-3 pe-8 text-sm text-ink">
                {["10", "25", "50", "100", "500"].map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
              <span className="tabular-nums">{t("Showing")} {shownFrom.toLocaleString()} - {shownTo.toLocaleString()} ({list.data.count.toLocaleString()})</span>
            </label>
          {pages > 1 ? (
            <nav aria-label={t("Pages")} className="flex flex-wrap items-center justify-end gap-1.5">
              <Button variant="secondary" className="!h-9 !px-3" aria-label={t("Previous")} disabled={page <= 1} onClick={() => setPage(page - 1)}>
                <ChevronLeft aria-hidden className="size-4 rtl:-scale-x-100" />
              </Button>
              {pageNumbers(page, pages).map((item, index) =>
                item === "…" ? (
                  <span key={`gap-${index}`} className="px-1 text-ink-faint">…</span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    aria-current={item === page ? "page" : undefined}
                    onClick={() => setPage(item)}
                    className={`h-9 min-w-9 rounded-xl px-2.5 text-sm font-semibold tabular-nums transition-colors ${item === page ? "bg-accent text-on-accent shadow-[0_6px_14px_-6px_rgb(194_143_50/0.6)]" : "border border-line-strong bg-surface text-ink hover:bg-surface-muted"}`}
                  >
                    {item.toLocaleString()}
                  </button>
                ),
              )}
              <Button variant="secondary" className="!h-9 !px-3" aria-label={t("Next")} disabled={page >= pages} onClick={() => setPage(page + 1)}>
                <ChevronRight aria-hidden className="size-4 rtl:-scale-x-100" />
              </Button>
            </nav>
          ) : null}
          </div>
        </>
      )}
      {open ? renderOpen(open, close) : wantsNew ? renderOpen("new", closeLink) : linkedId && linked.data ? renderOpen(linked.data, closeLink) : null}
    </>
  );
}

/** Read-only facts strip at the top of a posted document. */
export function Facts({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl border border-line p-4 text-sm sm:grid-cols-4">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-ink-soft">{label}</dt>
          <dd className="mt-0.5 font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
