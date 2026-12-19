"use client";

import { TillScreen } from "@/components/pos-till";

export default function TillPage() {
  // Header and the sheet's padding take 9.25rem of the window; the rest is the till.
  return <TillScreen offset="9.25rem" fullScreenHref="/till" />;
}
