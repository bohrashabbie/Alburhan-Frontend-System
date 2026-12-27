import { BrandHero } from "@/components/brand";

/**
 * Sign-in layout: the form on white at the start; at the end the Al-Burhan logo over Kuwait's skyline on
 * black, behind a soft curved edge (mirrored in Arabic).
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-surface lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex min-h-dvh flex-col">{children}</div>

      <aside
        aria-hidden
        className="relative hidden overflow-hidden bg-panel lg:block lg:[border-start-start-radius:9%_100%]"
      >
        <BrandHero />
      </aside>
    </div>
  );
}
