# Support Request API — Backend (Node.js + TypeScript)

Servicio REST construido en **Node.js + TypeScript estricto** bajo **Arquitectura Hexagonal**, diseñado para operar como backend de [`support-request-app`](https://github.com/katquinteroto/support-request-app) y desplegarse en **AWS** (App Runner, ECS Fargate o EC2).

---

## Despliegue en Vivo (AWS EC2)

El sistema completo (Frontend React + Reverse Proxy Nginx, API REST en Node.js/TypeScript y base de datos PostgreSQL 16) se encuentra desplegado y operativo en AWS EC2:

* **Aplicación Web (Frontend + Proxy API):** http://18.116.10.5
* **API REST (Vía Proxy Nginx):** http://18.116.10.5/api/support-requests
* **API REST (Acceso directo puerto 4000):** http://18.116.10.5:4000/support-requests
* **Health Check:** http://18.116.10.5:4000/health

Listado en vivo contra la API REST, con la semilla de PostgreSQL y la solicitud de verificación `req-879b4a52`:

![Mesa de Soporte Tecnológico desplegada en AWS EC2](docs/screenshots/live-aws.png)

### Repositorios Relacionados

* **Frontend (`support-request-app`):** https://github.com/katquinteroto/support-request-app
* **Backend (`support-request-api`):** https://github.com/katquinteroto/support-request-api

---

## Características Principales

* **Arquitectura Hexagonal estricta:** Separación entre dominio puro (`src/domain/`), casos de uso (`src/application/`), adaptadores de persistencia e interfaz HTTP (`src/infrastructure/`).
* **TypeScript estricto y Clean Code:** Compilación con `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess` y `noPropertyAccessFromIndexSignature`; cero `any` y validación de payloads externos sin aserciones inseguras.
* **Idempotencia en mutaciones (**`X-Idempotency-Key`**):** Soporte nativo en `POST /support-requests` y `PATCH /support-requests/:id` para evitar registros duplicados ante reintentos de red.
* **Simulador controlado de latencia y errores HTTP:** Permite probar resiliencia del cliente mediante variables de entorno o cabeceras (`X-Simulate-Latency`, `X-Simulate-Error` para `400`, `404` y `500`).
* **Seguridad HTTP y contenedor listo para AWS:** Validación de tamaño máximo de payload (`16 KB`), cabeceras `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Cache-Control: no-store`, endpoint `/health` y cierre limpio ante `SIGTERM`/`SIGINT`.

---

## Endpoints Disponibles

| Método | Ruta | Descripción | Cabeceras clave |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Verificación de estado para AWS Load Balancer / App Runner | — |
| `GET` | `/support-requests` | Listado paginado con filtros (`search`, `status`, `priority`, `sortBy`, `sortOrder`, `page`, `pageSize`) | `X-Simulate-Latency`, `X-Simulate-Error` |
| `GET` | `/support-requests/:id` | Consulta de detalle por identificador | `X-Simulate-Latency`, `X-Simulate-Error` |
| `POST` | `/support-requests` | Creación idempotente de solicitud | `X-Idempotency-Key` (obligatoria) |
| `PATCH` | `/support-requests/:id` | Actualización idempotente de estado, prioridad o responsable | `X-Idempotency-Key` (obligatoria) |

---

## Ejecución Local

```bash
npm install
npm run dev
```

El servidor inicia por defecto en http://localhost:4000.

---

## Variables de Entorno

| Variable | Valor por defecto | Descripción |
| :--- | :--- | :--- |
| `PORT` | `4000` | Puerto de escucha HTTP |
| `SIMULATED_LATENCY_MS` | `150` | Latencia artificial por petición en milisegundos (0 para desactivar) |
| `FAILURE_RATE_500` | `0` | Probabilidad entre 0 y 1 de fallos 500 aleatorios |
| `ALLOWED_ORIGIN` | `*` | Origen CORS permitido (en producción, dominio de CloudFront/Amplify) |

---

## Ejemplos de Prueba (curl)

```bash
# 1. Listar solicitudes filtradas
curl "http://localhost:4000/support-requests?status=open&page=1&pageSize=5"

# 2. Crear solicitud con clave de idempotencia
curl -X POST http://localhost:4000/support-requests \
  -H "Content-Type: application/json" \
  -H "X-Idempotency-Key: idem-test-12345" \
  -d '{
    "title": "Fallo en sincronización de inventario",
    "description": "El proceso batch retorna error 504 tras superar 500 registros.",
    "customer": "Logística Andina S.A.",
    "priority": "high"
  }'

# 3. Simular error HTTP 500 y latencia de 800 ms
curl -i http://localhost:4000/support-requests \
  -H "X-Simulate-Error: 500" \
  -H "X-Simulate-Latency: 800"
```

---

## Pruebas de Resiliencia, Simulación de Fallos HTTP y Validación de Idempotencia

El backend incluye mecanismos deterministas y probabilísticos para verificar que el cliente web (`support-request-app`) preserve borradores locales y reintente mutaciones de forma segura sin duplicar registros en PostgreSQL.

### 1. Simulación determinista por cabecera (`X-Simulate-Error`)

Permite forzar respuestas HTTP `400`, `404` o `500` antes de ejecutar lógica de negocio o escritura en base de datos:

```bash
# Simular caída del servidor (HTTP 500) en lectura
curl -i http://localhost:4000/support-requests \
  -H "X-Simulate-Error: 500"

# Simular fallo HTTP 500 al crear una solicitud (sin escritura parcial en PostgreSQL)
curl -i -X POST http://localhost:4000/support-requests \
  -H "Content-Type: application/json" \
  -H "X-Idempotency-Key: idem-test-500-01" \
  -H "X-Simulate-Error: 500" \
  -d '{
    "title": "Prueba de resiliencia ante fallo 500",
    "description": "Verificando que el backend rechaza con 500 y no persiste registros incompletos.",
    "customer": "FinTech Andina S.A.S.",
    "priority": "high"
  }'
```

### 2. Prueba End-to-End con Frontend y PostgreSQL (`FAILURE_RATE_500`)

Para comprobar el flujo completo de recuperación desde la interfaz de usuario:

1. Activar inyección de fallos transitorios (50 % de probabilidad):

```bash
FAILURE_RATE_500=0.5 docker compose up -d api
```

2. Ejecutar el flujo en el navegador (`http://localhost:5173` con `VITE_USE_MOCK=false`):

- Abrir las DevTools (Network), pulsar **+ Nueva solicitud** y enviar el formulario.
- Cuando la petición responda `500 Internal Server Error`, confirmar que el formulario conserva los datos ingresados y registrar el valor de la cabecera `X-Idempotency-Key`.
- Reintentar el envío hasta obtener `201 Created` y verificar que el cliente reutilizó exactamente la misma `X-Idempotency-Key`.

3. Verificar unicidad en PostgreSQL y restaurar operación normal:

```bash
docker exec support-postgres psql -U support_user -d support_db \
  -c "SELECT id, title, status, created_at FROM support_requests ORDER BY created_at DESC LIMIT 5;"

FAILURE_RATE_500=0 docker compose up -d api
```

### 3. Verificación directa de Idempotencia (`X-Idempotency-Key`)

Al enviar dos peticiones `POST` idénticas con la misma clave de idempotencia, la segunda devuelve `201 Created` con el mismo `id` original sin insertar una fila adicional:

```bash
curl -s -X POST http://localhost:4000/support-requests \
  -H "Content-Type: application/json" \
  -H "X-Idempotency-Key: idem-unique-check-99" \
  -d '{
    "title": "Validación de unicidad en PostgreSQL",
    "description": "Confirmación de respuesta idempotente ante reintentos de red.",
    "customer": "FinTech Andina S.A.S.",
    "priority": "medium"
  }'
```

---

## Despliegue en AWS

El repositorio incluye un `Dockerfile` multi-etapa optimizado (`node:22-alpine`) listo para desplegar en AWS App Runner, Amazon ECS Fargate o Amazon EC2:

```bash
docker build -t support-request-api .
docker run -p 4000:4000 -e PORT=4000 -e SIMULATED_LATENCY_MS=0 support-request-api
```
