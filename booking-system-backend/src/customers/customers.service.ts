import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, Repository } from 'typeorm';
import type { CurrentJwtUser } from '../auth/types';
import { Booking } from '../bookings/entities/booking.entity';
import { Customer } from './entities/customer.entity';
import { ListCustomersQueryDto } from './dto/list-customers-query.dto';

@Injectable()
export class CustomersService {
  constructor(
    @InjectRepository(Customer)
    private readonly customersRepository: Repository<Customer>,
    @InjectRepository(Booking)
    private readonly bookingsRepository: Repository<Booking>,
  ) {}

  async list(query: ListCustomersQueryDto, currentUser: CurrentJwtUser) {
    return this.scopedCustomers(this.requireTenantId(currentUser), query);
  }

  private async scopedCustomers(
    tenantId: string,
    query: ListCustomersQueryDto,
    customerId: string | null = null,
  ) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const order = {
      recent: 'last_booking_at DESC NULLS LAST',
      spent: 'sort_currency ASC NULLS LAST, total_spent DESC NULLS LAST',
      name: 'name ASC',
      frequent: 'total_bookings DESC',
    }[query.sort ?? 'frequent'];
    const [result] = await this.customersRepository.query<
      Array<{
        data: Array<
          Omit<Customer, 'total_spent'> & {
            total_spent: string | null;
            spent_by_currency: Array<{ currency: string; amount: string }>;
          }
        >;
        total: number;
        summary: {
          total_customers: number;
          repeat_customers: number;
          value_by_currency: Array<{ currency: string; amount: string }>;
        };
      }>
    >(
      `WITH scoped AS (
         SELECT * FROM bookings WHERE tenant_id=$1::uuid AND ($2::uuid IS NULL OR location_id=$2::uuid)
       ), stats AS (
         SELECT customer_id, count(*)::int total_bookings,
           count(*) FILTER (WHERE status='COMPLETED')::int completed_bookings,
           count(*) FILTER (WHERE status='CANCELLED')::int cancelled_bookings,
           count(*) FILTER (WHERE status='NO_SHOW')::int no_show_bookings,
           min(start_at_utc) first_booking_at, max(start_at_utc) last_booking_at
         FROM scoped GROUP BY customer_id
       ), money AS (
         SELECT customer_id,currency,sum(total_price::numeric) amount FROM scoped
         WHERE status='COMPLETED' GROUP BY customer_id,currency
       ), amounts AS (
         SELECT customer_id,jsonb_agg(jsonb_build_object('currency',currency,'amount',amount::text) ORDER BY currency) spent_by_currency,
           CASE WHEN count(*)=1 THEN sum(amount) ELSE NULL END total_spent,
           CASE WHEN count(*)=1 THEN min(currency) ELSE NULL END sort_currency
         FROM money GROUP BY customer_id
       ), filtered AS (
         SELECT c.id,c.tenant_id,c.name,c.email,c.phone,c.phone_country_iso2,c.phone_national_number,c.phone_e164,c.registered_user_id,
           s.total_bookings,s.completed_bookings,s.cancelled_bookings,s.no_show_bookings,s.first_booking_at,s.last_booking_at,
           COALESCE(a.spent_by_currency,'[]'::jsonb) spent_by_currency,
           CASE WHEN a.customer_id IS NULL THEN 0 ELSE a.total_spent END total_spent,a.sort_currency
         FROM customers c JOIN stats s ON s.customer_id=c.id LEFT JOIN amounts a ON a.customer_id=c.id
         WHERE c.tenant_id=$1::uuid AND ($3::text IS NULL OR concat_ws(' ',c.name,c.email,c.phone,c.phone_e164) ILIKE $3)
           AND ($4::uuid IS NULL OR c.id=$4::uuid)
       ), paged AS (SELECT * FROM filtered ORDER BY ${order},id ASC LIMIT $5 OFFSET $6), totals AS (
         SELECT m.currency,sum(m.amount) amount FROM money m JOIN filtered f ON f.id=m.customer_id GROUP BY m.currency
       ) SELECT COALESCE((SELECT jsonb_agg((to_jsonb(p)-'sort_currency') || jsonb_build_object('total_spent',p.total_spent::text) ORDER BY ${order},id ASC) FROM paged p),'[]'::jsonb) data,
         (SELECT count(*)::int FROM filtered) total,
         jsonb_build_object('total_customers',(SELECT count(*)::int FROM filtered),
           'repeat_customers',(SELECT count(*)::int FROM filtered WHERE total_bookings>1),
           'value_by_currency',COALESCE((SELECT jsonb_agg(jsonb_build_object('currency',currency,'amount',amount::text) ORDER BY currency) FROM totals),'[]'::jsonb)) summary`,
      [
        tenantId,
        query.location_id ?? null,
        query.q?.trim() ? '%' + query.q.trim() + '%' : null,
        customerId,
        limit,
        (page - 1) * limit,
      ],
    );
    return {
      data: result.data,
      summary: result.summary,
      pagination: {
        page,
        limit,
        total: result.total,
        total_pages: Math.max(1, Math.ceil(result.total / limit)),
      },
    };
  }

  async findOne(id: string, currentUser: CurrentJwtUser, query: ListCustomersQueryDto = {}) {
    const tenantId = this.requireTenantId(currentUser);
    const projection = await this.scopedCustomers(
      tenantId,
      { location_id: query.location_id, page: 1, limit: 1 },
      id,
    );
    const customer = projection.data[0];
    if (!customer) throw new NotFoundException('No se encontró el cliente en esta sucursal.');
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const [bookings, total] = await this.bookingsRepository.findAndCount({
      where: {
        customer_id: id,
        tenant_id: tenantId,
        ...(query.location_id ? { location_id: query.location_id } : {}),
      },
      relations: { employee: true, items: true },
      order: { start_at_utc: 'DESC', id: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return {
      ...customer,
      bookings,
      pagination: { page, limit, total, total_pages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async reconcileBooking(
    booking: Booking,
    previousCustomerId?: string | null,
    manager?: EntityManager,
  ): Promise<Customer> {
    if (manager)
      return new CustomersService(
        manager.getRepository(Customer),
        manager.getRepository(Booking),
      ).reconcileBooking(booking, previousCustomerId);
    const email = booking.customer_email?.trim().toLowerCase() || null;
    const phoneE164 = booking.customer_phone_e164?.trim() || null;
    let customer: Customer | null = null;

    if (email) {
      customer = await this.customersRepository.findOne({
        where: { tenant_id: booking.tenant_id, email_normalized: email },
      });
    } else if (phoneE164) {
      customer = await this.customersRepository.findOne({
        where: {
          tenant_id: booking.tenant_id,
          email_normalized: IsNull(),
          phone_e164: phoneE164,
        },
      });
    }

    if (!customer && booking.customer_id) {
      const currentCustomer = await this.customersRepository.findOne({
        where: { id: booking.customer_id, tenant_id: booking.tenant_id },
      });
      if (currentCustomer && currentCustomer.total_bookings <= 1) {
        customer = currentCustomer;
      }
    }

    if (!customer) {
      customer = this.customersRepository.create({
        tenant_id: booking.tenant_id,
        name: booking.customer_name,
        email: booking.customer_email,
        email_normalized: email,
        phone: booking.customer_phone,
        phone_country_iso2: booking.customer_phone_country_iso2,
        phone_national_number: booking.customer_phone_national_number,
        phone_e164: phoneE164,
        first_booking_at: booking.start_at_utc,
        last_booking_at: booking.start_at_utc,
        total_bookings: 0,
        completed_bookings: 0,
        cancelled_bookings: 0,
        no_show_bookings: 0,
        total_spent: '0.00',
        registered_user_id: null,
      });
    } else {
      customer.name = booking.customer_name;
      customer.email = booking.customer_email;
      customer.email_normalized = email;
      customer.phone = booking.customer_phone;
      customer.phone_country_iso2 = booking.customer_phone_country_iso2;
      customer.phone_national_number = booking.customer_phone_national_number;
      customer.phone_e164 = phoneE164;
    }

    try {
      customer = await this.customersRepository.save(customer);
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code: unknown }).code)
          : null;
      if (code !== '23505') throw error;
      customer = email
        ? await this.customersRepository.findOne({
            where: { tenant_id: booking.tenant_id, email_normalized: email },
          })
        : await this.customersRepository.findOne({
            where: {
              tenant_id: booking.tenant_id,
              email_normalized: IsNull(),
              phone_e164: phoneE164 ?? undefined,
            },
          });
      if (!customer) throw error;
    }
    if (booking.customer_id !== customer.id) {
      await this.bookingsRepository.update(booking.id, { customer_id: customer.id });
      booking.customer_id = customer.id;
    }
    await this.refreshCustomerStats(customer.id);
    if (previousCustomerId && previousCustomerId !== customer.id) {
      await this.refreshCustomerStats(previousCustomerId);
    }
    return customer;
  }

  async refreshCustomerStats(customerId: string, manager?: EntityManager): Promise<void> {
    if (manager)
      return new CustomersService(
        manager.getRepository(Customer),
        manager.getRepository(Booking),
      ).refreshCustomerStats(customerId);
    if (!customerId) return;
    await this.customersRepository.query(
      `UPDATE customers c SET
        first_booking_at = stats.first_booking_at,
        last_booking_at = stats.last_booking_at,
        total_bookings = stats.total_bookings,
        completed_bookings = stats.completed_bookings,
        cancelled_bookings = stats.cancelled_bookings,
        no_show_bookings = stats.no_show_bookings,
        total_spent = stats.total_spent,
        updated_at = now()
      FROM (
        SELECT customer_id, min(start_at_utc) AS first_booking_at, max(start_at_utc) AS last_booking_at,
          count(*)::int AS total_bookings,
          count(*) FILTER (WHERE status = 'COMPLETED')::int AS completed_bookings,
          count(*) FILTER (WHERE status = 'CANCELLED')::int AS cancelled_bookings,
          count(*) FILTER (WHERE status = 'NO_SHOW')::int AS no_show_bookings,
          coalesce(sum(total_price::numeric) FILTER (WHERE status = 'COMPLETED'), 0) AS total_spent
        FROM bookings WHERE customer_id = $1 GROUP BY customer_id
      ) stats WHERE c.id = stats.customer_id`,
      [customerId],
    );
    await this.customersRepository.query(
      `DELETE FROM customers c
       WHERE c.id = $1 AND c.registered_user_id IS NULL
         AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.customer_id = c.id)`,
      [customerId],
    );
  }

  private requireTenantId(currentUser: CurrentJwtUser): string {
    if (!currentUser.tenant_id) throw new NotFoundException('No se encontró el negocio.');
    return currentUser.tenant_id;
  }
}
