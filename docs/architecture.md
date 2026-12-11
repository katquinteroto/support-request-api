# Arquitectura del Sistema — Mesa de Soporte Tecnológico

## 1. Arquitectura Hexagonal (Ports & Adapters) en Frontend

El cliente web está estructurado bajo **Arquitectura Hexagonal** en TypeScript estricto (`strict: true`, `exactOptionalPropertyTypes: true`, `noUncheckedIndexedAccess: true`), aislando por completo las reglas de negocio respecto a React, `fetch` o mecanismos de almacenamiento:

```mermaid
flowchart LR
    subgraph Presentation["Capa de Presentación (React)"]
        UI["SupportDashboardPage<br/>CreateRequestModal<br/>RequestDetailDrawer"]
        Hooks["useSupportRequests (AbortController)<br/>useRequestMutation (Idempotency)"]
        Ctx["UseCasesContext"]
    end

    subgraph Application["Capa de Aplicación"]
        UC["Casos de Uso<br/>List / Get / Create / Update"]
        Port["<<Interface>><br/>SupportRequestPort"]
    end

    subgraph Domain["Capa de Dominio (Pura)"]
        Model["SupportRequest<br/>canTransitionStatus()"]
        Val["validateCreateRequest()<br/>validateUpdateRequest()"]
        Err["DomainError"]
    end

    subgraph Infrastructure["Capa de Infraestructura"]
        DI["Composition Root (container.ts)"]
        Http["HttpSupportRequestAdapter"]
        Mock["InMemorySupportRequestAdapter"]
    end

    UI --> Hooks --> Ctx --> UC
    UC --> Model
    UC --> Val
    UC --> Err
    UC --> Port
    Http -. implementa .-> Port
    Mock -. implementa .-> Port
    DI --> Http
    DI --> Mock
    DI --> UC
```

## 2. Arquitectura de Despliegue en AWS

> **Nota sobre entornos:** El siguiente diagrama ilustra la **arquitectura objetivo de producción en AWS** diseñada para alta disponibilidad, escalabilidad automática y tolerancia a fallos. Para efectos de evaluación en vivo sin costos adicionales de servicios gestionados, el sistema se encuentra actualmente desplegado y operativo en **http://18.116.10.5** sobre una instancia **AWS EC2 (Ubuntu 26.04 LTS / AMI `ubuntu-resolute-26.04-amd64-server-20261211`)** orquestada con **Docker Compose**, **Nginx 1.27** (proxy reverso y servidor de estáticos), **Node.js 22** y **PostgreSQL 16**.

### Arquitectura Objetivo de Producción (AWS)

```mermaid
flowchart TB
    User["Usuario / Agente de Soporte<br/>(Navegador SPA)"]

    subgraph Edge["Capa Perimetral y Seguridad"]
        R53["Amazon Route 53<br/>(DNS)"]
        CF["Amazon CloudFront<br/>(CDN + TLS 1.3)"]
        WAF["AWS WAF<br/>(Rate Limiting & OWASP)"]
    end

    subgraph Frontend["Hosting Frontend"]
        S3["Amazon S3<br/>(Bucket Privado OAC — Assets dist/)"]
    end

    subgraph VPC["VPC Privada — API y Procesamiento"]
        APIGW["Amazon API Gateway<br/>(REST / HTTP API + JWT Cognito)"]
        Compute["AWS Lambda / ECS Fargate<br/>(Servicio de Solicitudes)"]
        Redis["Amazon ElastiCache (Redis)<br/>(Lock distribuido X-Idempotency-Key)"]
        RDS["Amazon RDS for PostgreSQL<br/>(Multi-AZ + Read Replica)"]
    end

    subgraph Obs["Observabilidad"]
        CW["Amazon CloudWatch<br/>(Logs, Métricas y Alarmas)"]
    end

    User --> R53 --> CF --> WAF
    WAF --> S3
    WAF --> APIGW --> Compute
    Compute --> Redis
    Compute --> RDS
    Compute -.-> CW
    APIGW -.-> CW
```

## 3. Flujo de Resiliencia e Idempotencia en el Cliente

```mermaid
sequenceDiagram
    actor Agente
    participant Modal as CreateRequestModal
    participant Hook as useRequestMutation
    participant UC as CreateSupportRequestUseCase
    participant Repo as SupportRequestPort (HTTP / Mock)

    Agente->>Modal: Diligencia formulario y pulsa "Crear"
    Modal->>Hook: submitCreate(draft)
    Note over Hook: Genera UUID v4 (key_1) en keyRef
    Hook->>UC: execute(draft, key_1, signal)
    UC->>Repo: create(sanitized, key_1, signal)
    Repo--xUC: Error HTTP 500 / Timeout
    UC--xHook: DomainError (NETWORK_FAILURE)
    Note over Hook,Modal: Conserva key_1 y mantiene draft intacto
    Hook-->>Modal: Muestra alerta y botón "Reintentar guardado"
    Agente->>Modal: Pulsa "Reintentar guardado"
    Modal->>Hook: submitCreate(draft)
    Hook->>UC: execute(draft, key_1, signal)
    UC->>Repo: create(sanitized, key_1, signal)
    Repo-->>UC: 201 Created (SupportRequest)
    UC-->>Hook: SupportRequest
    Note over Hook: Rota keyRef a nueva UUID (key_2)
    Hook-->>Modal: Cierra modal y refresca listado
```

## 4. Registro de Decisiones de Arquitectura (ADR)

### ADR-001: Arquitectura Hexagonal con Composition Root intercambiabile

- **Contexto:** La aplicación debe operar de forma autónoma con datos simulados realistas y conmutar hacia una API REST real sin modificar componentes ni lógica de negocio.
- **Decisión:** Definir `SupportRequestPort` en `application/` e inyectar `InMemorySupportRequestAdapter` o `HttpSupportRequestAdapter` desde `src/infrastructure/di/container.ts` según `VITE_USE_MOCK`.
- **Consecuencia:** Permite probar el sistema completo sin backend activo y asegura que los cambios de contrato HTTP queden encapsulados en un único adaptador.

### ADR-002: Cancelación cooperativa con AbortController en listados

- **Contexto:** Al escribir en el buscador o alternar filtros de estado/prioridad rápidamente, respuestas tardías pueden sobrescribir resultados más recientes (race conditions).
- **Decisión:** `useSupportRequests` aplica un debounce de 250 ms y crea un `AbortController` por ciclo de consulta, abortando la petición anterior en el cleanup del efecto e ignorando `AbortError`.
- **Consecuencia:** La UI siempre refleja el último estado de filtros seleccionado y libera conexiones HTTP innecesarias.

### ADR-003: Idempotencia controlada por clave persistente en reintentos

- **Contexto:** Un fallo HTTP 500 o corte de red durante el guardado puede dejar al usuario sin certeza de si la solicitud fue procesada.
- **Decisión:** `useRequestMutation` mantiene la misma `X-Idempotency-Key` en una referencia (`useRef`) tras un fallo y conserva el borrador del formulario; la clave solo se regenera cuando la operación finaliza con éxito o cuando el usuario edita los campos.
- **Consecuencia:** Los reintentos ante fallos transitorios son seguros y no generan tickets duplicados.

---

## 5. Auditoría Técnica y Mejoras de Ingeniería Incorporadas

Durante el desarrollo iterativo por Pull Requests se ejecutaron auditorías estáticas y de arquitectura (`npm run audit` + `eslint` + `tsc -b`) para garantizar que el código mantuviera calidad de producción:

### 5.1. Matriz de Cumplimiento Arquitectónico y de Tipos

| Dimensión | Regla Verificada | Mecanismo de Control |
| :--- | :--- | :--- |
| **Pureza del Dominio** | `src/domain/` no importa React, HTTP ni utilidades de infraestructura | Reglas `no-restricted-imports` en ESLint y validación en script de auditoría |
| **Seguridad de Tipos** | Cero `: any`, `as any`, `Record<string, any>`, `@ts-ignore` ni aserciones `!` | `tsconfig.app.json` con `strict`, `exactOptionalPropertyTypes` y `noUncheckedIndexedAccess` |
| **Frontera JSON** | Validación estructural de respuestas HTTP antes de entrar al dominio | Type guards (`isSupportRequest`, `isPaginatedSupportRequests`) sobre `unknown` en `HttpSupportRequestAdapter` |
| **Cancelación Cooperativa** | Prevención de *race conditions* en búsquedas rápidas y desmontajes | `AbortController` por efecto en `useSupportRequests` y limpieza `abort()` en `useEffect` de `useRequestMutation` |
| **Idempotencia Concurrente** | Protección contra doble envío simultáneo con la misma clave | Reserva anticipada de `X-Idempotency-Key` en mapa `inFlight` antes de operaciones asíncronas |
| **Inmutabilidad Defensiva** | Prevención de mutaciones accidentales sobre el estado almacenado | Propiedades `readonly` en contratos y copias defensivas en lecturas del adaptador |

### 5.2. Evolución y Refinamientos Aplicados en Revisiones de Código

1. **Sanitización transversal en mutaciones:** se unificó la limpieza de espacios (`trim()`) y validación de longitud (`validateLength`) tanto en `CreateSupportRequestUseCase` como en `UpdateSupportRequestUseCase`, manteniendo la complejidad ciclomática por debajo del umbral configurado en ESLint.
2. **Propagación completa de `AbortSignal`:** se extendió la firma de `SupportRequestPort` para que tanto las lecturas (`list`, `getById`) como las mutaciones (`create`, `update`) acepten `signal?: AbortSignal` y cancelen peticiones al desmontar diálogos.
3. **Resiliencia verificada en integración:** se añadieron pruebas automatizadas en `tests/integration/` que simulan fallos HTTP `500` tanto en alta como en edición, demostrando que los campos diligenciados permanecen intactos y que el reintento envía exactamente el mismo UUID en `X-Idempotency-Key`.
