"use client";

import { type InputHTMLAttributes, useEffect, useRef, useState } from "react";

import { ActiveBadge, ResourcePage, type Values } from "@/components/resource-page";
import { Badge, Loading } from "@/components/ui";
import { useResource } from "@/lib/hooks";
import type { Permission, Role } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

const MODULE_NAMES: Record<string, string> = {
  access: "Roles and permissions",
  accounting: "Accounts and expenses",
  catalog: "Products and prices",
  hr: "Staff, leave and salaries",
  installation: "Installation",
  inventory: "Stock and stores",
  organization: "Companies, branches and stores",
  partners: "Customers and suppliers",
  pos: "POS (till)",
  projects: "Projects",
  purchasing: "Purchasing",
  reports: "Reports and dashboard",
  sales: "Invoices, quotations and deliveries",
  users: "Users",
};

/** What each part means, in one line, for the simple view. */
const MODULE_HINTS: Record<string, string> = {
  pos: "Sell at the till, open and close shifts, see today's sales.",
  sales: "Invoices, quotations, delivery notes, payments received.",
  catalog: "The product list, categories, brands and price lists.",
  inventory: "Stock in each store, adding stock, transfers and counts.",
  purchasing: "Purchases from suppliers and goods received.",
  partners: "The customer and supplier lists.",
  accounting: "Expenses, money accounts and financial reports.",
  reports: "The dashboard and sales and stock reports.",
  hr: "Employees, attendance, leave and salaries.",
  users: "Adding people and giving them roles.",
  access: "Creating roles and choosing what they can do.",
};

type Level = "none" | "view" | "full" | "custom";
const LEVELS: [Exclude<Level, "custom">, string][] = [["none", "No access"], ["view", "View only"], ["full", "Full access"]];

/** One line per part of the system: No access, View only or Full access. */
function SimpleAccess({ values, set, locked }: { values: Values; set: (name: string, value: string | boolean) => void; locked: boolean }) {
  const { t } = useWorkspace();
  const catalogue = useResource<Permission[]>("/access/permissions");
  const chosen = new Set(String(values.permissions ?? "").split(",").filter(Boolean));
  const modules = new Map<string, Permission[]>();
  for (const permission of catalogue.data ?? []) {
    const area = permission.code.split(".")[0];
    modules.set(area, [...(modules.get(area) ?? []), permission]);
  }
  const isView = (code: string) => code.endsWith(".view");
  const levelOf = (codes: string[]): Level => {
    const on = codes.filter((code) => chosen.has(code));
    if (on.length === 0) return "none";
    if (on.length === codes.length) return "full";
    const views = codes.filter(isView);
    if (views.length && on.length === views.length && views.every((code) => chosen.has(code))) return "view";
    return "custom";
  };
  const setLevel = (codes: string[], level: Exclude<Level, "custom">) => {
    const next = new Set(chosen);
    for (const code of codes) next.delete(code);
    if (level === "full") codes.forEach((code) => next.add(code));
    if (level === "view") codes.filter(isView).forEach((code) => next.add(code));
    set("permissions", [...next].sort().join(","));
  };
  const order = Object.keys(MODULE_NAMES);
  const entries = [...modules.entries()].sort(([a], [b]) => (order.indexOf(a) + 100 * Number(order.indexOf(a) < 0)) - (order.indexOf(b) + 100 * Number(order.indexOf(b) < 0)));
  if (!catalogue.data) return <Loading label={t("Loading…")} />;
  return (
    <fieldset disabled={locked} className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-base font-bold">{t("What can this role do?")}</legend>
      {entries.map(([module, permissions]) => {
        const codes = permissions.map((permission) => permission.code);
        const level = levelOf(codes);
        return (
          <div key={module} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line px-4 py-3">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t(MODULE_NAMES[module] ?? module)}</span>
              {MODULE_HINTS[module] ? <span className="block text-xs text-ink-soft">{t(MODULE_HINTS[module])}</span> : null}
            </span>
            {level === "custom" ? <Badge tone="warning">{t("Custom")}</Badge> : null}
            <span role="radiogroup" aria-label={t(MODULE_NAMES[module] ?? module)} className="inline-flex rounded-xl bg-surface-muted p-1">
              {LEVELS.map(([code, label]) => (
                <button key={code} type="button" role="radio" aria-checked={level === code} onClick={() => setLevel(codes, code)} className={`h-9 rounded-lg px-3 text-sm font-semibold transition-colors ${level === code ? (code === "none" ? "bg-surface text-ink shadow-sm" : code === "view" ? "bg-gold text-white" : "bg-accent text-on-accent") : "text-ink-soft hover:text-ink"}`}>
                  {t(label)}
                </button>
              ))}
            </span>
          </div>
        );
      })}
    </fieldset>
  );
}

/** The simple view, with the full tick grid one click away for fine control. */
function AccessEditor(props: { values: Values; set: (name: string, value: string | boolean) => void; locked: boolean }) {
  const { t } = useWorkspace();
  const [detail, setDetail] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <SimpleAccess {...props} />
      <button type="button" onClick={() => setDetail(!detail)} className="self-start rounded-xl px-3 py-2 text-sm font-semibold text-link hover:bg-surface-muted">
        {detail ? t("Hide the detailed list") : t("Fine-tune each screen (advanced)")}
      </button>
      {detail ? <PermissionGrid {...props} /> : null}
    </div>
  );
}

/** The standard columns. Any other action (e.g. "approve") shows as an extra tick in its row. */
const VERBS = [
  ["view", "View"],
  ["create", "Create"],
  ["update", "Edit"],
  ["delete", "Delete"],
] as const;

type Row = {
  key: string; // module.resource
  label: string; // "Exchange rates"
  byVerb: Map<string, Permission>;
};

/** "View exchange rates" → "Exchange rates". */
function resourceLabel(permission: Permission) {
  const rest = permission.name.split(" ").slice(1).join(" ");
  return rest ? rest[0].toUpperCase() + rest.slice(1) : permission.code;
}

function buildRows(permissions: Permission[]) {
  const modules = new Map<string, Map<string, Row>>();
  for (const permission of permissions) {
    const [module, resource, ...verb] = permission.code.split(".");
    const key = `${module}.${resource}`;
    const rows = modules.get(module) ?? new Map<string, Row>();
    const row = rows.get(key) ?? { key, label: "", byVerb: new Map() };
    row.byVerb.set(verb.join("."), permission);
    if (!row.label || verb.join(".") === "view") row.label = resourceLabel(permission);
    rows.set(key, row);
    modules.set(module, rows);
  }
  return [...modules.entries()].map(([module, rows]) => ({
    module,
    rows: [...rows.values()].sort((a, b) => a.label.localeCompare(b.label)),
  }));
}

/** A checkbox that can show "some selected" (a dash) as well as on and off. */
function Tick({
  checked,
  partial = false,
  label,
  ...props
}: { checked: boolean; partial?: boolean; label: string } & InputHTMLAttributes<HTMLInputElement>) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = partial && !checked;
  }, [partial, checked]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      title={label}
      checked={checked}
      className="size-4 cursor-pointer accent-[var(--accent)] disabled:cursor-not-allowed"
      {...props}
    />
  );
}

function PermissionGrid({
  values,
  set,
  locked,
}: {
  values: Values;
  set: (name: string, value: string | boolean) => void;
  locked: boolean;
}) {
  const { t } = useWorkspace();
  const catalogue = useResource<Permission[]>("/access/permissions");
  const chosen = new Set(String(values.permissions ?? "").split(",").filter(Boolean));
  const modules = buildRows(catalogue.data ?? []);

  const toggle = (codes: string[], on: boolean) => {
    const next = new Set(chosen);
    for (const code of codes) {
      if (on) next.add(code);
      else next.delete(code);
    }
    set("permissions", [...next].sort().join(","));
  };
  const state = (codes: string[]) => {
    const count = codes.filter((code) => chosen.has(code)).length;
    return { all: codes.length > 0 && count === codes.length, some: count > 0 };
  };

  return (
    <fieldset disabled={locked} className="flex min-w-0 flex-col gap-4">
      <legend className="mb-1 flex w-full items-baseline justify-between gap-3">
        <span className="text-base font-bold">{t("Permissions")}</span>
        <span className="text-sm text-ink-soft tabular-nums">
          {chosen.size} / {catalogue.data?.length ?? 0}
        </span>
      </legend>
      {locked ? (
        <p className="rounded-lg bg-surface-muted px-3.5 py-2.5 text-sm text-ink-soft">
          This is a system role. It always has every permission and can&apos;t be changed.
        </p>
      ) : null}

      {!catalogue.data ? <Loading label={t("Loading…")} /> : null}
      {modules.map(({ module, rows }) => {
        const moduleCodes = rows.flatMap((row) => [...row.byVerb.values()].map((p) => p.code));
        const moduleState = state(moduleCodes);
        const moduleName = t(MODULE_NAMES[module] ?? module);
        return (
          <section key={module} className="overflow-hidden rounded-xl border border-line">
            <table className="w-full table-fixed text-sm">
              <colgroup>
                <col />
                {VERBS.map(([verb]) => (
                  <col key={verb} className="w-[4.5rem]" />
                ))}
              </colgroup>
              <thead className="border-b border-line bg-surface-muted/60">
                <tr>
                  <th scope="col" className="px-4 py-2.5 text-start">
                    <label className="flex items-center gap-2.5 font-semibold">
                      <Tick
                        label={`${moduleName}: all`}
                        checked={moduleState.all}
                        partial={moduleState.some}
                        onChange={(event) => toggle(moduleCodes, event.target.checked)}
                      />
                      <span className="truncate">{moduleName}</span>
                    </label>
                  </th>
                  {VERBS.map(([verb, title]) => (
                    <th
                      key={verb}
                      scope="col"
                      className="px-1 py-2.5 text-center text-xs font-medium tracking-wide text-ink-soft uppercase"
                    >
                      {t(title)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((row) => {
                  const rowCodes = [...row.byVerb.values()].map((p) => p.code);
                  const rowState = state(rowCodes);
                  const extras = [...row.byVerb.entries()].filter(
                    ([verb]) => !VERBS.some(([known]) => known === verb),
                  );
                  return (
                    <tr key={row.key} className="transition-colors hover:bg-surface-muted/50">
                      <th scope="row" className="px-4 py-2.5 text-start font-normal">
                        <label className="flex min-w-0 items-center gap-2.5">
                          <Tick
                            label={`${row.label}: all`}
                            checked={rowState.all}
                            partial={rowState.some}
                            onChange={(event) => toggle(rowCodes, event.target.checked)}
                          />
                          <span className="min-w-0">
                            <span className="block truncate">{row.label}</span>
                            {extras.length > 0 ? (
                              <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                                {extras.map(([verb, permission]) => (
                                  <label
                                    key={verb}
                                    className="flex items-center gap-1.5 text-xs text-ink-soft"
                                  >
                                    <Tick
                                      label={permission.name}
                                      checked={chosen.has(permission.code)}
                                      onChange={(event) =>
                                        toggle([permission.code], event.target.checked)
                                      }
                                    />
                                    {verb}
                                  </label>
                                ))}
                              </span>
                            ) : null}
                          </span>
                        </label>
                      </th>
                      {VERBS.map(([verb]) => {
                        const permission = row.byVerb.get(verb);
                        return (
                          <td key={verb} className="px-1 py-2.5 text-center align-middle">
                            {permission ? (
                              <Tick
                                label={permission.name}
                                checked={chosen.has(permission.code)}
                                onChange={(event) =>
                                  toggle([permission.code], event.target.checked)
                                }
                              />
                            ) : (
                              <span aria-hidden className="text-ink-faint">
                                —
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        );
      })}
    </fieldset>
  );
}

export default function RolesPage() {
  const { name } = useWorkspace();

  return (
    <ResourcePage<Role>
      title="Roles and permissions"
      description="A role is a job, such as Cashier, Salesperson or Accountant. Choose what it can do, then give it to people under User list."
      endpoint="/access/roles"
      permission="access.role"
      noun="role"
      wide
      columns={[
        { label: "Name", render: (row) => <span className="font-medium">{name(row)}</span> },
        { label: "Code", render: (row) => <span className="font-mono text-xs">{row.code}</span> },
        {
          label: "Permissions",
          render: (row) => <span className="tabular-nums">{row.permissions.length}</span>,
        },
        {
          label: "Status",
          render: (row) => (
            <span className="flex gap-1.5">
              <ActiveBadge active={row.is_active} />
              {row.is_system ? <Badge>System</Badge> : null}
            </span>
          ),
        },
      ]}
      fields={[
        { name: "name", label: "Name", required: true },
        { name: "name_ar", label: "Name (Arabic)" },
        { name: "is_active", label: "Active", type: "checkbox" },
        { name: "description", label: "Description", type: "textarea" },
      ]}
      initial={(row) => ({
        name: row?.name ?? "",
        name_ar: row?.name_ar ?? "",
        is_active: row?.is_active ?? true,
        description: row?.description ?? "",
        permissions: (row?.permissions ?? []).join(","),
        is_system: row?.is_system ?? false,
      })}
      readOnly={(row) => (row.is_system ? "This is a built-in role. It always has every permission and can't be changed." : null)}
      extraForm={(values, set) => (
        <AccessEditor values={values} set={set} locked={Boolean(values.is_system)} />
      )}
      toPayload={(values) => ({
        permissions: String(values.permissions ?? "").split(",").filter(Boolean),
      })}
    />
  );
}
