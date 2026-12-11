# Support Request API — Backend (Node.js + TypeScript)

Servicio REST construido en **Node.js + TypeScript estricto** bajo **Arquitectura Hexagonal**, diseñado para operar como backend de [`support-request-app`](https://github.com/katquinteroto/support-request-app) y desplegarse en **AWS** (App Runner, ECS Fargate o EC2).

---

## Despliegue en Vivo (AWS)

El frontend estático sale de un bucket S3 privado en `us-east-2` a través de Amazon CloudFront con Origin Access Control (OAC). La API y PostgreSQL 16 siguen en la instancia EC2 `i-0b350138f5e176275` (`support-request-prod`, IP `18.116.10.5`). El acceso público al puerto `4000` está cerrado: el security group `sg-04cadd11c64396c6f` solo admite ese puerto desde la prefix list `pl-06558ebbba1411a15` (rangos de salida `API_GATEWAY` de `us-east-2`). Amazon API Gateway HTTP API (`yujfwkeaea`) hace de `HTTP_PROXY` hacia `http://18.116.10.5:4000`. CloudFront sigue reenviando `/api/*` a Nginx en el puerto `80`.

* **Aplicación web (HTTPS):** https://d4wv0dn726zfo.cloudfront.net
* **API REST a través de CloudFront:** https://d4wv0dn726zfo.cloudfront.net/api/support-requests
* **API REST a través de API Gateway (JWT):** https://yujfwkeaea.execute-api.us-east-2.amazonaws.com/production/support-requests
* **Health Check público (API Gateway):** https://yujfwkeaea.execute-api.us-east-2.amazonaws.com/production/health
* **Login y registro (Hosted UI):** https://support-request-352031151246.auth.us-east-2.amazoncognito.com/login?client_id=1npi8us845kqe23bhp96shba6j&response_type=code&scope=openid+email&redirect_uri=https%3A%2F%2Fd4wv0dn726zfo.cloudfront.net%2F
* **Aplicación en la instancia (HTTP):** http://18.116.10.5
* **API REST vía Nginx en la instancia:** http://18.116.10.5/api/support-requests

El stage `production` tiene despliegue automático, throttling de burst `100` y `50` solicitudes por segundo, y access logs en `/aws/apigateway/support-request-http-api` (retención de 14 días). Esos rangos de API Gateway cambian; si el proxy deja de llegar a la instancia, hay que refrescar la prefix list con el `ip-ranges.json` vigente.

El user pool de Cognito `us-east-2_AeGTJV775` usa el email como atributo de login. El app client `1npi8us845kqe23bhp96shba6j` (`support-request-web`) no tiene secret: el flujo programático es SRP (`ALLOW_USER_SRP_AUTH`) y la Hosted UI usa el grant de código de autorización con PKCE (`openid` y `email`). La contraseña exige 12 caracteres con mayúsculas, minúsculas, números y símbolos, y el MFA con aplicación de autenticación está activo. El autorizador JWT `cognito-jwt` protege `ANY /` y `ANY /{proxy+}`. `ANY /health` queda sin autorizador. Las peticiones protegidas envían `Authorization: Bearer` con el ID token o el access token de ese client. El emisor es `https://cognito-idp.us-east-2.amazonaws.com/us-east-2_AeGTJV775`. Los callbacks registrados son `https://d4wv0dn726zfo.cloudfront.net` y `http://localhost:5173`.

El bucket `support-request-frontend-352031151246` tiene Block Public Access, cifrado SSE-S3 y static website hosting con `index.html`. CloudFront (`EKNSV974I6N5X`, OAC `E2KU09N7TPPYKF`) usa el endpoint REST del bucket, no el endpoint de website: OAC no firma ese endpoint, y el acceso público directo responde `403`. La política del bucket admite `s3:GetObject` solo desde `cloudfront.amazonaws.com`, condicionado al ARN de esta distribución y al proyecto. HTTP redirige a HTTPS. El certificado es el predeterminado de `*.cloudfront.net`; el proyecto no tiene dominio ni certificado en ACM.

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

## Requisitos Previos

* **Node.js:** v22.0.0 o superior (`npm` v10+)
* **PostgreSQL:** v16+ (local o mediante contenedor Docker)
* **Docker y Docker Compose:** v2.20+ (para ejecución orquestada con base de datos y semilla)

## Instalación

```bash
git clone https://github.com/katquinteroto/support-request-api.git
cd support-request-api
npm install
cp .env.example .env
```

Edita `.env` antes de arrancar. Si omites `DATABASE_URL`, la API usa el repositorio en memoria.

## Ejecución Local

```bash
npm install
npm run dev
```

El servidor inicia por defecto en http://localhost:4000.

## Comandos de Ejecución y Pruebas

| Comando | Descripción |
| :--- | :--- |
| `npm run dev` | Inicia el servidor HTTP en modo desarrollo (http://localhost:4000) |
| `npm test` | Ejecuta la suite automatizada con Vitest (`vitest run`) |
| `npm run typecheck` | Valida el tipado estricto con TypeScript (`tsc --noEmit`) |
| `npm run lint` | Ejecuta el análisis estático de código y reglas de arquitectura |
| `npm run build` | Compila el código TypeScript a JavaScript productivo en `dist/` |
| `docker compose up --build -d` | Levanta la API junto con PostgreSQL 16 y el dataset semilla inicial |

---

## Variables de Entorno (sin secretos reales)

| Variable | Valor por defecto / Ejemplo seguro | Descripción |
| :--- | :--- | :--- |
| `PORT` | `4000` | Puerto de escucha HTTP del servidor |
| `DATABASE_URL` | `postgres://app_user:changeme@localhost:5432/support_db` | Cadena de conexión a PostgreSQL 16. Si se omite, usa almacenamiento en memoria. Con Docker Compose el puerto publicado en el host es `5433` |
| `DATABASE_SSL` | `false` | Usa SSL hacia PostgreSQL cuando el valor es `true` |
| `SIMULATED_LATENCY_MS` | `100` | Latencia artificial por petición en milisegundos (`0` para desactivar). Compose fija `80` |
| `FAILURE_RATE_500` | `0` | Probabilidad entre 0 y 1 de fallos HTTP 500 aleatorios |
| `ALLOWED_ORIGIN` | `*` | Origen CORS permitido. El despliegue en vivo deja `*` para que respondan CloudFront, la IP de la instancia y API Gateway |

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

---

## Decisiones Técnicas

* **Servidor HTTP nativo de Node.js (`node:http`) frente a frameworks externos (Express, Fastify o NestJS):** Se eligió `node:http` con enrutamiento tipado y validación estricta de esquemas sin dependencias externas para reducir la superficie de ataque, minimizar el tamaño de la imagen Docker (`node:22-alpine`) y mantener control total sobre cabeceras de seguridad, límites de payload (16 KB), `X-Idempotency-Key` y cierre elegante (`SIGTERM`/`SIGINT`).
* **Persistencia dual (PostgreSQL 16 con `pg` + repositorio en memoria):** Permite ejecutar el servicio con transacciones ACID e idempotencia persistente en producción o Docker, o levantarlo de forma autónoma sin motor externo cuando no se define `DATABASE_URL`.
* **Suite de pruebas con Vitest:** `npm test` ejecuta `vitest run`. Vitest está en `devDependencies`, así que la imagen de producción (`npm ci --omit=dev`) no lo incluye, y las pruebas siguen siendo deterministas y rápidas.

## Limitaciones Actuales

* **Tramos internos en HTTP:** API Gateway termina TLS hacia el cliente y llama a la instancia por `http://18.116.10.5:4000`. El puerto `4000` no acepta `0.0.0.0/0`. CloudFront → Nginx (`/api` en el puerto `80`) también va en HTTP, porque el puerto `443` de la instancia no presenta certificado. El frontend público usa el certificado predeterminado de `*.cloudfront.net` (mínimo TLS 1.0), sin dominio propio ni certificado en ACM.
* **Sin roles:** API Gateway exige un JWT de Cognito en todas las rutas salvo `/health`. No hay grupos ni permisos por rol. CloudFront (`/api`) y Nginx en el puerto `80` no validan ese token.
* **Idempotencia acoplada a instancia única:** Las llaves `X-Idempotency-Key` se validan contra la instancia local o PostgreSQL, sin un almacén distribuido compartido entre múltiples réplicas.

## Mejoras Futuras

* **Autorización por rol:** Grupos de Cognito y comprobación de `cognito:groups` en el backend para restringir transiciones de estado según el rol del agente.
* **Caché distribuido de idempotencia:** Incorporar Amazon ElastiCache (Redis) con TTL automático para coordinar llaves `X-Idempotency-Key` en despliegues horizontales multi-contenedor.
* **Dominio propio y perímetro:** Certificado público de ACM en `us-east-1` para CloudFront, política TLS 1.2 o superior, y una web ACL de AWS WAF. AWS Shield no está disponible en el plan Free del proyecto.
