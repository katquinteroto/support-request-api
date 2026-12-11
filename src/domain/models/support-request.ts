export type RequestPriority = 'low' | 'medium' | 'high' | 'critical';
export type RequestStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export interface SupportRequest {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly customer: string;
  readonly priority: RequestPriority;
  readonly status: RequestStatus;
  readonly assignedTo?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateSupportRequestInput {
  readonly title: string;
  readonly description: string;
  readonly customer: string;
  readonly priority: RequestPriority;
  readonly assignedTo?: string;
}

export interface UpdateSupportRequestInput {
  readonly status?: RequestStatus;
  readonly priority?: RequestPriority;
  readonly assignedTo?: string;
}

const ALLOWED_TRANSITIONS: Readonly<Record<RequestStatus, readonly RequestStatus[]>> = {
  open: ['open', 'in_progress', 'resolved', 'closed'],
  in_progress: ['in_progress', 'open', 'resolved', 'closed'],
  resolved: ['resolved', 'in_progress', 'closed'],
  closed: ['closed'],
};

export function canTransitionStatus(current: RequestStatus, next: RequestStatus): boolean {
  return ALLOWED_TRANSITIONS[current].includes(next);
}
