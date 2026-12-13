"use client";

import { LayoutGrid, PanelLeft } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { type MouseEvent, type ReactNode, useEffect, useState } from "react";

import { AccountMenu, WorkspaceChip } from "@/components/app-shell";
import { Brand } from "@/components/brand";
import { Sidebar } from "@/components/sidebar";
import { ButtonLink, Loading } from "@/components/ui";
import { useMe } from "@/lib/hooks";
import type { Locale } from "@/lib/i18n";
import { useWorkspace, WorkspaceProvider } from "@/lib/workspace";

/** Areas that make "Back office" worth showing: anything beyond selling at the till. */
const BACK_OFFICE = ["sales.invoice.view", "inventory.stock.view", "accounting.report.view", "pos.register.view", "reports.dashboard.view"];

/** On the POS domain (pos.…) the back-office pages live on the same host without "pos.". */
function toBackOffice(event: MouseEvent, path: string) {
  const { protocol, host } = window.location;
  if (!host.startsWith("pos.")) return;
  event.preventDefault();
  window.location.assign(new URL(path, `${protocol}//${host.slice(4)}`).toString());
}

/** The back-office menu sliding in over the till, so other pages are one click away. */
function MenuDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname();
  const { t } = useWorkspace();
  useEffect(() => {
    if (!open) return;
    const key = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open, onClose]);
  return (
    <>
      <aside
        inert={open ? undefined : true}
        aria-label={t("Menu")}
        onClickCapture={(event) => {
          const link = (event.target as HTMLElement).closest("a");
          const href = link?.getAttribute("href");
          if (href?.startsWith("/")) toBackOffice(event, href);
        }}
        className={`fixed top-16 bottom-0 start-0 z-50 w-64 border-e border-line bg-canvas shadow-xl transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${open ? "" : "-translate-x-full rtl:translate-x-full"}`}
      >
        <Sidebar pathname={pathname} onNavigate={onClose} />
      </aside>
      {open ? <button type="button" aria-label={t("Close menu")} onClick={onClose} className="fixed inset-0 top-16 z-[49] bg-black/30" /> : null}
    </>
  );
}

function Bar() {
  const { canSee, t } = useWorkspace();
  const backOffice = BACK_OFFICE.some((code) => canSee(code));
  const [menu, setMenu] = useState(false);
  return (
    <header className="sticky top-0 z-40 flex h-16 items-center gap-3 border-b border-line bg-surface px-4 sm:px-6">
      <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-accent" />
      <span className="flex shrink-0 items-center gap-2.5 text-ink">
        <Brand large />
        <span className="hidden rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold tracking-wide text-white uppercase sm:inline">POS</span>
      </span>
      <span className="flex-1" />
      {backOffice ? (
        <button
          type="button"
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
          className="inline-flex h-9 items-center gap-2 rounded-full px-3 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
        >
          <PanelLeft aria-hidden className="size-4 rtl:-scale-x-100" />
          <span className="hidden sm:inline">{t("Menu")}</span>
        </button>
      ) : null}
      {backOffice ? <MenuDrawer open={menu} onClose={() => setMenu(false)} /> : null}
      {backOffice ? (
        <ButtonLink
          href="/overview"
          variant="ghost"
          className="h-9"
          title={t("Back office")}
          aria-label={t("Back office")}
          onClick={(event) => toBackOffice(event, "/overview")}
        >
          <LayoutGrid aria-hidden className="size-4" />
          <span className="hidden lg:inline">{t("Back office")}</span>
        </ButtonLink>
      ) : null}
      <WorkspaceChip />
      <AccountMenu />
    </header>
  );
}

/**
 * The stand-alone POS website: no rail and no area menus, just the till under a slim bar. Served at
 * /till, and at the root of the POS domain (pos.…) through the proxy.
 */
export function TillShell({ locale, children }: { locale: Locale; children: ReactNode }) {
  const router = useRouter();
  const { data: me, error, isLoading } = useMe();

  useEffect(() => {
    if (error?.status === 401) router.replace("/login");
  }, [error, router]);

  if (isLoading || !me) {
    if (error && error.status !== 401) return <Loading label="Can't load your account. Refresh to try again." />;
    return <Loading />;
  }
  if (me.companies.length === 0) {
    return <Loading label="Your account has no company access yet. Ask an administrator to assign you a role." />;
  }
  return (
    <WorkspaceProvider me={me} locale={locale}>
      <div className="min-h-dvh bg-canvas">
        <Bar />
        <main className="px-4 py-4 sm:px-6">{children}</main>
      </div>
    </WorkspaceProvider>
  );
}
