"use client";

import { useId } from "react";

import { KUWAIT_TOWERS, LETTERS, SKYLINE } from "@/components/brand-art";

/** "dark" sits on the black frame and glows; "light" is the deep-gold print of it for white pages;
 * "mono" is solid black, for the thermal receipt printers. */
type Tone = "dark" | "light" | "mono";

const COLOURS: Record<Tone, { letters: [string, string, string]; city: [string, string]; towers: [string, string]; water: string }> = {
  dark: {
    letters: ["#fff1c9", "#f7d595", "#e9b25e"],
    city: ["#ffe7b0", "#c98a32"],
    towers: ["#fff6dc", "#f2be6a"],
    water: "#ffd38a",
  },
  light: {
    letters: ["#d3a24c", "#b07a24", "#8a5a12"],
    city: ["#c4913f", "#87581a"],
    towers: ["#d9a54d", "#9a6618"],
    water: "#b07a24",
  },
  mono: { letters: ["#000", "#000", "#000"], city: ["#000", "#000"], towers: ["#000", "#000"], water: "#000" },
};

/** A gradient id that is safe inside url(#…), whatever form React gives its ids. */
function useGradientId(name: string) {
  return `${name}${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

/** The three letters ABR, drawn as paths (sharp at any size). */
export function AbrLetters({ tone = "dark", className, style }: { tone?: Tone; className?: string; style?: React.CSSProperties }) {
  const id = useGradientId("abr");
  const [top, middle, bottom] = COLOURS[tone].letters;
  return (
    <svg viewBox="-4 -4 356 108" aria-hidden className={className} style={style}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={top} />
          <stop offset="0.55" stopColor={middle} />
          <stop offset="1" stopColor={bottom} />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <rect x="-10" y="-10" width="380" height="110" />
        </clipPath>
      </defs>
      <g fill="none" stroke={`url(#${id})`} strokeWidth="17" strokeLinejoin="round" clipPath={`url(#${id}c)`}>
        {LETTERS.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  );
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

/**
 * The ABR logo for the top bars: the letters over the skyline and, on wider screens, the company's
 * name beside them. `large` is the top-bar size; the small one sits above a form on a phone.
 */
export function Brand({ large = false, tone = "dark", name = true }: { large?: boolean; tone?: Tone; name?: boolean }) {
  const height = large ? 22 : 18;
  const width = (height * 356) / 108;
  const glow = tone === "dark" ? { filter: "drop-shadow(0 0 1.5px rgb(255 184 77 / 0.55))" } : undefined;
  return (
    <span className="inline-flex items-center gap-3" title="Al-Burhan Regional Co.">
      <span className="flex flex-col items-center" style={{ width, gap: large ? 3 : 2 }}>
        <AbrLetters tone={tone} style={{ width, height, ...glow }} />
        <Skyline tone={tone} style={{ width, height: (width * 61) / 360 }} />
      </span>
      {name ? (
        <span
          className={`hidden border-s ps-3 text-[10px] leading-[1.35] font-semibold tracking-[0.32em] uppercase sm:block ${
            tone === "dark" ? "border-[#f3cf8f]/25 text-[#f3cf8f]" : "border-line-strong text-[#8a5a12]"
          }`}
        >
          Al-Burhan
          <br />
          Regional
        </span>
      ) : null}
    </span>
  );
}

/** The logo for paper: the ABR mark beside the company's name in Arabic and English. Everything is
 * sized in em, so `size` (the font size) scales it as one piece. */
export function PrintLogo({ size, tone = "light" }: { size: string; tone?: "light" | "mono" }) {
  return (
    <span dir="ltr" role="img" aria-label="Al-Burhan Regional Co." data-print-logo className="inline-flex items-center whitespace-nowrap" style={{ fontSize: size, gap: "0.7em", color: tone === "mono" ? "#000" : "#8a5a12" }}>
      <span className="flex flex-col" style={{ width: "6em", gap: "0.14em" }}>
        <AbrLetters tone={tone} style={{ width: "6em", height: "1.82em" }} />
        <Skyline tone={tone} style={{ width: "6em", height: "1.02em" }} />
      </span>
      <span className="flex flex-col text-center font-bold" style={{ borderInlineStart: "0.05em solid currentColor", paddingInlineStart: "0.7em", lineHeight: 1.2 }}>
        <span lang="ar" dir="rtl" style={{ fontFamily: "var(--font-arabic)", fontSize: "1.45em" }}>شركة البرهان الإقليمية</span>
        <span style={{ fontSize: "1.05em", letterSpacing: "0.01em" }}>Al-Burhan Regional Co.</span>
      </span>
    </span>
  );
}

/** The full logo on black, as on the brand artwork: the letters, the name and the city on the water. */
export function BrandHero() {
  return (
    <div className="relative flex h-full flex-col items-center justify-center overflow-hidden bg-[#050403] text-center">
      {/* The warm light the city throws up into the night sky. */}
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-3/5 bg-[radial-gradient(60%_55%_at_50%_100%,rgb(214_140_45/0.28),transparent_70%)]" />
      <div className="brand-hero-in relative flex w-full flex-col items-center px-10 pb-[24vh]">
        <AbrLetters className="w-[min(30rem,72%)]" style={{ filter: "drop-shadow(0 0 2px rgb(255 184 77 / 0.6)) drop-shadow(0 0 18px rgb(255 150 40 / 0.22))" }} />
        <p className="mt-6 text-[clamp(0.8rem,1.15vw,1.05rem)] font-semibold tracking-[0.45em] text-[#f3cf8f] uppercase">Al-Burhan Regional</p>
        <p className="mt-3 text-sm text-[#f3cf8f]/55">Lighting the region since 2004.</p>
      </div>
      <Skyline windows reflection className="brand-city absolute inset-x-0 bottom-0 w-full" />
    </div>
  );
}
