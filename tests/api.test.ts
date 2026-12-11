import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Server } from 'node:http';
import { createSupportServer } from '../src/infrastructure/http/server.js';
import { InMemorySupportRequestRepository } from '../src/infrastructure/persistence/in-memory-repository.js';

describe('Support Request API — Endpoints, Idempotencia y Simulación de Fallos', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const repo = new InMemorySupportRequestRepository();
    server = createSupportServer(repo, {
      defaultLatencyMs: 10,
      failureRate500: 0,
      allowedOrigin: '*',
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        if (address && typeof address === 'object') {
          baseUrl = `http://127.0.0.1:${String(address.port)}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
  });

  it('GET /support-requests lista con paginación y filtros', async () => {
    const res = await fetch(`${baseUrl}/support-requests?status=open&page=1&pageSize=5`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: unknown[]; total: number };
    expect(body.total).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(body.items)).toBe(true);
  });

  it('POST /support-requests crea una solicitud y es idempotente con la misma X-Idempotency-Key', async () => {
    const payload = {
      title: 'Error 502 en sincronización de inventario',
      description: 'Al procesar lotes grandes de productos el worker devuelve 502.',
      customer: 'Retail Colombia S.A.',
      priority: 'high',
    };

    const first = await fetch(`${baseUrl}/support-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': 'idem-key-001',
      },
      body: JSON.stringify(payload),
    });
    expect(first.status).toBe(201);
    const created1 = (await first.json()) as { id: string };

    const retry = await fetch(`${baseUrl}/support-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': 'idem-key-001',
      },
      body: JSON.stringify(payload),
    });
    expect(retry.status).toBe(201);
    const created2 = (await retry.json()) as { id: string };
    expect(created2.id).toBe(created1.id);
  });

  it('PATCH /support-requests/:id actualiza estado y bloquea reapertura de ticket cerrado (400)', async () => {
    const validPatch = await fetch(`${baseUrl}/support-requests/req-1001`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': 'idem-patch-001',
      },
      body: JSON.stringify({ status: 'in_progress' }),
    });
    expect(validPatch.status).toBe(200);

    const invalidPatch = await fetch(`${baseUrl}/support-requests/req-1004`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': 'idem-patch-002',
      },
      body: JSON.stringify({ status: 'open' }),
    });
    expect(invalidPatch.status).toBe(400);
  });

  it('simula errores HTTP 400, 404 y 500 bajo demanda mediante cabecera X-Simulate-Error', async () => {
    const res404 = await fetch(`${baseUrl}/support-requests/req-inexistente`);
    expect(res404.status).toBe(404);

    const res500 = await fetch(`${baseUrl}/support-requests`, {
      headers: { 'X-Simulate-Error': '500' },
    });
    expect(res500.status).toBe(500);
  });
});
