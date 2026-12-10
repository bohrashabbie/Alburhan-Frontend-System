"use client";

import { Bell, Check, Flame, Megaphone } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useProductMovement } from "@/components/product-movement";
import { Button, ErrorBanner, Modal, SelectField, TextAreaField, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { useAction, useResource } from "@/lib/hooks";
import type { Announcement } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

type Reminder = { id: number; sender_name: string; recipient_name: string; message: string; remind_on: string | null; created_at: string };

/**
 * The bell in the top bar: notes colleagues sent you (tick one off when it is dealt with), and a
 * form to send one, optionally to show from a later day.
 */
export function Reminders() {
  const { locale, can, t } = useWorkspace();
  const movement = useProductMovement(30, 5, can("reports.dashboard.view"));
  const running = (movement.data?.alerts ?? []).filter((row) => !row.asked);
  const inbox = useResource<Reminder[]>("/reminders");
  const [open, setOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  const colleagues = useResource<{ id: number; name: string }[]>(open && writing ? "/reminders/colleagues" : null);
  const [to, setTo] = useState("");
  const [message, setMessage] = useState("");
  const [day, setDay] = useState("");
  const action = useAction();
  const notices = useResource<Announcement[]>("/hr/announcements/inbox");
  const count = (inbox.data?.length ?? 0) + (notices.data?.length ?? 0) + running.length;
  const when = new Intl.DateTimeFormat(locale === "ar" ? "ar-KW-u-nu-latn" : "en-GB", { dateStyle: "medium", timeStyle: "short" });

  const done = (id: number) => action.run(async () => { await api.post(`/reminders/${id}/done/`); await inbox.mutate(); });
  const seen = (id: number) => action.run(async () => { await api.post(`/hr/announcements/${id}/read/`); await notices.mutate(); });
  const send = () =>
    action.run(async () => {
      await api.post("/reminders/", { recipient: Number(to), message, remind_on: day || null });
      setMessage(""); setDay(""); setTo(""); setWriting(false);
    });

  return (
    <>
      <button
        type="button"
        aria-label={`${t("Notifications")}${count ? ` (${count})` : ""}`}
        title={t("Notifications")}
        onClick={() => setOpen(true)}
        className="relative inline-flex size-10 items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-muted"
      >
        <Bell aria-hidden className="size-5" strokeWidth={1.75} />
        {count ? <span className="absolute end-1 top-1 flex min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[11px] leading-[18px] font-semibold text-white">{count > 9 ? "9+" : count}</span> : null}
      </button>
      <Modal open={open} onClose={() => { setOpen(false); setWriting(false); action.clear(); }} title={t(writing ? "Send notification" : "Notifications")}>
        <ErrorBanner error={action.error} />
        {writing ? (
          <div className="flex flex-col gap-4">
            <SelectField label={t("To")} value={to} onChange={(e) => setTo(e.target.value)} error={action.field("recipient")}>
              <option value="">—</option>
              {(colleagues.data ?? []).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
            </SelectField>
            <TextAreaField label={t("Message")} value={message} onChange={(e) => setMessage(e.target.value)} error={action.field("message")} />
            <TextField label={t("Reminder date")} type="date" value={day} onChange={(e) => setDay(e.target.value)} hint="Empty = they see it straight away." />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setWriting(false)}>{t("Back")}</Button>
              <Button disabled={!to || !message.trim()} pending={action.pending} onClick={send}>{t("Send")}</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {running.length ? (
              <div className="rounded-xl border border-warning/30 bg-warning-soft p-3">
                <p className="flex items-center gap-2 font-semibold text-warning"><Flame aria-hidden className="size-4" />{t("Selling fast and running out")}</p>
                <ul className="mt-2 flex flex-col gap-1.5 text-sm">
                  {running.map((row) => (
                    <li key={row.product} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate font-medium">{row.name}</span>
                      <span className="shrink-0 text-xs text-ink-soft">{t("Sold")} {row.sold} · {t("In stock")} {row.stock}</span>
                    </li>
                  ))}
                </ul>
                <Link href="/reports/product-movement" onClick={() => setOpen(false)} className="mt-2 inline-block text-sm font-semibold text-link hover:underline">{t("Open and reorder")}</Link>
              </div>
            ) : null}
            {notices.data?.length ? (
              <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto">
                {notices.data.map((item) => (
                  <li key={item.id} className="flex items-start gap-3 rounded-xl border border-link/30 bg-link/5 p-3">
                    <Megaphone aria-hidden className="mt-0.5 size-4 shrink-0 text-link" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{item.title}</span>
                      <span className="mt-0.5 block text-[15px] whitespace-pre-wrap">{item.body}</span>
                      <span className="mt-1 block text-xs text-ink-soft">{t("Announcement")} · {item.sender_name} · {when.format(new Date(item.created_at))}</span>
                    </span>
                    <Button variant="secondary" className="!h-8 !px-3 !text-xs" pending={action.pending} onClick={() => seen(item.id)}><Check aria-hidden className="size-4" />{t("Got it")}</Button>
                  </li>
                ))}
              </ul>
            ) : null}
            {count === 0 ? <p className="py-4 text-center text-sm text-ink-soft">{t("Nothing waiting for you.")}</p> : !inbox.data?.length ? null : (
              <ul className="max-h-80 divide-y divide-line overflow-y-auto">
                {(inbox.data ?? []).map((item) => (
                  <li key={item.id} className="flex items-start gap-3 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] whitespace-pre-wrap">{item.message}</span>
                      <span className="mt-0.5 block text-xs text-ink-soft">{item.sender_name} · {when.format(new Date(item.created_at))}</span>
                    </span>
                    <Button variant="secondary" className="!h-8 !px-3 !text-xs" pending={action.pending} onClick={() => done(item.id)}><Check aria-hidden className="size-4" />{t("Done")}</Button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex justify-end"><Button onClick={() => setWriting(true)}>{t("Send notification")}</Button></div>
          </div>
        )}
      </Modal>
    </>
  );
}
