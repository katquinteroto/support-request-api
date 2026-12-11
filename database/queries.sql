-- =============================================================================
-- Consultas Analíticas y Operativas — PostgreSQL
-- =============================================================================

-- -----------------------------------------------------------------------------
-- CONSULTA 1: Distribución de solicitudes por estado y prioridad (con subtotales)
-- Útil para tableros ejecutivos y detección temprana de cuellos de botella.
-- -----------------------------------------------------------------------------
SELECT
    COALESCE(status, 'TOTAL_GENERAL')   AS estado,
    COALESCE(priority, 'SUBTOTAL')      AS prioridad,
    COUNT(*)                            AS total_solicitudes,
    ROUND(
        100.0 * COUNT(*) / NULLIF(SUM(COUNT(*)) FILTER (WHERE status IS NOT NULL AND priority IS NOT NULL) OVER (), 0),
        2
    )                                   AS porcentaje_sobre_total
FROM support_requests
GROUP BY ROLLUP (status, priority)
ORDER BY
    GROUPING(status),
    status,
    GROUPING(priority),
    CASE priority
        WHEN 'critical' THEN 1
        WHEN 'high'     THEN 2
        WHEN 'medium'   THEN 3
        WHEN 'low'      THEN 4
        ELSE 5
    END;


-- -----------------------------------------------------------------------------
-- CONSULTA 2: Solicitudes activas (open / in_progress) que superan el umbral
-- de SLA según su prioridad, ordenadas por mayor criticidad y antigüedad.
-- -----------------------------------------------------------------------------
WITH sla_thresholds AS (
    SELECT 'critical'::VARCHAR AS priority, INTERVAL '4 hours'  AS max_response_time UNION ALL
    SELECT 'high'::VARCHAR,               INTERVAL '12 hours' UNION ALL
    SELECT 'medium'::VARCHAR,             INTERVAL '24 hours' UNION ALL
    SELECT 'low'::VARCHAR,                INTERVAL '72 hours'
)
SELECT
    sr.id                                                   AS solicitud_id,
    sr.title                                                AS titulo,
    c.name                                                  AS cliente,
    c.sla_tier                                              AS nivel_contrato,
    sr.priority                                             AS prioridad,
    sr.status                                               AS estado,
    COALESCE(sa.full_name, 'Sin asignar')                   AS responsable,
    sr.created_at                                           AS fecha_creacion,
    ROUND(EXTRACT(EPOCH FROM (NOW() - sr.created_at)) / 3600.0, 2) AS horas_abierta,
    ROUND(EXTRACT(EPOCH FROM st.max_response_time) / 3600.0, 2)    AS sla_horas_objetivo
FROM support_requests sr
INNER JOIN customers c
    ON c.id = sr.customer_id
INNER JOIN sla_thresholds st
    ON st.priority = sr.priority
LEFT JOIN support_agents sa
    ON sa.id = sr.assigned_to_id
WHERE sr.status IN ('open', 'in_progress')
  AND (NOW() - sr.created_at) > st.max_response_time
ORDER BY
    CASE sr.priority
        WHEN 'critical' THEN 1
        WHEN 'high'     THEN 2
        WHEN 'medium'   THEN 3
        ELSE 4
    END ASC,
    sr.created_at ASC;


-- -----------------------------------------------------------------------------
-- CONSULTA 3: Tiempo promedio y percentil 90 de resolución (MTTR en horas)
-- por prioridad durante los últimos 90 días.
-- -----------------------------------------------------------------------------
SELECT
    priority                                                                        AS prioridad,
    COUNT(*)                                                                        AS tickets_resueltos,
    ROUND(AVG(EXTRACT(EPOCH FROM (resolved_at - created_at)) / 3600.0)::NUMERIC, 2) AS mttr_promedio_horas,
    ROUND(
        PERCENTILE_CONT(0.90) WITHIN GROUP (
            ORDER BY EXTRACT(EPOCH FROM (resolved_at - created_at)) / 3600.0
        )::NUMERIC,
        2
    )                                                                               AS p90_resolucion_horas,
    ROUND(MIN(EXTRACT(EPOCH FROM (resolved_at - created_at)) / 3600.0)::NUMERIC, 2) AS minimo_horas,
    ROUND(MAX(EXTRACT(EPOCH FROM (resolved_at - created_at)) / 3600.0)::NUMERIC, 2) AS maximo_horas
FROM support_requests
WHERE resolved_at IS NOT NULL
  AND resolved_at >= NOW() - INTERVAL '90 days'
GROUP BY priority
ORDER BY
    CASE priority
        WHEN 'critical' THEN 1
        WHEN 'high'     THEN 2
        WHEN 'medium'   THEN 3
        ELSE 4
    END;


-- -----------------------------------------------------------------------------
-- CONSULTA 4: Productividad y carga operativa por agente de soporte activo
-- Muestra tickets abiertos, en progreso, resueltos/cerrados y tasa de cierre.
-- -----------------------------------------------------------------------------
SELECT
    sa.id                                                                       AS agente_id,
    sa.full_name                                                                AS agente,
    sa.team                                                                     AS equipo,
    COUNT(sr.id)                                                                AS total_asignadas,
    COUNT(sr.id) FILTER (WHERE sr.status = 'open')                              AS abiertas,
    COUNT(sr.id) FILTER (WHERE sr.status = 'in_progress')                       AS en_progreso,
    COUNT(sr.id) FILTER (WHERE sr.status IN ('resolved', 'closed'))             AS finalizadas,
    COALESCE(
        ROUND(
            100.0 * COUNT(sr.id) FILTER (WHERE sr.status IN ('resolved', 'closed'))
            / NULLIF(COUNT(sr.id), 0),
            2
        ),
        0.00
    )                                                                           AS tasa_resolucion_pct
FROM support_agents sa
LEFT JOIN support_requests sr
    ON sr.assigned_to_id = sa.id
WHERE sa.is_active = TRUE
GROUP BY sa.id, sa.full_name, sa.team
ORDER BY finalizadas DESC, en_progreso DESC, sa.full_name ASC;


-- -----------------------------------------------------------------------------
-- CONSULTA 5: Tendencia mensual de solicitudes creadas vs. cerradas y variación
-- porcentual mes a mes (MoM) utilizando CTE y función de ventana LAG().
-- -----------------------------------------------------------------------------
WITH monthly_metrics AS (
    SELECT
        DATE_TRUNC('month', created_at)::DATE                       AS mes,
        COUNT(*)                                                    AS creadas,
        COUNT(*) FILTER (WHERE status IN ('resolved', 'closed'))    AS resueltas_o_cerradas,
        COUNT(*) FILTER (WHERE priority = 'critical')               AS criticas
    FROM support_requests
    GROUP BY DATE_TRUNC('month', created_at)::DATE
)
SELECT
    mes,
    creadas,
    resueltas_o_cerradas,
    criticas,
    LAG(creadas) OVER (ORDER BY mes)                                AS creadas_mes_anterior,
    CASE
        WHEN LAG(creadas) OVER (ORDER BY mes) IS NULL OR LAG(creadas) OVER (ORDER BY mes) = 0
            THEN NULL
        ELSE ROUND(
            100.0 * (creadas - LAG(creadas) OVER (ORDER BY mes))
            / LAG(creadas) OVER (ORDER BY mes),
            2
        )
    END                                                             AS variacion_mom_pct
FROM monthly_metrics
ORDER BY mes DESC;
