"use client";

import { initials } from "@/lib/format";

/** A round profile photo, or the person's initials on a soft maroon disc when there is none. */
export function UserAvatar({ url, name, size = "size-9", text = "text-sm", ring = true }: { url?: string | null; name: string; size?: string; text?: string; ring?: boolean }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- signed S3 link, changes per request
    <img src={url} alt="" className={`${size} shrink-0 rounded-full object-cover ${ring ? "border-2 border-accent/20" : ""}`} />
  ) : (
    <span aria-hidden className={`flex ${size} shrink-0 items-center justify-center rounded-full bg-accent-soft font-semibold text-accent ${text} ${ring ? "border-2 border-accent/20" : ""}`}>
      {initials(name)}
    </span>
  );
}
