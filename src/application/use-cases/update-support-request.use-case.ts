import { DomainError } from '../../domain/errors/domain-error.js';
import {
  type SupportRequest,
  type UpdateSupportRequestInput,
} from '../../domain/models/support-request.js';
import { assertValidUpdateInput } from '../../domain/validators/request-validator.js';
import { type SupportRequestRepository } from '../ports/support-request-repository.js';

export class UpdateSupportRequestUseCase {
  constructor(private readonly repository: SupportRequestRepository) {}

  async execute(
    id: string,
    patch: UpdateSupportRequestInput,
    idempotencyKey: string
  ): Promise<SupportRequest> {
    const scopeKey = `PATCH:${id}:${idempotencyKey}`;
    const cached = await this.repository.findIdempotent(scopeKey);
    if (cached) {
      return cached;
    }

    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new DomainError(`Solicitud ${id} no encontrada.`, 'NOT_FOUND', 404);
    }

    assertValidUpdateInput(existing, patch);

    const updated: SupportRequest = {
      ...existing,
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
      ...(patch.assignedTo !== undefined ? { assignedTo: patch.assignedTo.trim() } : {}),
      updatedAt: new Date().toISOString(),
    };

    await this.repository.save(updated);
    await this.repository.saveIdempotent(scopeKey, updated);
    return updated;
  }
}
