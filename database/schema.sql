-- =============================================================================
-- Esquema Relacional PostgreSQL — Mesa de Soporte Tecnológico
-- Incluye soporte nativo para idempotencia (X-Idempotency-Key), auditoría de
-- transiciones de estado e índices optimizados para filtros y analítica.
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- -----------------------------------------------------------------------------
-- 1. Catálogos / Tipos enumerados con restricciones explícitas
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS support_agents (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name       VARCHAR(80)  NOT NULL,
    email           VARCHAR(120) NOT NULL UNIQUE,
    team            VARCHAR(60)  NOT NULL DEFAULT 'General',
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customers (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(100) NOT NULL UNIQUE,
    sla_tier        VARCHAR(20)  NOT NULL DEFAULT 'standard'
                    CHECK (sla_tier IN ('standard', 'business', 'enterprise')),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 2. Tabla principal de solicitudes de soporte
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS support_requests (
    id              VARCHAR(32)  PRIMARY KEY,
    title           VARCHAR(120) NOT NULL CHECK (char_length(trim(title)) >= 5),
    description     TEXT         NOT NULL CHECK (char_length(trim(description)) >= 15),
    customer_id     UUID         NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
    assigned_to_id  UUID         NULL     REFERENCES support_agents(id) ON DELETE SET NULL,
    priority        VARCHAR(16)  NOT NULL
                    CHECK (priority IN ('low', 'medium', 'high', 'critical')),
    status          VARCHAR(16)  NOT NULL DEFAULT 'open'
                    CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
    version         INTEGER      NOT NULL DEFAULT 1 CHECK (version >= 1),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    resolved_at     TIMESTAMPTZ  NULL,
    closed_at       TIMESTAMPTZ  NULL,
    CONSTRAINT chk_resolved_after_created
        CHECK (resolved_at IS NULL OR resolved_at >= created_at),
    CONSTRAINT chk_closed_after_created
        CHECK (closed_at IS NULL OR closed_at >= created_at)
);

-- -----------------------------------------------------------------------------
-- 3. Registro de claves de idempotencia (X-Idempotency-Key)
--    Previene duplicados ante reintentos de red o timeouts del cliente.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS idempotency_keys (
    idempotency_key VARCHAR(128) PRIMARY KEY,
    operation       VARCHAR(32)  NOT NULL CHECK (operation IN ('CREATE_REQUEST', 'UPDATE_REQUEST')),
    request_id      VARCHAR(32)  NOT NULL REFERENCES support_requests(id) ON DELETE CASCADE,
    payload_hash    CHAR(64)     NOT NULL,
    response_status SMALLINT     NOT NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMPTZ  NOT NULL DEFAULT (NOW() + INTERVAL '24 hours')
);

-- -----------------------------------------------------------------------------
-- 4. Historial de auditoría de cambios de estado y asignación
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS support_request_history (
    id              BIGSERIAL    PRIMARY KEY,
    request_id      VARCHAR(32)  NOT NULL REFERENCES support_requests(id) ON DELETE CASCADE,
    previous_status VARCHAR(16)  NULL,
    new_status      VARCHAR(16)  NOT NULL,
    changed_by_id   UUID         NULL REFERENCES support_agents(id) ON DELETE SET NULL,
    changed_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 5. Índices compuestos y parciales para consultas operativas y analíticas
-- -----------------------------------------------------------------------------
-- Filtrado combinado por estado, prioridad y orden cronológico descendente
CREATE INDEX IF NOT EXISTS idx_support_requests_status_priority_created
    ON support_requests (status, priority, created_at DESC);

-- Búsqueda por cliente y estado
CREATE INDEX IF NOT EXISTS idx_support_requests_customer_status
    ON support_requests (customer_id, status);

-- Carga operativa por agente responsable sobre tickets activos (índice parcial)
CREATE INDEX IF NOT EXISTS idx_support_requests_active_assignee
    ON support_requests (assigned_to_id, priority)
    WHERE status IN ('open', 'in_progress');

-- Cálculo de tiempos de resolución (MTTR) sobre tickets resueltos
CREATE INDEX IF NOT EXISTS idx_support_requests_resolved_at
    ON support_requests (resolved_at)
    WHERE resolved_at IS NOT NULL;

-- Limpieza periódica de claves de idempotencia expiradas
CREATE INDEX IF NOT EXISTS idx_idempotency_keys_expires_at
    ON idempotency_keys (expires_at);

-- -----------------------------------------------------------------------------
-- 6. Trigger para actualizar updated_at e incrementar version (optimistic lock)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_touch_support_request()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at := NOW();
    NEW.version := OLD.version + 1;

    IF NEW.status = 'resolved' AND OLD.status <> 'resolved' AND NEW.resolved_at IS NULL THEN
        NEW.resolved_at := NOW();
    END IF;

    IF NEW.status = 'closed' AND OLD.status <> 'closed' AND NEW.closed_at IS NULL THEN
        NEW.closed_at := NOW();
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_touch_support_request ON support_requests;
CREATE TRIGGER trg_touch_support_request
    BEFORE UPDATE ON support_requests
    FOR EACH ROW
    EXECUTE FUNCTION fn_touch_support_request();

COMMIT;
