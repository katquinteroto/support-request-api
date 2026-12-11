import { DomainError } from '../errors/domain-error.js';
import {
  canTransitionStatus,
  type CreateSupportRequestInput,
  type SupportRequest,
  type UpdateSupportRequestInput,
} from '../models/support-request.js';

export function assertValidCreateInput(input: CreateSupportRequestInput): void {
  const errors: Record<string, string> = {};

  if (input.title.trim().length < 5) {
    errors['title'] = 'El título debe tener al menos 5 caracteres.';
  }
  if (input.customer.trim().length < 2) {
    errors['customer'] = 'El cliente es obligatorio.';
  }
  if (input.description.trim().length < 15) {
    errors['description'] = 'La descripción debe tener al menos 15 caracteres.';
  }

  if (Object.keys(errors).length > 0) {
    throw new DomainError('Datos de solicitud inválidos.', 'VALIDATION_ERROR', 400, errors);
  }
}

export function assertValidUpdateInput(
  existing: SupportRequest,
  patch: UpdateSupportRequestInput
): void {
  if (patch.status && !canTransitionStatus(existing.status, patch.status)) {
    throw new DomainError(
      `No se permite cambiar el estado de "${existing.status}" a "${patch.status}".`,
      'INVALID_TRANSITION',
      400,
      { status: 'Transición de estado no permitida.' }
    );
  }
}
