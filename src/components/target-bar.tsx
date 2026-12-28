/** How much of a sales target is reached, as a bar with its percentage. */
export function TargetBar({ percent }: { percent: number }) {
  return (
    <span className="flex items-center gap-3">
      <span className="h-2 flex-1 rounded-full bg-surface-muted"><span className="block h-2 rounded-full" style={{ width: `${Math.min(percent, 100)}%`, backgroundColor: percent >= 100 ? "var(--success)" : "var(--accent)" }} /></span>
      <span className="w-14 text-end text-xs font-medium tabular-nums">{percent}%</span>
    </span>
  );
}
