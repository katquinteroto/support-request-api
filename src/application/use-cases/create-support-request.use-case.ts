import { randomUUID } from 'node:crypto';
import { DomainError } from '../../domain/errors/domain-error.js';
import {
  type CreateSupportRequestInput,
  type SupportRequest,
} from '../../domain/models/support-request.js';
import { assertValidCreateInput } from '../../domain/validators/request-validator.js';
import { type SupportRequestRepository } from '../ports/support-request-repository.js';

export class CreateSupportRequestUseCase {
  constructor(private readonly repository: SupportRequestRepository) {}

  async execute(
    input: CreateSupportRequestInput,
    idempotencyKey: string
  ): Promise<SupportRequest> {
    const scopeKey = `POST:${idempotencyKey}`;
    const cached = await this.repository.findIdempotent(scopeKey);
    if (cached) {
      return cached;
    }

    assertValidCreateInput(input);

    const now = new Date().toISOString();
    const created: SupportRequest = {
      id: `req-${randomUUID().slice(0, 8)}`,
      title: input.title.trim(),
      description: input.description.trim(),
      customer: input.customer.trim(),
      priority: input.priority,
      status: 'open',
      createdAt: now,
      updatedAt: now,
      ...(input.assignedTo && input.assignedTo.trim().length > 0
        ? { assignedTo: input.assignedTo.trim() }
        : {}),
    };

    try {
      await this.repository.save(created);
      await this.repository.saveIdempotent(scopeKey, created);
      return created;
    } catch {
      throw new DomainError('No fue posible persistir la solicitud.', 'CONFLICT', 409);
    }
  }
}
