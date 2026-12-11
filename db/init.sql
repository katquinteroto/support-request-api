BEGIN;

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS support_agents (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name   VARCHAR(80)  NOT NULL UNIQUE,
    email       VARCHAR(120) NOT NULL UNIQUE,
    team        VARCHAR(60)  NOT NULL DEFAULT 'General',
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customers (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        VARCHAR(100) NOT NULL UNIQUE,
    sla_tier    VARCHAR(20)  NOT NULL DEFAULT 'standard'
                CHECK (sla_tier IN ('standard', 'business', 'enterprise')),
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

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
    closed_at       TIMESTAMPTZ  NULL
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
    idempotency_key VARCHAR(128) PRIMARY KEY,
    request_id      VARCHAR(32)  NOT NULL REFERENCES support_requests(id) ON DELETE CASCADE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    expires_at      TIMESTAMPTZ  NOT NULL DEFAULT (NOW() + INTERVAL '24 hours')
);

CREATE INDEX IF NOT EXISTS idx_support_requests_status_priority_created
    ON support_requests (status, priority, created_at DESC);

-- Datos semilla iniciales
INSERT INTO support_agents (full_name, email, team) VALUES
    ('Laura Gómez', 'laura.gomez@soporte.local', 'Plataforma'),
    ('Carlos Ruiz', 'carlos.ruiz@soporte.local', 'Integraciones'),
    ('Andrés Martínez', 'andres.martinez@soporte.local', 'Infraestructura')
ON CONFLICT (full_name) DO NOTHING;

INSERT INTO customers (name, sla_tier) VALUES
    ('FinTech Andina S.A.S.', 'enterprise'),
    ('Grupo Logístico del Norte', 'business'),
    ('Salud Integral IPS', 'enterprise'),
    ('Comercializadora Pacífico', 'standard')
ON CONFLICT (name) DO NOTHING;

INSERT INTO support_requests (id, title, description, customer_id, assigned_to_id, priority, status, created_at, updated_at)
SELECT
    'req-1001',
    'Falla intermitente en pasarela de pagos PSE',
    'Los usuarios reciben timeout 504 al confirmar transacciones superiores a 2M COP.',
    c.id,
    a.id,
    'critical',
    'open',
    '2026-12-08T14:20:00.000Z',
    '2026-12-08T14:20:00.000Z'
FROM customers c, support_agents a
WHERE c.name = 'FinTech Andina S.A.S.' AND a.full_name = 'Laura Gómez'
ON CONFLICT (id) DO NOTHING;

INSERT INTO support_requests (id, title, description, customer_id, assigned_to_id, priority, status, created_at, updated_at)
SELECT
    'req-1002',
    'Exportación de reportes CSV con codificación UTF-8',
    'Las tildes y eñes aparecen corruptas al abrir el archivo en Excel.',
    c.id,
    a.id,
    'medium',
    'in_progress',
    '2026-12-07T09:15:00.000Z',
    '2026-12-08T11:00:00.000Z'
FROM customers c, support_agents a
WHERE c.name = 'Grupo Logístico del Norte' AND a.full_name = 'Carlos Ruiz'
ON CONFLICT (id) DO NOTHING;

INSERT INTO support_requests (id, title, description, customer_id, assigned_to_id, priority, status, created_at, updated_at, resolved_at)
SELECT
    'req-1003',
    'Actualización de certificados SSL en subdominio API',
    'Renovación programada de certificado TLS antes del vencimiento trimestral.',
    c.id,
    a.id,
    'high',
    'resolved',
    '2026-12-05T16:45:00.000Z',
    '2026-12-06T10:30:00.000Z',
    '2026-12-06T10:30:00.000Z'
FROM customers c, support_agents a
WHERE c.name = 'Salud Integral IPS' AND a.full_name = 'Laura Gómez'
ON CONFLICT (id) DO NOTHING;

INSERT INTO support_requests (id, title, description, customer_id, assigned_to_id, priority, status, created_at, updated_at, closed_at)
SELECT
    'req-1004',
    'Solicitud de alta de nuevo certificado SSL',
    'Habilitación inicial de dominio de pruebas para ambiente de certificación.',
    c.id,
    a.id,
    'low',
    'closed',
    '2026-12-01T08:00:00.000Z',
    '2026-12-02T17:10:00.000Z',
    '2026-12-02T17:10:00.000Z'
FROM customers c, support_agents a
WHERE c.name = 'Comercializadora Pacífico' AND a.full_name = 'Andrés Martínez'
ON CONFLICT (id) DO NOTHING;

COMMIT;
