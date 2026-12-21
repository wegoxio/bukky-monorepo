import { DataSource } from 'typeorm';
import { PaymentMethodsController } from './payment-methods.controller';
import { PaymentMethod } from './payment-method.entity';
import { Service } from '../services/entity/service.entity';
const identity = {
  id: 'owner',
  name: 'Owner',
  email: 'owner@bukky.test',
  session_id: null,
  token_version: 0,
  is_active: true,
  tenant: null,
};
const tenant = '11111111-1111-4111-8111-111111111111';
describe('Payment method overview', () => {
  function fixture() {
    const method = {
      id: 'cash',
      code: 'CASH',
      name: 'Efectivo',
      is_active: true,
      has_options: false,
      currencies: ['USD'],
      options: [],
      fields: [],
      instructions: '',
      conditions: '',
      requires_confirmation: false,
    };
    const methodFind = jest.fn().mockResolvedValue([method]);
    const serviceFind = jest.fn().mockResolvedValue([
      {
        id: 'legacy',
        name: 'Consulta',
        is_active: true,
        price: '25',
        currency: 'USD',
        payment_rates: null,
        payment_prices: null,
      },
      {
        id: 'other',
        name: 'Otro servicio',
        is_active: true,
        price: '30',
        currency: 'USD',
        payment_rates: [{ method_id: 'another', currency: 'USD', option_id: null, price: null }],
        payment_prices: [{ currency: 'USD', price: '30' }],
      },
    ]);
    const query = jest.fn().mockResolvedValue([{ method_id: 'cash', completed: '7' }]);
    const db = {
      getRepository: jest.fn((entity) =>
        entity === PaymentMethod
          ? { find: methodFind }
          : entity === Service
            ? { find: serviceFind }
            : null,
      ),
      query,
    };
    const controller = new PaymentMethodsController(
      ...([db as unknown as DataSource, {}, {}, {}] as ConstructorParameters<
        typeof PaymentMethodsController
      >),
    );
    return { controller, method, query, methodFind, serviceFind };
  }
  it('scopes both service links and completed bookings to the authenticated tenant', async () => {
    const { controller, query, methodFind, serviceFind } = fixture();
    const result = await controller.overview(
      { ...identity, sub: 'owner', role: 'TENANT_ADMIN', tenant_id: tenant },
      '22222222-2222-4222-8222-222222222222',
    );
    expect(query).toHaveBeenCalledWith(expect.stringContaining("status='COMPLETED'"), [tenant]);
    expect(methodFind).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenant_id: tenant } }),
    );
    expect(serviceFind).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenant_id: tenant } }),
    );
    expect(result[0].completed_bookings).toBe(7);
    expect(result[0].services.map((s) => s.id)).toEqual(['legacy']);
    expect(result[0].services[0].available).toBe(true);
  });
  it('retains historical counts and links when a method is disabled', async () => {
    const { controller, method } = fixture();
    method.is_active = false;
    const result = await controller.overview({
      ...identity,
      sub: 'owner',
      role: 'TENANT_ADMIN',
      tenant_id: tenant,
    });
    expect(result[0].completed_bookings).toBe(7);
    expect(result[0].services[0].available).toBe(false);
  });
  it('requires an explicit tenant for superadmin statistics', async () => {
    const { controller, query } = fixture();
    await expect(
      controller.overview({ ...identity, sub: 'admin', role: 'SUPER_ADMIN', tenant_id: null }),
    ).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
  });
});
