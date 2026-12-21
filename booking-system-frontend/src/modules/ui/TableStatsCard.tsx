import type { ReactNode } from 'react';
import { Activity, type LucideIcon } from 'lucide-react';

export interface TableStatsCardProps {
  label: string;
  value: ReactNode;
  icon?: LucideIcon;
  iconToneClass?: string;
  hint?: ReactNode;
  delta?: ReactNode;
}

export default function TableStatsCard({
  label,
  value,
  icon: Icon = Activity,
  iconToneClass = 'bg-accent/10 text-accent',
  hint,
  delta,
}: TableStatsCardProps): ReactNode {
  return (
    <div className="min-w-0 rounded-2xl border border-card-border bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium uppercase tracking-[0.08em] text-muted">{label}</p>
        <span
          className={
            'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ' + iconToneClass
          }
        >
          <Icon aria-hidden="true" className="h-4 w-4" />
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-baseline gap-2">
        <p className="break-words text-xl font-semibold tabular-nums text-fg-strong">{value}</p>
        {delta}
      </div>
      {hint && <p className="mt-2 text-xs text-muted">{hint}</p>}
    </div>
  );
}
