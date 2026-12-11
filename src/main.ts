import { type SupportRequestRepository } from './application/ports/support-request-repository.js';
import { createSupportServer } from './infrastructure/http/server.js';
import { InMemorySupportRequestRepository } from './infrastructure/persistence/in-memory-repository.js';
import { PostgresSupportRequestRepository } from './infrastructure/persistence/postgres-repository.js';

const PORT = Number(process.env['PORT'] ?? 4000);
const DEFAULT_LATENCY_MS = Number(process.env['SIMULATED_LATENCY_MS'] ?? 100);
const FAILURE_RATE_500 = Number(process.env['FAILURE_RATE_500'] ?? 0);
const ALLOWED_ORIGIN = process.env['ALLOWED_ORIGIN'] ?? '*';
const DATABASE_URL = process.env['DATABASE_URL']?.trim();
const DATABASE_SSL = process.env['DATABASE_SSL'] === 'true';

let repository: SupportRequestRepository;
let postgresRepo: PostgresSupportRequestRepository | null = null;

if (DATABASE_URL) {
  postgresRepo = new PostgresSupportRequestRepository(DATABASE_URL, DATABASE_SSL);
  repository = postgresRepo;
  console.log('Persistencia configurada: PostgreSQL');
} else {
  repository = new InMemorySupportRequestRepository();
  console.log('Persistencia configurada: Memoria (Mock)');
}

const server = createSupportServer(repository, {
  defaultLatencyMs: DEFAULT_LATENCY_MS,
  failureRate500: FAILURE_RATE_500,
  allowedOrigin: ALLOWED_ORIGIN,
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Support Request API lista en http://0.0.0.0:${String(PORT)}`);
});

const shutdown = (): void => {
  server.close(() => {
    if (postgresRepo) {
      void postgresRepo.close().finally(() => process.exit(0));
    } else {
      process.exit(0);
    }
  });
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
