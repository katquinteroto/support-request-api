import { type IncomingMessage, type ServerResponse } from 'node:http';
import { DomainError } from '../../domain/errors/domain-error.js';
import {
  type CreateSupportRequestInput,
  type RequestPriority,
  type RequestStatus,
  type UpdateSupportRequestInput,
} from '../../domain/models/support-request.js';

const MAX_BODY_BYTES = 16 * 1024; // 16 KB límite contra ataques de agotamiento de memoria
const IDEMPOTENCY_KEY_PATTERN = /^[a-zA-Z0-9._:-]{8,128}$/;

const VALID_STATUSES: readonly RequestStatus[] = ['open', 'in_progress', 'resolved', 'closed'];
const VALID_PRIORITIES: readonly RequestPriority[] = ['low', 'medium', 'high', 'critical'];

export function parseStatus(value: unknown): RequestStatus | null {
  if (typeof value !== 'string') return null;
  return VALID_STATUSES.find((status) => status === value) ?? null;
}

export function parsePriority(value: unknown): RequestPriority | null {
  if (typeof value !== 'string') return null;
  return VALID_PRIORITIES.find((priority) => priority === value) ?? null;
}

export function extractIdempotencyKey(req: IncomingMessage): string {
  const rawHeader = req.headers['x-idempotency-key'];
  const value = typeof rawHeader === 'string' ? rawHeader.trim() : '';
  if (!IDEMPOTENCY_KEY_PATTERN.test(value)) {
    throw new DomainError(
      'Cabecera X-Idempotency-Key inválida o ausente (8-128 caracteres alfanuméricos).',
      'VALIDATION_ERROR',
      400
    );
  }
  return value;
}

export function sendSecureJson(
  res: ServerResponse,
  statusCode: number,
  payload: unknown,
  allowedOrigin: string
): void {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, X-Idempotency-Key, X-Simulate-Error, X-Simulate-Latency',
  });
  res.end(payload === null ? '' : JSON.stringify(payload));
}

export async function readBoundedJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    totalBytes += buffer.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new DomainError('El tamaño del payload excede el límite permitido (16 KB).', 'VALIDATION_ERROR', 413);
    }
    chunks.push(buffer);
  }

  const rawText = Buffer.concat(chunks).toString('utf8').trim();
  if (!rawText) return {};

  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    throw new DomainError('El cuerpo de la petición no es un JSON válido.', 'VALIDATION_ERROR', 400);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateCreatePayload(raw: unknown): CreateSupportRequestInput {
  if (!isPlainObject(raw)) {
    throw new DomainError('El cuerpo debe ser un objeto JSON.', 'VALIDATION_ERROR', 400);
  }

  const title = raw['title'];
  const description = raw['description'];
  const customer = raw['customer'];
  const priority = parsePriority(raw['priority']);
  const assignedTo = raw['assignedTo'];

  if (
    typeof title !== 'string' ||
    typeof description !== 'string' ||
    typeof customer !== 'string' ||
    priority === null
  ) {
    throw new DomainError('Campos obligatorios ausentes o con tipo inválido.', 'VALIDATION_ERROR', 400);
  }

  if (assignedTo !== undefined && typeof assignedTo !== 'string') {
    throw new DomainError('El campo assignedTo debe ser texto.', 'VALIDATION_ERROR', 400);
  }

  return {
    title,
    description,
    customer,
    priority,
    ...(typeof assignedTo === 'string' && assignedTo.trim().length > 0
      ? { assignedTo }
      : {}),
  };
}

export function validateUpdatePayload(raw: unknown): UpdateSupportRequestInput {
  if (!isPlainObject(raw)) {
    throw new DomainError('El cuerpo debe ser un objeto JSON.', 'VALIDATION_ERROR', 400);
  }

  let status: RequestStatus | undefined;
  if (raw['status'] !== undefined) {
    const parsed = parseStatus(raw['status']);
    if (!parsed) {
      throw new DomainError('Estado inválido.', 'VALIDATION_ERROR', 400, { status: 'Estado no válido.' });
    }
    status = parsed;
  }

  let priority: RequestPriority | undefined;
  if (raw['priority'] !== undefined) {
    const parsed = parsePriority(raw['priority']);
    if (!parsed) {
      throw new DomainError('Prioridad inválida.', 'VALIDATION_ERROR', 400, {
        priority: 'Prioridad no válida.',
      });
    }
    priority = parsed;
  }

  let assignedTo: string | undefined;
  if (raw['assignedTo'] !== undefined) {
    if (typeof raw['assignedTo'] !== 'string') {
      throw new DomainError('Responsable inválido.', 'VALIDATION_ERROR', 400);
    }
    assignedTo = raw['assignedTo'];
  }

  return {
    ...(status !== undefined ? { status } : {}),
    ...(priority !== undefined ? { priority } : {}),
    ...(assignedTo !== undefined ? { assignedTo } : {}),
  };
}
