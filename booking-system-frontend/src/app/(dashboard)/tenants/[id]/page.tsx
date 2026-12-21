import TenantBusinessOverview from '@/modules/tenants/components/TenantBusinessOverview';

export default async function TenantBusinessOverviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TenantBusinessOverview tenantId={id} />;
}
