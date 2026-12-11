BEGIN;

-- 1. Agentes de soporte adicionales
INSERT INTO support_agents (full_name, email, team) VALUES
    ('Laura Gómez', 'laura.gomez@soporte.local', 'Plataforma'),
    ('Carlos Ruiz', 'carlos.ruiz@soporte.local', 'Integraciones'),
    ('Andrés Martínez', 'andres.martinez@soporte.local', 'Infraestructura'),
    ('Valentina Rojas', 'valentina.rojas@soporte.local', 'Seguridad y Cloud'),
    ('Mateo Castillo', 'mateo.castillo@soporte.local', 'Facturación y ERP')
ON CONFLICT (full_name) DO NOTHING;

-- 2. Clientes adicionales con distintos niveles de SLA
INSERT INTO customers (name, sla_tier) VALUES
    ('FinTech Andina S.A.S.', 'enterprise'),
    ('Grupo Logístico del Norte', 'business'),
    ('Salud Integral IPS', 'enterprise'),
    ('Comercializadora Pacífico', 'standard'),
    ('Banco Regional de Occidente', 'enterprise'),
    ('Agroindustrial del Llano S.A.', 'business'),
    ('Transportes Rápidos Colombia', 'standard'),
    ('Clínica Santa Sofía', 'enterprise')
ON CONFLICT (name) DO NOTHING;

-- 3. 18 Solicitudes de soporte para probar paginación (4 páginas), filtros, orden y estados
INSERT INTO support_requests (
    id, title, description, customer_id, assigned_to_id,
    priority, status, created_at, updated_at, resolved_at, closed_at
)
VALUES
    -- Página 1 (más recientes)
    (
        'req-1018',
        'Timeout 504 en emisión de nómina electrónica DIAN',
        'El servicio de firmado XML supera los 30 segundos en lotes mayores a 400 empleados.',
        (SELECT id FROM customers WHERE name = 'Agroindustrial del Llano S.A.'),
        (SELECT id FROM support_agents WHERE full_name = 'Mateo Castillo'),
        'critical', 'open',
        '2026-12-11T05:40:00.000Z', '2026-12-11T05:40:00.000Z', NULL, NULL
    ),
    (
        'req-1017',
        'Fallo de autenticación OAuth2 en portal de proveedores',
        'El callback de inicio de sesión devuelve error invalid_grant tras renovar el secreto.',
        (SELECT id FROM customers WHERE name = 'Banco Regional de Occidente'),
        (SELECT id FROM support_agents WHERE full_name = 'Valentina Rojas'),
        'high', 'in_progress',
        '2026-12-11T04:15:00.000Z', '2026-12-11T05:10:00.000Z', NULL, NULL
    ),
    (
        'req-1016',
        'Webhook de notificaciones de despacho con reintentos duplicados',
        'El endpoint receptor está recibiendo dos eventos iguales cuando tarda más de 3 segundos.',
        (SELECT id FROM customers WHERE name = 'Transportes Rápidos Colombia'),
        NULL,
        'medium', 'open',
        '2026-12-10T22:30:00.000Z', '2026-12-10T22:30:00.000Z', NULL, NULL
    ),
    (
        'req-1015',
        'Degradación de latencia en clúster Kubernetes de producción',
        'Los pods del microservicio de facturación presentan reinicios por límite de memoria OOMKilled.',
        (SELECT id FROM customers WHERE name = 'Clínica Santa Sofía'),
        (SELECT id FROM support_agents WHERE full_name = 'Andrés Martínez'),
        'critical', 'in_progress',
        '2026-12-10T19:05:00.000Z', '2026-12-10T21:00:00.000Z', NULL, NULL
    ),
    (
        'req-1014',
        'Error de redondeo en impuestos IVA en integración SAP',
        'Diferencia de 1 peso en facturas con múltiples ítems exentos y gravados al 19%.',
        (SELECT id FROM customers WHERE name = 'Comercializadora Pacífico'),
        (SELECT id FROM support_agents WHERE full_name = 'Mateo Castillo'),
        'high', 'open',
        '2026-12-10T16:20:00.000Z', '2026-12-10T16:20:00.000Z', NULL, NULL
    ),

    -- Página 2
    (
        'req-1013',
        'Consulta lenta en historial de historias clínicas digitales',
        'La búsqueda por número de documento tarda más de 8 segundos en horas pico.',
        (SELECT id FROM customers WHERE name = 'Salud Integral IPS'),
        (SELECT id FROM support_agents WHERE full_name = 'Laura Gómez'),
        'high', 'resolved',
        '2026-12-10T11:00:00.000Z', '2026-12-10T15:30:00.000Z', '2026-12-10T15:30:00.000Z', NULL
    ),
    (
        'req-1012',
        'Solicitud de ampliación de cuota en bucket S3 de respaldos',
        'Se requiere aumentar el almacenamiento de snapshots nocturnos de 500 GB a 2 TB.',
        (SELECT id FROM customers WHERE name = 'Grupo Logístico del Norte'),
        NULL,
        'low', 'open',
        '2026-12-09T18:45:00.000Z', '2026-12-09T18:45:00.000Z', NULL, NULL
    ),
    (
        'req-1011',
        'Bloqueo de IP en WAF al ejecutar conciliación bancaria',
        'Las reglas de rate-limiting bloquean las peticiones batch desde la sede principal.',
        (SELECT id FROM customers WHERE name = 'Banco Regional de Occidente'),
        (SELECT id FROM support_agents WHERE full_name = 'Valentina Rojas'),
        'critical', 'resolved',
        '2026-12-09T14:10:00.000Z', '2026-12-09T16:00:00.000Z', '2026-12-09T16:00:00.000Z', NULL
    ),
    (
        'req-1010',
        'Desajuste de zona horaria UTC-5 en reportes programados',
        'Los cierres diarios enviados por correo muestran fecha del día siguiente después de las 19:00.',
        (SELECT id FROM customers WHERE name = 'FinTech Andina S.A.S.'),
        (SELECT id FROM support_agents WHERE full_name = 'Carlos Ruiz'),
        'medium', 'in_progress',
        '2026-12-09T09:30:00.000Z', '2026-12-09T13:15:00.000Z', NULL, NULL
    ),
    (
        'req-1009',
        'Actualización de logo corporativo en comprobantes PDF',
        'Cambio de imagen institucional en el encabezado de las órdenes de servicio.',
        (SELECT id FROM customers WHERE name = 'Transportes Rápidos Colombia'),
        (SELECT id FROM support_agents WHERE full_name = 'Carlos Ruiz'),
        'low', 'closed',
        '2026-12-08T17:00:00.000Z', '2026-12-09T10:00:00.000Z', '2026-12-09T09:30:00.000Z', '2026-12-09T10:00:00.000Z'
    ),

    -- Página 3
    (
        'req-1008',
        'Falla en sincronización de inventario offline desde tabletas',
        'Al recuperar conexión 4G en finca, dos movimientos de lote quedaron pendientes en cola.',
        (SELECT id FROM customers WHERE name = 'Agroindustrial del Llano S.A.'),
        (SELECT id FROM support_agents WHERE full_name = 'Laura Gómez'),
        'high', 'in_progress',
        '2026-12-08T15:10:00.000Z', '2026-12-08T18:20:00.000Z', NULL, NULL
    ),
    (
        'req-1001',
        'Falla intermitente en pasarela de pagos PSE',
        'Los usuarios reciben timeout 504 al confirmar transacciones superiores a 2M COP.',
        (SELECT id FROM customers WHERE name = 'FinTech Andina S.A.S.'),
        (SELECT id FROM support_agents WHERE full_name = 'Laura Gómez'),
        'critical', 'open',
        '2026-12-08T14:20:00.000Z', '2026-12-08T14:20:00.000Z', NULL, NULL
    ),
    (
        'req-1007',
        'Configuración de alertas CloudWatch para uso de CPU en RDS',
        'Definir umbral de notificación al 80% sostenido durante 5 minutos en base productiva.',
        (SELECT id FROM customers WHERE name = 'Clínica Santa Sofía'),
        (SELECT id FROM support_agents WHERE full_name = 'Andrés Martínez'),
        'medium', 'resolved',
        '2026-12-07T16:00:00.000Z', '2026-12-08T09:45:00.000Z', '2026-12-08T09:45:00.000Z', NULL
    ),
    (
        'req-1002',
        'Exportación de reportes CSV con codificación UTF-8',
        'Las tildes y eñes aparecen corruptas al abrir el archivo en Excel.',
        (SELECT id FROM customers WHERE name = 'Grupo Logístico del Norte'),
        (SELECT id FROM support_agents WHERE full_name = 'Carlos Ruiz'),
        'medium', 'in_progress',
        '2026-12-07T09:15:00.000Z', '2026-12-08T11:00:00.000Z', NULL, NULL
    ),
    (
        'req-1006',
        'Creación de usuario auditor de solo lectura para revisoría',
        'Habilitar perfil con acceso a consultas de movimientos sin permisos de edición.',
        (SELECT id FROM customers WHERE name = 'Comercializadora Pacífico'),
        NULL,
        'low', 'open',
        '2026-12-06T13:25:00.000Z', '2026-12-06T13:25:00.000Z', NULL, NULL
    ),

    -- Página 4
    (
        'req-1003',
        'Actualización de certificados SSL en subdominio API',
        'Renovación programada de certificado TLS antes del vencimiento trimestral.',
        (SELECT id FROM customers WHERE name = 'Salud Integral IPS'),
        (SELECT id FROM support_agents WHERE full_name = 'Laura Gómez'),
        'high', 'resolved',
        '2026-12-05T16:45:00.000Z', '2026-12-06T10:30:00.000Z', '2026-12-06T10:30:00.000Z', NULL
    ),
    (
        'req-1005',
        'Auditoría de permisos IAM en entorno de pruebas',
        'Revisión trimestral de políticas aplicadas a roles de despliegue automático.',
        (SELECT id FROM customers WHERE name = 'Banco Regional de Occidente'),
        (SELECT id FROM support_agents WHERE full_name = 'Valentina Rojas'),
        'medium', 'closed',
        '2026-12-03T10:00:00.000Z', '2026-12-04T14:20:00.000Z', '2026-12-04T12:00:00.000Z', '2026-12-04T14:20:00.000Z'
    ),
    (
        'req-1004',
        'Solicitud de alta de nuevo certificado SSL',
        'Habilitación inicial de dominio de pruebas para ambiente de certificación.',
        (SELECT id FROM customers WHERE name = 'Comercializadora Pacífico'),
        (SELECT id FROM support_agents WHERE full_name = 'Andrés Martínez'),
        'low', 'closed',
        '2026-12-01T08:00:00.000Z', '2026-12-02T17:10:00.000Z', '2026-12-02T15:00:00.000Z', '2026-12-02T17:10:00.000Z'
    )
ON CONFLICT (id) DO NOTHING;

COMMIT;
