import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import {
  type ListQuery,
  type SupportRequestRepository,
} from '../../application/ports/support-request-repository.js';
import { CreateSupportRequestUseCase } from '../../application/use-cases/create-support-request.use-case.js';
import { UpdateSupportRequestUseCase } from '../../application/use-cases/update-support-request.use-case.js';
import { DomainError } from '../../domain/errors/domain-error.js';
import {
  extractIdempotencyKey,
  parsePriority,
  parseStatus,
  readBoundedJsonBody,
  sendSecureJson,
  validateCreatePayload,
  validateUpdatePayload,
} from './http-helpers.js';

export interface ServerConfig {
  readonly defaultLatencyMs: number;
  readonly failureRate500: number;
  readonly allowedOrigin: string;
}

const ITEM_ROUTE_PATTERN = /^\/support-requests\/([a-zA-Z0-9_-]{1,64})$/;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildListQuery(url: URL): ListQuery {
  const search = url.searchParams.get('search')?.trim();
  const status = parseStatus(url.searchParams.get('status'));
  const priority = parsePriority(url.searchParams.get('priority'));
  const sortByParam = url.searchParams.get('sortBy');
  const sortOrderParam = url.searchParams.get('sortOrder');

  const rawPage = Number(url.searchParams.get('page') ?? 1);
  const rawPageSize = Number(url.searchParams.get('pageSize') ?? 5);

  return {
    page: Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1,
    pageSize: Number.isInteger(rawPageSize) && rawPageSize >= 1 ? Math.min(50, rawPageSize) : 5,
    ...(search ? { search } : {}),
    ...(status ? { status } : {}),
    ...(priority ? { priority } : {}),
    ...(sortByParam === 'priority' || sortByParam === 'createdAt' ? { sortBy: sortByParam } : {}),
    ...(sortOrderParam === 'asc' || sortOrderParam === 'desc' ? { sortOrder: sortOrderParam } : {}),
  };
}

export function createSupportServer(
  repository: SupportRequestRepository,
  config: ServerConfig
): Server {
  const createUseCase = new CreateSupportRequestUseCase(repository);
  const updateUseCase = new UpdateSupportRequestUseCase(repository);

  const handleRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const origin = config.allowedOrigin;

    if (req.method === 'OPTIONS') {
      sendSecureJson(res, 204, null, origin);
      return;
    }

    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const pathname = url.pathname.replace(/\/$/, '') || '/';

    if (req.method === 'GET' && pathname === '/health') {
      sendSecureJson(res, 200, { status: 'ok', timestamp: new Date().toISOString() }, origin);
      return;
    }

    const headerLatency = Number(req.headers['x-simulate-latency']);
    const latency =
      Number.isFinite(headerLatency) && headerLatency >= 0 && headerLatency <= 10_000
        ? headerLatency
        : config.defaultLatencyMs;
    if (latency > 0) {
      await sleep(latency);
    }

    const forcedError = Number(req.headers['x-simulate-error']);
    if (forcedError === 400 || forcedError === 404 || forcedError === 500) {
      sendSecureJson(
        res,
        forcedError,
        { error: `SIMULATED_${String(forcedError)}`, message: `Error HTTP ${String(forcedError)} simulado.` },
        origin
      );
      return;
    }

    if (config.failureRate500 > 0 && Math.random() < config.failureRate500) {
      sendSecureJson(res, 500, { error: 'SIMULATED_500', message: 'Fallo transitorio simulado.' }, origin);
      return;
    }

    try {
      if (req.method === 'GET' && pathname === '/support-requests') {
        const result = await repository.list(buildListQuery(url));
        sendSecureJson(res, 200, result, origin);
        return;
      }

      if (req.method === 'POST' && pathname === '/support-requests') {
        const idempotencyKey = extractIdempotencyKey(req);
        const body = await readBoundedJsonBody(req);
        const input = validateCreatePayload(body);
        const created = await createUseCase.execute(input, idempotencyKey);
        sendSecureJson(res, 201, created, origin);
        return;
      }

      const detailMatch = pathname.match(ITEM_ROUTE_PATTERN);
      const itemId = detailMatch?.[1];

      if (req.method === 'GET' && itemId) {
        const found = await repository.findById(itemId);
        if (!found) {
          throw new DomainError(`Solicitud ${itemId} no encontrada.`, 'NOT_FOUND', 404);
        }
        sendSecureJson(res, 200, found, origin);
        return;
      }

      if (req.method === 'PATCH' && itemId) {
        const idempotencyKey = extractIdempotencyKey(req);
        const body = await readBoundedJsonBody(req);
        const patch = validateUpdatePayload(body);
        const updated = await updateUseCase.execute(itemId, patch, idempotencyKey);
        sendSecureJson(res, 200, updated, origin);
        return;
      }

      sendSecureJson(res, 404, { error: 'NOT_FOUND', message: 'Ruta no encontrada.' }, origin);
    } catch (error: unknown) {
      if (error instanceof DomainError) {
        sendSecureJson(
          res,
          error.statusCode,
          {
            error: error.code,
            message: error.message,
            ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
          },
          origin
        );
        return;
      }
      sendSecureJson(res, 500, { error: 'INTERNAL_SERVER_ERROR', message: 'Error interno.' }, origin);
    }
  };

  return createServer((req, res) => {
    void handleRequest(req, res);
  });
}
