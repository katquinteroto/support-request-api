# ADR 003: Topología de Despliegue en AWS (Producción Objetivo vs. Entorno de Evaluación EC2)

## Estado
Aceptado

## Contexto
Se requiere diseñar una arquitectura cloud escalable y segura en AWS para operar en producción, manteniendo al mismo tiempo un entorno público funcional y verificable en vivo durante la evaluación técnica sin costos elevados de servicios gestionados.

## Decisión
- **Arquitectura Objetivo de Producción:** Distribución estática mediante Amazon S3 (privado con OAC) + CloudFront (TLS 1.3) + AWS WAF; API sobre API Gateway (JWT Cognito) + ECS Fargate/Lambda; bloqueo distribuido en ElastiCache (Redis) y persistencia en Amazon RDS for PostgreSQL Multi-AZ.
- **Entorno de Evaluación en Vivo (**`http://18.116.10.5`**):** Despliegue autocontenido sobre AWS EC2 (Ubuntu 26.04 LTS, AMI `ubuntu-resolute-26.04-amd64-server-20261211`) orquestado con Docker Compose, utilizando Nginx 1.27 como servidor web y proxy reverso (`/api`), Node.js 22 y PostgreSQL 16.

## Consecuencias
- **Positivas:** Permite inspeccionar en vivo la pila completa (UI, API REST, PostgreSQL e idempotencia) con bajo costo operativo, documentando claramente la ruta de evolución hacia alta disponibilidad Multi-AZ.
- **Negativas:** El entorno de demostración en EC2 opera sobre HTTP en IP pública de nodo único, sin terminación TLS ni balanceo multi-zona.
