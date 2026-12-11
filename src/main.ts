import { createSupportServer } from './infrastructure/http/server.js';
import { InMemorySupportRequestRepository } from './infrastructure/persistence/in-memory-repository.js';

const PORT = Number(process.env['PORT'] ?? 4000);
const DEFAULT_LATENCY_MS = Number(process.env['SIMULATED_LATENCY_MS'] ?? 150);
const FAILURE_RATE_500 = Number(process.env['FAILURE_RATE_500'] ?? 0);
const ALLOWED_ORIGIN = process.env['ALLOWED_ORIGIN'] ?? '*';

const repository = new InMemorySupportRequestRepository();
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
    process.exit(0);
  });
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
