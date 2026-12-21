import {
  Building2,
  CalendarClock,
  ChartNoAxesCombined,
  LayoutDashboard,
  ReceiptText,
  Settings,
  Users,
  BriefcaseBusiness,
  CreditCard,
} from 'lucide-react';
import type { DashboardNavItem } from '@/modules/layout/components/DashboardSidebar';
import type { User } from '@/types/user.types';

type Role = User['role'];

const superAdminItems: DashboardNavItem[] = [
  { href: '/dashboard', label: 'Panel', icon: LayoutDashboard },
  { href: '/reports', label: 'Reportes', icon: ChartNoAxesCombined },
  { href: '/tenants', label: 'Negocios', icon: Building2 },
  { href: '/bookings', label: 'Citas', icon: CalendarClock },
  { href: '/users', label: 'Admins de negocio', icon: Users },
  { href: '/audit-logs', label: 'Logs', icon: ReceiptText },
  { href: '/billing', label: 'Planes', icon: CreditCard },
  { href: '/settings', label: 'Configuración', icon: Settings },
];

const tenantAdminItems: DashboardNavItem[] = [
  { href: '/dashboard', label: 'Panel', icon: LayoutDashboard },
  { href: '/reports', label: 'Reportes', icon: ChartNoAxesCombined },
  { href: '/payment-methods', label: 'Métodos de pago', icon: CreditCard },
  { href: '/services', label: 'Servicios', icon: BriefcaseBusiness },
  { href: '/locations', label: 'Sucursales', icon: Building2 },
  { href: '/employees', label: 'Empleados', icon: Users },
  { href: '/bookings', label: 'Citas', icon: CalendarClock },
  { href: '/customers', label: 'Clientes', icon: Users },
  { href: '/audit-logs', label: 'Logs', icon: ReceiptText },
  { href: '/billing', label: 'Plan y facturación', icon: CreditCard },
  { href: '/settings', label: 'Configuración', icon: Settings },
];

const allowedPathsByRole: Record<Role, string[]> = {
  SUPER_ADMIN: [
    '/dashboard',
    '/profile',
    '/reports',
    '/tenants',
    '/bookings',
    '/users',
    '/audit-logs',
    '/billing',
    '/settings',
  ],
  TENANT_ADMIN: [
    '/setup',
    '/dashboard',
    '/profile',
    '/reports',
    '/services',
    '/payment-methods',
    '/locations',
    '/employees',
    '/bookings',
    '/customers',
    '/audit-logs',
    '/billing',
    '/settings',
  ],
};

export function getDashboardNavItems(role: Role): DashboardNavItem[] {
  return role === 'SUPER_ADMIN' ? superAdminItems : tenantAdminItems;
}

export function isRoleAllowedPath(role: Role, pathname: string): boolean {
  const allowedPaths = allowedPathsByRole[role];
  return allowedPaths.some(
    (allowedPath) => pathname === allowedPath || pathname.startsWith(`${allowedPath}/`),
  );
}
