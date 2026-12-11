# ADR 002: Estrategia de Idempotencia (`X-Idempotency-Key`) y Resiliencia en Red

## Estado
Aceptado

## Contexto
En operaciones de creación y actualización de solicitudes de soporte, las intermitencias de red o los dobles clics del usuario pueden provocar reintentos que dupliquen registros o generen estados inconsistentes. Adicionalmente, el sistema debe tolerar fallos HTTP 500 simulados o reales sin corromper el estado de la interfaz.

## Decisión
1. **Idempotencia en mutaciones:** El cliente genera un identificador único por intención de escritura y lo envía en la cabecera `X-Idempotency-Key`. El backend persiste la llave junto con el hash del payload y la respuesta serializada en PostgreSQL dentro de una transacción ACID; los reintentos con la misma llave devuelven la respuesta original sin duplicar filas.
2. **Cancelación de lecturas concurrentes:** Los filtros y cambios de paginación cancelan solicitudes previas en vuelo mediante `AbortController` para evitar condiciones de carrera (*stale responses*).
3. **Simulación controlada de fallos:** Se soporta la cabecera `X-Simulate-Error: 500` para verificar degradación elegante y recuperación mediante reintento manual.

## Consecuencias
- **Positivas:** Protección frente a duplicidad de tickets ante reintentos y experiencia de usuario consistente durante fallos transitorios.
- **Negativas:** Requiere almacenamiento adicional para el registro de claves de idempotencia y validación de conflictos si se reutiliza una clave con distinto cuerpo de petición.
