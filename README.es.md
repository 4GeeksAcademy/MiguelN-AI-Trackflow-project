# Proyecto de Compañía - Ingeniería de IA — Plantilla para estudiantes

[![4Geeks Academy](https://img.shields.io/badge/4Geeks-Academy-blue)](https://4geeksacademy.com)
[![AI Engineering](https://img.shields.io/badge/track-AI%20Engineering-green)](https://4geeksacademy.com/es/programas-de-carrera/ingenieria-ia)

_Plantilla base para proyectos transversales del Programa de Carrera en Ingeniería de IA — 4Geeks Academy._

_Las instrucciones están [disponibles en inglés](./README.md)._

---

## Propósito

Este repositorio es la **plantilla de inicio** para los proyectos transversales. Trabajarás con escenarios de empresas reales (Brasaland, TrackFlow, Nexova) construyendo entregables que se corresponden con los hitos del curso (Web, Programación, Backend, Telemetría, RAG, Agentes, Workflows, Tiempo real).

- **Crea una plantilla** a partir de este repo (no clones el repositorio específico del hito).
- Lee tu archivo **CONTEXT** de la empresa asignada — define datos de dominio, campos y restricciones.
- Usa la carpeta **skills/** para que los agentes de IA te asistan de forma coherente.

---

## Estructura del repositorio

```text
ai-engineering-project-template/
├── README.es.md              # Este archivo
├── AGENTS.md                 # Índice para agentes de IA: qué skills existen y cuándo usarlas (lo añadirás en el futuro)
├── CONTEXT.md                # Contexto de tu empresa (Brasaland | TrackFlow | Nexova) — añadir tras la asignación
├── apps/                     # Tus aplicaciones (web, API, dashboards)
├── packages/
│   └── shared-types/         # Tipos TypeScript/JSON compartidos entre apps
├── pipelines/
│   └── data/                 # ETL, ingesta o configs/scripts de pipelines de datos
└── skills/                   # Skills de agentes (SKILL.md + ejemplos, scripts, plantillas opcionales)
    ├── research/
    ├── data-analysis/
    ├── web-scraping/
    ├── code-review/
    └── math-reasoning/
```

---

## Cómo empezar

1. Haz **fork** de este repositorio a tu cuenta de GitHub.
2. **Clona** tu fork (o ábrelo en GitHub Codespaces).
3. **Añade tu CONTEXT**: copia el `CONTEXT-<empresa>.md` de tu empresa asignada en la raíz como `CONTEXT.md`.
4. **Lee** `AGENTS.md` para saber qué skills tienes disponibles al trabajar con IA.
5. **Construye** los entregables de cada hito dentro de `apps/`, reutilizando `packages/shared-types` y `pipelines/data` cuando convenga.

## Navegar por el backoffice

Cada módulo se alcanza con clics desde el inicio del backoffice (`uis/backoffice`, <http://localhost:3001>). El inicio es un panel con una tarjeta por sección, y la cabecera tiene las mismas secciones como menús. Ambos salen de un único catálogo, `uis/backoffice/lib/navigation.ts`; `tests/frontend/backoffice/navigation.test.ts` falla si una página no tiene forma de llegar o un enlace del menú no lleva a ninguna parte.

No se lista nada antes de iniciar sesión. El personal (admin, manager) ve las secciones de abajo; **Admin** requiere el rol admin; una cuenta de cliente (autorregistrada) solo ve el Asistente de soporte y su propia cuenta, y entra directamente al asistente. El sitio público (`uis/website`) enlaza al inicio de sesión del backoffice como "Staff backoffice".

| Sección | Página | Ruta |
|---|---|---|
| Operations | Products, Orders, Inbound / Outbound order, Suppliers, Alerts | `/backoffice/inventory/...`, `/suppliers`, `/operations` |
| Incidents & support | Incidents (+ detalle), Report incident, Analyze helpdesk CSV, Support assistant | `/incidents`, `/incidents/[id]`, `/incidents/new`, `/incidents/analysis`, `/knowledge` |
| Commercial | RFP intake (+ detalle), Sales forecast | `/rfp`, `/rfp/[id]`, `/forecast` |
| Insights | Weekly report, Telemetry report, Agent insights (+ traza de una ejecución) | `/reporting`, `/telemetry-report`, `/agent-insights`, `/agent-insights/runs/[id]` |
| Admin | Users & roles (solo admin) | `/admin/users` |
| Menú de cuenta | Profile, Change password, Log out | `/account/profile`, `/account/change-password` |

El analizador de incidencias también se ejecuta por consola: `uv run python analyze.py data/raw/incidents-trackflow.csv`.

## Worker en segundo plano (Celery)

Las operaciones pesadas no se ejecutan dentro de la API. El endpoint las encola en Redis y responde `202 Accepted` con un `task_id`. Un worker de Celery, que es un proceso aparte, las ejecuta, y el cliente consulta `GET /tasks/{task_id}`. Hoy esto cubre el informe técnico (`POST /telemetry/report`). El diseño, los reintentos, la Dead Letter Queue y los logs están en [Async Tasks](./docs/ASYNC_TASKS.md).

**Arrancarlo.** Redis tiene que estar en marcha antes. La API y el worker leen el mismo `REDIS_URL`, que por defecto es `redis://localhost:6379/0`.

```sh
docker compose up -d redis      # Redis en localhost:6379
npm run worker                  # el worker en el host, con el .env de la raíz
```

También puedes usar `docker compose up worker`, que ejecuta el worker en Docker junto a `api`, `redis` y `flower`. Usa uno de los dos, nunca ambos: comparten Redis pero leen bases de datos distintas. El worker del host usa el `DATABASE_URL` del `.env`, y el de Compose usa el PostgreSQL de Compose.

**Comprobarlo.** Flower está en http://localhost:5555 tras `docker compose up -d flower`. También puedes ejecutar `uv run celery -A services.tasks.celery_app:celery_app inspect ping`.

**Pararlo.**

- Pulsa `Ctrl+C` una vez en la terminal del worker. Es un apagado en caliente: el worker deja de aceptar tareas y termina las que está ejecutando.
- Un segundo `Ctrl+C` es un apagado en frío. Se detiene en el acto, y las tareas interrumpidas vuelven a la cola.
- En Docker, `docker compose stop worker` envía el mismo apagado en caliente, con 60 segundos de margen.
- Desde cualquier terminal, `uv run celery -A services.tasks.celery_app:celery_app control shutdown` detiene todos los workers conectados a ese Redis.

Las tareas encoladas mientras no hay ningún worker esperan en Redis y se ejecutan cuando arranca uno.

## Asistente de conocimiento (RAG)

El equipo comercial pregunta en lenguaje natural sobre las políticas de TrackFlow: SLA de entrega, devoluciones, cobertura de transportistas y precios de almacenaje. Recibe una respuesta generada que cita sus fuentes. Los cuatro documentos de `docs/company-knowledge-base/` están indexados en Qdrant (`trackflow_knowledge`). `POST /knowledge/query` responde a partir de ellos, y la página del backoffice es `/knowledge`.

```sh
docker compose up -d qdrant     # Qdrant en localhost:6333
npm run rag:setup               # indexa los documentos (se puede repetir)
npm run rag:eval                # Recall@3 con data/eval/test-queries.json
```

Los modelos de embeddings y de generación se configuran en `.env` (ver `.env.example`). El diseño, el chunking, el umbral y las reglas del prompt están en [RAG design](./docs/rag/rag-design.md).

---

## Hitos (referencia)

| Hito | Enfoque       | Entregables típicos                              |
| ---- | ------------- | ------------------------------------------------ |
| 0    | Prework       | Configuración del entorno, primeros prompts      |
| 1    | Web           | Sitio corporativo, formularios, SEO              |
| 2    | Programación  | Lógica de negocio, puntuación, cálculos          |
| 3    | UI con IA     | Interfaces generadas con IA                      |
| 4    | Next.js       | Portales, app de fidelización, UI de operaciones |
| 5    | Backend       | API central (ubicaciones, menús, ventas, etc.)   |
| 6    | Telemetría    | Pipeline de datos, dashboards                    |
| 7    | RAG y memoria | Base de conocimiento semántica, búsqueda         |
| 8    | Agentes       | Agentes de soporte, onboarding, formación        |
| 9    | Workflows     | Automatizaciones con n8n                         |
| 10   | Tiempo real   | Dashboards en vivo, alertas, streaming           |

---

## Enlaces

- [4Geeks Academy — Ingeniería de IA](https://4geeksacademy.com/es/programas-de-carrera/ingenieria-ia)
- [Cómo empezar un proyecto de código](https://4geeks.com/lesson/how-to-start-a-project)

---

## Contribuidores

Esta plantilla fue creada como parte del Programa de Carrera de Ingeniería de IA de 4Geeks Academy por [@marcogonzalo](https://www.linkedin.com/in/marcogonzalo) y [@alezanchezr](https://x.com/alesanchezr), junto a otros muchos colaboradores. Descubre más sobre nuestro [Curso de Ingeniería de IA](https://4geeksacademy.com/es/programas-de-carrera/ingenieria-ia) y sobre [otros cursos](https://4geeksacademy.com/es/comparar-programas).

Puedes encontrar otras plantillas y recursos similares en la [página de GitHub de 4Geeks Academy](https://github.com/4geeksacademy).

_Esta plantilla la mantiene 4Geeks Academy para el track de Ingeniería de IA. Uso exclusivo del programa._
