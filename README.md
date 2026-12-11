# Support Request API — Backend (Node.js + TypeScript)

Servicio REST construido en **Node.js + TypeScript estricto** bajo **Arquitectura Hexagonal**, diseñado para operar como backend de [`support-request-app`](https://github.com/katquinteroto/support-request-app) y desplegarse en **AWS** (App Runner, ECS Fargate o EC2).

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

## Despliegue en AWS

El repositorio incluye un `Dockerfile` multi-etapa optimizado (`node:22-alpine`) listo para desplegar en AWS App Runner, Amazon ECS Fargate o Amazon EC2:

```bash
docker build -t support-request-api .
docker run -p 4000:4000 -e PORT=4000 -e SIMULATED_LATENCY_MS=0 support-request-api
```
