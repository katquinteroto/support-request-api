import { randomUUID } from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import {
  type ListQuery,
  type PaginatedResponse,
  type SupportRequestRepository,
} from '../../application/ports/support-request-repository.js';
import {
  type RequestPriority,
  type RequestStatus,
  type SupportRequest,
} from '../../domain/models/support-request.js';

interface SupportRequestRow {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly customer: string;
  readonly priority: RequestPriority;
  readonly status: RequestStatus;
  readonly assigned_to: string | null;
  readonly created_at: Date;
  readonly updated_at: Date;
}

function mapRowToDomain(row: SupportRequestRow): SupportRequest {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    customer: row.customer,
    priority: row.priority,
    status: row.status,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    ...(row.assigned_to ? { assignedTo: row.assigned_to } : {}),
  };
}

export class PostgresSupportRequestRepository implements SupportRequestRepository {
  private readonly pool: Pool;

  constructor(connectionString: string, useSsl: boolean) {
    this.pool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    });
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async list(query: ListQuery): Promise<PaginatedResponse<SupportRequest>> {
    const conditions: string[] = [];
    const values: unknown[] = [];

    if (query.status) {
      values.push(query.status);
      conditions.push(`sr.status = $${String(values.length)}`);
    }
    if (query.priority) {
      values.push(query.priority);
      conditions.push(`sr.priority = $${String(values.length)}`);
    }
    if (query.search) {
      values.push(`%${query.search}%`);
      const idx = String(values.length);
      conditions.push(
        `(sr.title ILIKE $${idx} OR c.name ILIKE $${idx} OR sr.id ILIKE $${idx})`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countResult = await this.pool.query<{ total: string }>(
      `SELECT COUNT(*)::TEXT AS total
       FROM support_requests sr
       INNER JOIN customers c ON c.id = sr.customer_id
       ${whereClause}`,
      values
    );

    const total = Number(countResult.rows[0]?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
    const page = Math.min(Math.max(1, query.page), totalPages);
    const offset = (page - 1) * query.pageSize;

    const direction = query.sortOrder === 'asc' ? 'ASC' : 'DESC';
    const orderBy =
      query.sortBy === 'priority'
        ? `CASE sr.priority WHEN 'critical' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END ${direction}, sr.created_at DESC`
        : `sr.created_at ${direction}`;

    const dataValues = [...values, query.pageSize, offset];
    const limitIdx = String(dataValues.length - 1);
    const offsetIdx = String(dataValues.length);

    const rowsResult = await this.pool.query<SupportRequestRow>(
      `SELECT
         sr.id,
         sr.title,
         sr.description,
         c.name AS customer,
         sr.priority,
         sr.status,
         sa.full_name AS assigned_to,
         sr.created_at,
         sr.updated_at
       FROM support_requests sr
       INNER JOIN customers c ON c.id = sr.customer_id
       LEFT JOIN support_agents sa ON sa.id = sr.assigned_to_id
       ${whereClause}
       ORDER BY ${orderBy}
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      dataValues
    );

    return {
      items: rowsResult.rows.map(mapRowToDomain),
      total,
      page,
      pageSize: query.pageSize,
      totalPages,
    };
  }

  async findById(id: string): Promise<SupportRequest | null> {
    const result = await this.pool.query<SupportRequestRow>(
      `SELECT
         sr.id,
         sr.title,
         sr.description,
         c.name AS customer,
         sr.priority,
         sr.status,
         sa.full_name AS assigned_to,
         sr.created_at,
         sr.updated_at
       FROM support_requests sr
       INNER JOIN customers c ON c.id = sr.customer_id
       LEFT JOIN support_agents sa ON sa.id = sr.assigned_to_id
       WHERE sr.id = $1`,
      [id]
    );

    const row = result.rows[0];
    return row ? mapRowToDomain(row) : null;
  }

  async save(request: SupportRequest): Promise<SupportRequest> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const customerId = await this.resolveCustomerId(client, request.customer);
      const assignedToId = request.assignedTo
        ? await this.resolveAgentId(client, request.assignedTo)
        : null;

      await client.query(
        `INSERT INTO support_requests (
           id, title, description, customer_id, assigned_to_id,
           priority, status, created_at, updated_at, resolved_at, closed_at
         )
         VALUES (
           $1, $2, $3, $4, $5,
           $6, $7::varchar, $8::timestamptz, $9::timestamptz,
           CASE WHEN $7::varchar = 'resolved' THEN NOW() ELSE NULL END,
           CASE WHEN $7::varchar = 'closed' THEN NOW() ELSE NULL END
         )
         ON CONFLICT (id) DO UPDATE SET
           status = EXCLUDED.status,
           priority = EXCLUDED.priority,
           assigned_to_id = EXCLUDED.assigned_to_id,
           updated_at = EXCLUDED.updated_at,
           version = support_requests.version + 1,
           resolved_at = COALESCE(
             support_requests.resolved_at,
             CASE WHEN EXCLUDED.status = 'resolved' THEN NOW() ELSE NULL END
           ),
           closed_at = COALESCE(
             support_requests.closed_at,
             CASE WHEN EXCLUDED.status = 'closed' THEN NOW() ELSE NULL END
           )`,
        [
          request.id,
          request.title,
          request.description,
          customerId,
          assignedToId,
          request.priority,
          request.status,
          request.createdAt,
          request.updatedAt,
        ]
      );

      await client.query('COMMIT');
      return { ...request };
    } catch (error: unknown) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async findIdempotent(scopeKey: string): Promise<SupportRequest | null> {
    const result = await this.pool.query<SupportRequestRow>(
      `SELECT
         sr.id,
         sr.title,
         sr.description,
         c.name AS customer,
         sr.priority,
         sr.status,
         sa.full_name AS assigned_to,
         sr.created_at,
         sr.updated_at
       FROM idempotency_keys ik
       INNER JOIN support_requests sr ON sr.id = ik.request_id
       INNER JOIN customers c ON c.id = sr.customer_id
       LEFT JOIN support_agents sa ON sa.id = sr.assigned_to_id
       WHERE ik.idempotency_key = $1
         AND ik.expires_at > NOW()`,
      [scopeKey]
    );

    const row = result.rows[0];
    return row ? mapRowToDomain(row) : null;
  }

  async saveIdempotent(scopeKey: string, request: SupportRequest): Promise<void> {
    await this.pool.query(
      `INSERT INTO idempotency_keys (idempotency_key, request_id)
       VALUES ($1, $2)
       ON CONFLICT (idempotency_key) DO NOTHING`,
      [scopeKey, request.id]
    );
  }

  private async resolveCustomerId(client: PoolClient, customerName: string): Promise<string> {
    const cleanName = customerName.trim();
    const res = await client.query<{ id: string }>(
      `INSERT INTO customers (name)
       VALUES ($1)
       ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [cleanName]
    );
    const id = res.rows[0]?.id;
    if (!id) {
      throw new Error('No fue posible resolver el identificador del cliente.');
    }
    return id;
  }

  private async resolveAgentId(client: PoolClient, agentName: string): Promise<string> {
    const cleanName = agentName.trim();
    const slugEmail = `${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}.${randomUUID().slice(0, 4)}@soporte.local`;
    const res = await client.query<{ id: string }>(
      `INSERT INTO support_agents (full_name, email)
       VALUES ($1, $2)
       ON CONFLICT (full_name) DO UPDATE SET full_name = EXCLUDED.full_name
       RETURNING id`,
      [cleanName, slugEmail]
    );
    const id = res.rows[0]?.id;
    if (!id) {
      throw new Error('No fue posible resolver el identificador del agente.');
    }
    return id;
  }
}
