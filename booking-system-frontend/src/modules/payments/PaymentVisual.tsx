import Image from 'next/image';
import { Banknote, Landmark, Wallet, Smartphone, ShieldCheck, CreditCard } from 'lucide-react';
const icons = { Banknote, Landmark, Wallet, Smartphone, ShieldCheck, CreditCard };
export default function PaymentVisual({
  image_url,
  icon_name,
}: {
  image_url?: string | null;
  icon_name?: string;
}) {
  const Icon = icons[icon_name as keyof typeof icons] ?? Wallet;
  return (
    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-purple-100 text-purple-600">
      {image_url ? (
        <Image
          unoptimized
          src={image_url}
          alt=""
          width={40}
          height={40}
          className="h-10 w-10 object-contain"
        />
      ) : (
        <Icon size={22} aria-hidden />
      )}
    </span>
  );
}
