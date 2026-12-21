import { BadRequestException } from '@nestjs/common';
import { LocationsService } from './locations.service';

const tenantAdmin = { sub: 'user-1', role: 'TENANT_ADMIN' as const, tenant_id: 'tenant-1' };

describe('LocationsService', () => {
  const location = {
    id: 'location-1',
    tenant_id: 'tenant-1',
    name: 'Principal',
    is_primary: true,
    is_active: true,
  };
  let repo: Record<string, jest.Mock>;
  let db: { query: jest.Mock; transaction: jest.Mock };
  let audit: { log: jest.Mock };
  let service: LocationsService;

  beforeEach(() => {
    repo = {
      findOneBy: jest.fn().mockResolvedValue(location),
      find: jest.fn(),
      countBy: jest.fn().mockResolvedValue(1),
    };
    audit = { log: jest.fn() };
    db = {
      query: jest.fn(),
      transaction: jest.fn(async (work: (manager: unknown) => Promise<unknown>) =>
        work({
          query: jest
            .fn()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([{ exists: false }])
            .mockResolvedValueOnce([{ id: 'service-1' }])
            .mockResolvedValueOnce([{ id: 'employee-1' }])
            .mockResolvedValue([]),
        }),
      ),
    };
    service = new LocationsService(
      repo as never,
      db as never,
      audit as never,
      { getEntitlements: jest.fn() } as never,
    );
  });

  it('replaces service and employee assignments atomically and audits the location', async () => {
    db.query
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ service_id: 'service-1' }])
      .mockResolvedValueOnce([{ employee_id: 'employee-1' }]);

    const result: {
      service_ids: string[];
      employee_ids: string[];
    } = await service.updateAssignments(
      location.id,
      { service_ids: ['service-1'], employee_ids: ['employee-1'] },
      tenantAdmin,
    );

    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(audit.log).toHaveBeenCalledWith(
      {
        actor_user_id: tenantAdmin.sub,
        tenant_id: tenantAdmin.tenant_id,
        action: 'LOCATION_ASSIGNMENTS_UPDATED',
        entity: 'location',
        entity_id: location.id,
        message: 'Asignaciones de sucursal actualizadas.',
        metadata: {
          location_id: location.id,
          service_ids: ['service-1'],
          employee_ids: ['employee-1'],
        },
      },
      expect.objectContaining({ query: expect.any(Function) as unknown }),
    );
    expect(result.service_ids).toEqual(['service-1']);
    expect(result.employee_ids).toEqual(['employee-1']);
  });

  it('does not allow removing the only primary marker directly', async () => {
    await expect(
      service.update(
        location.id,
        {
          name: 'Principal',
          address_line: 'Caracas',
          latitude: 10.4,
          longitude: -66.9,
          timezone: 'America/Caracas',
          business_hours: [],
          is_primary: false,
        },
        tenantAdmin,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
