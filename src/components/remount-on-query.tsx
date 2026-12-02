"use client";

import { useSearchParams } from "next/navigation";
import { Fragment, type ReactNode } from "react";

/**
 * Following a link to the same page with a different query (?view=mine, ?account=…) keeps the
 * page mounted, so state it took from the address would stay as it was until a refresh. This
 * renders its children afresh whenever one of the named query values changes.
 */
export function RemountOnQuery({ keys, children }: { keys: string[]; children: ReactNode }) {
  const params = useSearchParams();
  return <Fragment key={keys.map((key) => params.get(key) ?? "").join("|")}>{children}</Fragment>;
}
