import Image from 'next/image';
import { DynamicIcon, iconNames, type IconName } from 'lucide-react/dynamic';

type Props = {
  name: string;
  imageUrl?: string | null;
  iconName?: string | null;
  className?: string;
};

export default function ServiceVisual({ name, imageUrl, iconName, className = '' }: Props) {
  const resolvedIcon = iconNames.includes(iconName as IconName)
    ? (iconName as IconName)
    : 'sparkles';

  if (imageUrl) {
    return (
      <span className={`relative block overflow-hidden bg-surface-muted ${className}`}>
        <Image
          src={imageUrl}
          alt={`Imagen de ${name}`}
          fill
          sizes="160px"
          className="object-cover"
          unoptimized
        />
      </span>
    );
  }

  return (
    <span
      className={`grid place-items-center bg-accent-soft text-accent ${className}`}
      aria-hidden="true"
    >
      <DynamicIcon name={resolvedIcon} className="h-1/2 w-1/2" strokeWidth={1.8} />
    </span>
  );
}
