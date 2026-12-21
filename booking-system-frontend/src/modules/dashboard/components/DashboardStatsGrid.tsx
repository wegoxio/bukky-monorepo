import TableStatsCard from '@/modules/ui/TableStatsCard';
import type { DashboardMetric } from '@/types/dashboard.types';
import {
  Activity,
  BadgeCheck,
  Building2,
  CalendarDays,
  DollarSign,
  ShieldUser,
  UserCheck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

type DashboardStatsGridProps = {
  metrics: DashboardMetric[];
};

const METRIC_ICON_BY_KEY: Record<string, LucideIcon> = {
  active_tenants: Building2,
  tenant_admins: ShieldUser,
  bookings_month: CalendarDays,
  bookings_today: CalendarDays,
  revenue_month: DollarSign,
  active_services: BadgeCheck,
  active_employees: UserCheck,
};

export default function DashboardStatsGrid({ metrics }: DashboardStatsGridProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {metrics.map((metric) => {
        const MetricIcon = METRIC_ICON_BY_KEY[metric.key] ?? Activity;
        const deltaColorClass =
          metric.delta && metric.delta.startsWith('-') ? 'text-danger' : 'text-success';

        return (
          <TableStatsCard
            key={metric.label}
            label={metric.label}
            value={metric.value}
            icon={MetricIcon}
            hint={metric.hint}
            delta={
              metric.delta ? <span className={deltaColorClass}>{metric.delta}</span> : undefined
            }
          />
        );
      })}
    </div>
  );
}
