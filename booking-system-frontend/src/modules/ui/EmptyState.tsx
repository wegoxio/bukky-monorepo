import type { LucideIcon } from 'lucide-react';
import { Inbox } from 'lucide-react';
import type { ReactNode } from 'react';

type EmptyStateProps = {
  title: string;
  description: string;
  icon?: LucideIcon;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
};

export default function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  action,
  compact = false,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={`grid place-items-center rounded-[24px] border border-dashed border-border bg-surface-soft/45 px-6 text-center ${compact ? 'min-h-40 py-7' : 'min-h-52 py-10'} ${className}`}
    >
      <div className="max-w-md">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-card-border bg-surface text-accent shadow-theme-row">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <h3 className="mt-4 text-base font-semibold text-fg-strong">{title}</h3>
        <p className="mt-1.5 text-sm leading-6 text-muted">{description}</p>
        {action ? <div className="mt-5">{action}</div> : null}
      </div>
    </div>
  );
}
