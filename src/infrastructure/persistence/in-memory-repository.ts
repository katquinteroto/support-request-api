import {
  type ListQuery,
  type PaginatedResponse,
  type SupportRequestRepository,
} from '../../application/ports/support-request-repository.js';
import {
  type RequestPriority,
  type SupportRequest,
} from '../../domain/models/support-request.js';

const PRIORITY_WEIGHT: Readonly<Record<RequestPriority, number>> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

const SEED_DATA: readonly SupportRequest[] = [
  {
    id: 'req-1001',
    title: 'Falla intermitente en pasarela de pagos PSE',
    description: 'Los usuarios reciben timeout 504 al confirmar transacciones superiores a 2M COP.',
    customer: 'FinTech Andina S.A.S.',
    priority: 'critical',
    status: 'open',
    assignedTo: 'Laura Gómez',
    createdAt: '2026-12-08T14:20:00.000Z',
    updatedAt: '2026-12-08T14:20:00.000Z',
  },
  {
    id: 'req-1002',
    title: 'Exportación de reportes CSV con codificación UTF-8',
    description: 'Las tildes y eñes aparecen corruptas al abrir el archivo en Excel.',
    customer: 'Grupo Logístico del Norte',
    priority: 'medium',
    status: 'in_progress',
    assignedTo: 'Carlos Ruiz',
    createdAt: '2026-12-07T09:15:00.000Z',
    updatedAt: '2026-12-08T11:00:00.000Z',
  },
  {
    id: 'req-1003',
    title: 'Actualización de certificados SSL en subdominio API',
    description: 'Renovación programada de certificado TLS antes del vencimiento trimestral.',
    customer: 'Salud Integral IPS',
    priority: 'high',
    status: 'resolved',
    assignedTo: 'Laura Gómez',
    createdAt: '2026-12-05T16:45:00.000Z',
    updatedAt: '2026-12-06T10:30:00.000Z',
  },
  {
    id: 'req-1004',
    title: 'Solicitud de alta de nuevo certificado SSL',
    description: 'Habilitación inicial de dominio de pruebas para ambiente de certificación.',
    customer: 'Comercializadora Pacífico',
    priority: 'low',
    status: 'closed',
    assignedTo: 'Andrés Martínez',
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-02T17:10:00.000Z',
  },
];

export class InMemorySupportRequestRepository implements SupportRequestRepository {
  private readonly store = new Map<string, SupportRequest>(
    SEED_DATA.map((item) => [item.id, { ...item }])
  );
  private readonly idempotencyMap = new Map<string, SupportRequest>();

  list(query: ListQuery): Promise<PaginatedResponse<SupportRequest>> {
    let items = Array.from(this.store.values());

    if (query.status) {
      items = items.filter((item) => item.status === query.status);
    }
    if (query.priority) {
      items = items.filter((item) => item.priority === query.priority);
    }
    if (query.search) {
      const term = query.search.toLowerCase();
      items = items.filter(
        (item) =>
          item.title.toLowerCase().includes(term) ||
          item.customer.toLowerCase().includes(term) ||
          item.id.toLowerCase().includes(term)
      );
    }

    const direction = query.sortOrder === 'asc' ? 1 : -1;
    items.sort((a, b) => {
      if (query.sortBy === 'priority') {
        return (PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority]) * direction;
      }
      return a.createdAt.localeCompare(b.createdAt) * direction;
    });

    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
    const page = Math.min(Math.max(1, query.page), totalPages);
    const offset = (page - 1) * query.pageSize;

    return Promise.resolve({
      items: items.slice(offset, offset + query.pageSize),
      total,
      page,
      pageSize: query.pageSize,
      totalPages,
    });
  }

  findById(id: string): Promise<SupportRequest | null> {
    const found = this.store.get(id);
    return Promise.resolve(found ? { ...found } : null);
  }

  save(request: SupportRequest): Promise<SupportRequest> {
    this.store.set(request.id, { ...request });
    return Promise.resolve({ ...request });
  }

  findIdempotent(scopeKey: string): Promise<SupportRequest | null> {
    const found = this.idempotencyMap.get(scopeKey);
    return Promise.resolve(found ? { ...found } : null);
  }

  saveIdempotent(scopeKey: string, request: SupportRequest): Promise<void> {
    this.idempotencyMap.set(scopeKey, { ...request });
    return Promise.resolve();
  }
}
