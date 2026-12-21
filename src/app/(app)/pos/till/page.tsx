"use client";

import { TillScreen } from "@/components/pos-till";

export default function TillPage() {
  // The slim top bar and a thin edge take 4rem of the window; the rest is the till.
  return <TillScreen offset="4rem" fullScreenHref="/till" />;
}
