"use client";

import { AreaLayout } from "@/components/section-layout";
import { EmptyState } from "@/components/ui";
import { useWorkspace } from "@/lib/workspace";

/** Settings belong to the administrator: a shop login is not shown them, even by a typed address. */
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const { isAdmin, t } = useWorkspace();
  if (!isAdmin) return <EmptyState title={t("Settings are for the administrator")} description={t("Ask the administrator if something here needs changing.")} />;
  return <AreaLayout area="settings">{children}</AreaLayout>;
}
