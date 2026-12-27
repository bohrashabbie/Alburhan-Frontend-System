"use client";

import { useId } from "react";

import { KUWAIT_TOWERS, SKYLINE } from "@/components/brand-art";

/** "dark" sits on the wine frame and glows; "light" is the deep-gold print of it for white pages. */
type Tone = "dark" | "light";

const COLOURS: Record<Tone, { city: [string, string]; towers: [string, string]; water: string }> = {
  dark: {
    city: ["#ffe7b0", "#c98a32"],
    towers: ["#fff6dc", "#f2be6a"],
    water: "#ffd38a",
  },
  light: {
    city: ["#c4913f", "#87581a"],
    towers: ["#d9a54d", "#9a6618"],
    water: "#b07a24",
  },
};

/** A gradient id that is safe inside url(#…), whatever form React gives its ids. */
function useGradientId(name: string) {
  return `${name}${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

/**
 * Kuwait's skyline on the water: Kuwait Towers at the start, Liberation Tower and Al Hamra at the end.
 * `windows` adds the lit windows and `reflection` the city mirrored in the sea; both are for large sizes.
 */
export function Skyline({
  tone = "dark",
  windows = false,
  reflection = false,
  className,
  style,
}: {
  tone?: Tone;
  windows?: boolean;
  reflection?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const id = useGradientId("sky");
  const colours = COLOURS[tone];
  return (
    <svg viewBox={`0 0 360 ${reflection ? 96 : 61}`} aria-hidden className={className} style={style} preserveAspectRatio="xMidYMax meet">
      <defs>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={colours.city[0]} />
          <stop offset="1" stopColor={colours.city[1]} />
        </linearGradient>
        <linearGradient id={`${id}k`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={colours.towers[0]} />
          <stop offset="1" stopColor={colours.towers[1]} />
        </linearGradient>
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.35" stopColor={colours.city[1]} stopOpacity="0" />
          <stop offset="1" stopColor={colours.city[1]} stopOpacity="0.5" />
        </linearGradient>
        <pattern id={`${id}w`} width="2.2" height="2.6" patternUnits="userSpaceOnUse">
          <rect width="0.7" height="1" x="0.75" y="0.8" fill="#5a3a10" opacity="0.32" />
        </pattern>
      </defs>
      {reflection ? (
        <g transform="translate(0 122) scale(1 -1)">
          <path d={SKYLINE + KUWAIT_TOWERS} fill={`url(#${id}r)`} />
        </g>
      ) : null}
      <path d={SKYLINE} fill={`url(#${id}b)`} />
      {windows ? <path d={SKYLINE} fill={`url(#${id}w)`} /> : null}
      <path d={KUWAIT_TOWERS} fill={`url(#${id}k)`} />
      <rect x="0" y="60" width="360" height="1" fill={colours.water} />
    </svg>
  );
}

/** The company's logo: the round "B" with its name in Arabic and English, the same file as on the
 * prints. It is dark maroon, so on the wine frame it stands on a white plate. */
const LOGO = "/letterhead/al-burhan.png";
const MARK = "/letterhead/al-burhan-mark.png";
const NAME = "Al-Burhan Regional Co.";

/** The logo for the top bars and above the forms. In the wine bars a phone shows only the round "B". */
export function Brand({ large = false, tone = "dark" }: { large?: boolean; tone?: Tone }) {
  if (tone === "light") {
    // eslint-disable-next-line @next/next/no-img-element -- a small static file
    return <img src={LOGO} alt={NAME} width={883} height={192} className={`block w-auto ${large ? "h-12" : "h-10"}`} />;
  }
  return (
    <span title={NAME} className="inline-flex items-center rounded-lg bg-white px-1 py-0.5 sm:px-2 sm:py-1">
      {/* eslint-disable-next-line @next/next/no-img-element -- a small static file */}
      <img src={MARK} alt={NAME} width={192} height={192} className="block size-8 sm:hidden" />
      {/* eslint-disable-next-line @next/next/no-img-element -- a small static file */}
      <img src={LOGO} alt={NAME} width={883} height={192} className={`hidden w-auto sm:block ${large ? "h-7" : "h-6"}`} />
    </span>
  );
}

/** The sign-in artwork: the logo on a white plate over the city on the water, at night. */
export function BrandHero() {
  return (
    <div className="relative flex h-full flex-col items-center justify-center overflow-hidden bg-[linear-gradient(180deg,#5b1418_0%,#3a0a0e_60%,#260507_100%)] text-center">
      {/* The warm light the city throws up into the night sky. */}
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-3/5 bg-[radial-gradient(60%_55%_at_50%_100%,rgb(224_120_60/0.32),transparent_70%)]" />
      <div className="brand-hero-in relative flex w-full flex-col items-center px-10 pb-[24vh]">
        <span className="w-[min(30rem,86%)] rounded-2xl bg-white px-7 py-6 shadow-[0_0_60px_rgb(255_170_70/0.18)]">
          {/* eslint-disable-next-line @next/next/no-img-element -- a small static file */}
          <img src={LOGO} alt={NAME} width={883} height={192} className="block h-auto w-full" />
        </span>
        <p className="mt-6 text-sm text-[#f3cf8f]/70">Lighting the region since 2004.</p>
      </div>
      <Skyline windows reflection className="brand-city absolute inset-x-0 bottom-0 w-full" />
    </div>
  );
}
