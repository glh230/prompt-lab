# PromptLab — Architecture

## Overview

PromptLab is a monolithic-first, container-ready web application. The backend serves both the REST API and the static frontend assets from a single Express process, making it trivially deployable with one Docker container.

```
┌─────────────────────────────────────────────────────────┐
│                    Browser (SPA)                         │
│  ┌────────────┐  ┌──────────────┐  ┌─────────────────┐  │
│  │ Auth UI    │  │ Prompt Editor│  │ Experiment View │  │
│  └────────────┘  └──────────────┘  └─────────────────┘  │
│        │                │                  │             │
│        └────────────────┴──────────────────┘             │
│                   fetch + JWT Bearer                      │
└──────────────────────────────┬──────────────────────────┘
                               │ HTTP/REST
┌──────────────────────────────▼──────────────────────────┐
│                  Express API Server (:3000)               │
│                                                          │
│  /api/auth       → Auth routes (register, login, /me)    │
│  /api/prompts    → Prompt CRUD + fork + search           │
│  /api/experiments→ Experiment CRUD + run + score         │
│  /api/health     → Health check                          │
│  /* (static)     → Frontend SPA                          │
│                                                          │
│  Middleware: CORS, JSON body, Morgan, JWT                 │
└──────────────────────────────┬──────────────────────────┘
                               │ better-sqlite3
┌──────────────────────────────▼──────────────────────────┐
│              SQLite (WAL mode, FK enforced)               │
│                                                          │
│  users       experiments    runs                         │
│  prompts     (with results  (per-run output,             │
│  (versioned   aggregation)   latency, tokens)            │
│   via parent_id)                                         │
└─────────────────────────────────────────────────────────┘
```

## Component Table

| Component        | Technology         | Role                                      |
|------------------|--------------------|-------------------------------------------|
| Frontend SPA     | Vanilla JS + CSS   | Single-page app; zero build step needed   |
| API Server       | Node.js + Express  | REST API, static file serving             |
| Authentication   | JWT (jsonwebtoken) | Stateless auth; 7-day tokens              |
| Password Hashing | bcryptjs (12 rnd)  | Secure password storage                   |
| Database         | SQLite (WAL)       | Embedded DB; zero ops for small teams     |
| Validation       | express-validator  | Input sanitization & validation           |
| Logging          | Morgan             | HTTP access logs                          |
| Tests            | Jest + Supertest   | Integration tests; in-memory SQLite       |
| Containers       | Docker + Compose   | Single-container deployment               |
| CI/CD            | GitHub Actions     | Test → Build → Docker smoke test          |

## Key Design Decisions

**SQLite over PostgreSQL:** For a prompt lab used by small teams, SQLite's zero-ops setup dramatically reduces deployment friction. WAL mode handles concurrent readers well. Swap to PostgreSQL by replacing `better-sqlite3` with `pg` and adapting the query layer.

**Vanilla JS frontend:** No bundler, no framework dependency. The SPA loads instantly and can be deployed as static files behind a CDN. This also makes it auditable — what you see is what runs.

**Monolith-first:** A microservices split would add operational complexity without benefit at this scale. The codebase is modular (routes/ directory), making extraction easy when needed.

**Mock LLM:** `simulateLLM()` in experiments.js is a deliberate hook point. Replacing it with real provider calls requires changing one function, keeping provider logic isolated.

**JWT over sessions:** Stateless auth enables horizontal scaling without a shared session store. Tokens embed just enough claims (id, email, role) to avoid DB lookups on every request.

## Scaling Path

1. **DB:** Swap SQLite → PostgreSQL; use connection pool (`pg-pool`)
2. **Cache:** Add Redis for prompt search results and session data
3. **LLM Queue:** Use a job queue (BullMQ) to handle concurrent experiment runs
4. **Multi-instance:** Stateless JWT + external DB enables horizontal scaling behind a load balancer
5. **CDN:** Move frontend to a CDN (Vercel/Cloudflare Pages); set `CORS_ORIGIN` appropriately
