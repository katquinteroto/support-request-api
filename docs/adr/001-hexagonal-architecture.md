# ADR 001: Adopción de Arquitectura Hexagonal (Ports & Adapters) y TypeScript Estricto

## Estado
Aceptado

## Contexto
La aplicación de gestión de solicitudes de soporte requiere desacoplar las reglas de negocio (validación de campos, transiciones válidas de estado e invariantes de dominio) tanto del framework de interfaz (React) como del origen de datos (adaptador en memoria para pruebas autónomas o API REST respaldada por PostgreSQL).

## Decisión
Se estructura el proyecto en cuatro capas concéntricas con inversión de dependencias mediante puertos (`SupportRequestPort`):
- **Dominio (**`src/domain`**):** Entidades, invariantes (`canTransitionStatus`, `validateCreateRequest`, `validateUpdateRequest`) y errores tipados (`DomainError`) sin dependencias externas.
- **Aplicación (**`src/application`**):** Casos de uso (`List`, `Get`, `Create`, `Update`) orquestados contra interfaces.
- **Infraestructura (**`src/infrastructure`**):** Implementaciones concretas (`HttpSupportRequestAdapter`, `InMemorySupportRequestAdapter`) ensambladas en el Composition Root (`container.ts`).
- **Presentación (**`src/presentation`**):** Componentes React y hooks resilientes (`AbortController`), con fronteras validadas automáticamente por ESLint y compilación con `strict: true`, `exactOptionalPropertyTypes: true` y `noUncheckedIndexedAccess: true`.

## Consecuencias
- **Positivas:** Permite conmutar entre modo Mock y API REST mediante variables de entorno (`VITE_USE_MOCK`) sin modificar componentes ni casos de uso, y facilita pruebas unitarias deterministas.
- **Negativas:** Mayor cantidad de archivos y contratos explícitos de mapeo DTO-Dominio frente a una arquitectura acoplada a llamadas `fetch` en componentes.
