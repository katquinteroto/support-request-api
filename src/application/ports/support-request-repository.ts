import {
  type RequestPriority,
  type RequestStatus,
  type SupportRequest,
} from '../../domain/models/support-request.js';

export interface ListQuery {
  readonly search?: string;
  readonly status?: RequestStatus;
  readonly priority?: RequestPriority;
  readonly sortBy?: 'createdAt' | 'priority';
  readonly sortOrder?: 'asc' | 'desc';
  readonly page: number;
  readonly pageSize: number;
}

export interface PaginatedResponse<T> {
  readonly items: readonly T[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly totalPages: number;
}

export interface SupportRequestRepository {
  list(query: ListQuery): Promise<PaginatedResponse<SupportRequest>>;
  findById(id: string): Promise<SupportRequest | null>;
  save(request: SupportRequest): Promise<SupportRequest>;
  findIdempotent(scopeKey: string): Promise<SupportRequest | null>;
  saveIdempotent(scopeKey: string, request: SupportRequest): Promise<void>;
}
