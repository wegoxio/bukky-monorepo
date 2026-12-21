import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

interface PageHeaderProps {
  title: ReactNode;
  description: ReactNode;
  icon: LucideIcon;
  actions?: ReactNode;
  children?: ReactNode;
  badges?: ReactNode;
  'data-tour'?: string;
}

/** Shared page-level heading for administrative workspaces. */
export default function PageHeader({
  title,
  description,
  icon: Icon,
  actions,
  children,
  badges,
  'data-tour': tour,
}: PageHeaderProps) {
  return (
    <header
      data-tour={tour}
      className="rounded-[28px] border border-card-border bg-gradient-to-br from-surface-warm to-surface-soft p-5 shadow-theme-soft sm:p-6"
    >
      <div className="flex min-w-0 flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3">
            <Icon aria-hidden="true" className="h-7 w-7 shrink-0 text-accent sm:h-8 sm:w-8" />
            <h1 className="min-w-0 break-words text-2xl font-semibold tracking-[-0.03em] text-fg-strong sm:text-3xl">
              {title}
            </h1>
          </div>
          <div className="mt-2 max-w-3xl text-sm leading-6 text-muted">{description}</div>
          {badges && <div className="mt-3 flex flex-wrap gap-2">{badges}</div>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children && <div className="mt-5 min-w-0">{children}</div>}
    </header>
  );
}
