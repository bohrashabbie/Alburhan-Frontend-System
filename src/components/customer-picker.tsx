"use client";

import { PhoneOff, Search, UserPlus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { PhoneField } from "@/components/phone-field";
import { Button, TextField } from "@/components/ui";
import { api, withQuery } from "@/lib/api";
import { useAction, useResource } from "@/lib/hooks";
import type { Customer, Page } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

export const phoneOf = (customer: Pick<Customer, "mobile" | "phone">) => customer.mobile || customer.phone || "";

/** Shown wherever a customer has no phone number yet: every customer needs one. */
export function NoPhone({ className = "" }: { className?: string }) {
  const { t } = useWorkspace();
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-md bg-danger-soft px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-danger ${className}`}>
      <PhoneOff aria-hidden className="size-3" />
      {t("No phone")}
    </span>
  );
}

/** The customer's phone number, or the "No phone" warning. */
export function CustomerPhone({ customer }: { customer: Pick<Customer, "mobile" | "phone"> }) {
  const phone = phoneOf(customer);
  return phone ? <span className="tabular-nums" dir="ltr">{phone}</span> : <NoPhone />;
}

/** Search the current company's customers by name or phone and pick one, or add a new one
 * (name and phone) without leaving the form. */
export function CustomerPicker({
  label,
  value,
  onChange,
  error,
  disabled,
  allowAdd = true,
}: {
  /** False where the screen has its own "add customer" (the till). */
  allowAdd?: boolean;
  label: string;
  value: Customer | null;
  onChange: (customer: Customer | null) => void;
  error?: string;
  disabled?: boolean;
}) {
  const { company, can, name, t } = useWorkspace();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const term = query.trim();
  const results = useResource<Page<Customer>>(
    open ? withQuery("/partners/customers", { company: company.id, search: term, is_active: "true", page_size: 8 }) : null,
  );
  const canAdd = allowAdd && can("partners.customer.create");

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", outside);
    return () => document.removeEventListener("mousedown", outside);
  }, [open]);

  const pick = (customer: Customer) => {
    onChange(customer);
    setQuery("");
    setOpen(false);
    setAdding(false);
  };

  if (adding) {
    // What was typed in the search box starts the new customer: digits are the phone, words the name.
    const typedPhone = /^[+\d\s-]{5,}$/.test(term);
    return (
      <NewCustomer
        label={label}
        initialName={typedPhone ? "" : term}
        initialPhone={typedPhone ? term.replace(/\s+/g, "") : ""}
        onCancel={() => setAdding(false)}
        onCreated={pick}
      />
    );
  }

  return (
    <div ref={box} className="relative flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      {value ? (
        <div className="flex h-10 items-center justify-between gap-2 rounded-lg border border-line-strong bg-surface px-3 text-sm">
          <span className="min-w-0 truncate">
            <span className="font-medium">{name(value)}</span>
            {phoneOf(value) ? <span className="ms-2 text-xs text-ink-soft tabular-nums" dir="ltr">{phoneOf(value)}</span> : <NoPhone className="ms-2" />}
          </span>
          {!disabled ? (
            <button type="button" aria-label={t("Clear")} onClick={() => onChange(null)} className="rounded-md p-0.5 text-ink-soft hover:bg-surface-muted">
              <X aria-hidden className="size-4" />
            </button>
          ) : null}
        </div>
      ) : (
        <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-ink-faint" />
          <input
            id={id}
            type="search"
            autoComplete="off"
            disabled={disabled}
            placeholder={t("Name or phone number")}
            value={query}
            aria-invalid={Boolean(error)}
            onFocus={() => setOpen(true)}
            onChange={(event) => {
              setQuery(event.target.value);
              setOpen(true);
            }}
            className="h-10 w-full rounded-lg border border-line-strong bg-surface ps-9 pe-3 text-sm placeholder:text-ink-faint aria-invalid:border-danger disabled:bg-surface-muted"
          />
        </div>
        {canAdd && !disabled ? (
          <button type="button" onClick={() => { setAdding(true); setOpen(false); }} className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-accent-soft px-3 text-sm font-semibold text-link transition-colors hover:bg-accent hover:text-on-accent">
            <UserPlus aria-hidden className="size-4" />
            {t("New customer")}
          </button>
        ) : null}
        </div>
      )}
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      {open && !value ? (
        <ul role="listbox" className="absolute top-[4.25rem] z-30 max-h-80 w-full overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-lg">
          {!results.data ? (
            <li className="px-3 py-2 text-sm text-ink-soft">{t("Loading…")}</li>
          ) : results.data.results.length === 0 ? (
            <li className="px-3 py-2 text-sm text-ink-soft">{t("No customers found.")}</li>
          ) : (
            results.data.results.map((customer) => (
              <li key={customer.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  onClick={() => pick(customer)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-start text-sm hover:bg-surface-muted"
                >
                  <span className="min-w-0 truncate font-medium">{name(customer)}</span>
                  {phoneOf(customer) ? <span className="shrink-0 text-xs text-ink-soft tabular-nums" dir="ltr">{phoneOf(customer)}</span> : <NoPhone />}
                </button>
              </li>
            ))
          )}
          {canAdd ? (
            <li className="mt-1 border-t border-line pt-1">
              <button type="button" onClick={() => { setAdding(true); setOpen(false); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-start text-sm font-medium text-link hover:bg-surface-muted">
                <UserPlus aria-hidden className="size-4" />
                {t("New customer")}
                {term ? <span className="truncate text-ink-soft">“{term}”</span> : null}
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}

/** Name and phone are enough to sell or quote; the rest can be filled in under Customers. */
function NewCustomer({ label, initialName, initialPhone, onCancel, onCreated }: { label: string; initialName: string; initialPhone: string; onCancel: () => void; onCreated: (customer: Customer) => void }) {
  const { company, t } = useWorkspace();
  const [customerName, setCustomerName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const action = useAction();
  const save = () =>
    action.run(async () => {
      const created = await api.post<Customer>("/partners/customers", { company: company.id, name: customerName.trim(), mobile: phone, customer_type: "individual" });
      onCreated(created);
    });
  return (
    <div
      className="flex flex-col gap-3 rounded-xl border border-line bg-surface-muted/40 p-3"
      onKeyDown={(event) => {
        // Enter adds the customer instead of submitting the quotation or invoice around it.
        if (event.key !== "Enter" || (event.target as HTMLElement).tagName === "BUTTON") return;
        event.preventDefault();
        if (customerName.trim() && phone) void save();
      }}
    >
      <p className="text-sm font-medium">{label} · {t("New customer")}</p>
      <TextField label={t("Name")} autoFocus required value={customerName} onChange={(e) => setCustomerName(e.target.value)} error={action.field("name")} />
      <PhoneField label={t("Phone")} required value={phone} onChange={setPhone} error={action.field("mobile")} />
      {action.error && !action.field("name") && !action.field("mobile") ? <p className="text-sm text-danger">{action.error.message}</p> : null}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>{t("Cancel")}</Button>
        {/* Not a submit button: the picker often sits inside another form. */}
        <Button pending={action.pending} disabled={!customerName.trim() || !phone} onClick={save}>{t("Add customer")}</Button>
      </div>
    </div>
  );
}
