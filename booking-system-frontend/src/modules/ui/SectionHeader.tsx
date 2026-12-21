import type { LucideIcon } from 'lucide-react';
import PageHeader from './PageHeader';
import TableStatsCard, { type TableStatsCardProps } from './TableStatsCard';

interface SectionHeaderProps {
  headerTitle: string;
  headerDescription: string;
  icon: LucideIcon;
  stats: TableStatsCardProps[];
}

export default function SectionHeader({
  headerTitle,
  headerDescription,
  icon,
  stats,
}: SectionHeaderProps) {
  return (
    <div className="space-y-4">
      <PageHeader title={headerTitle} description={headerDescription} icon={icon} />
      {stats.length > 0 && (
        <div
          className="grid gap-3"
          style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))' }}
        >
          {stats.map((stat) => (
            <TableStatsCard key={stat.label} {...stat} icon={stat.icon ?? icon} />
          ))}
        </div>
      )}
    </div>
  );
}
