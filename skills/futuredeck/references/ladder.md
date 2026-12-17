# The scale ladder

Two opposite failures kill AI-built apps:

- **Under-building the floor:** in-memory sessions, no indexes, unbounded queries, secrets in
  the client. Cheap to avoid on day one, expensive to fix with users on board.
- **Over-building the tower:** microservices, Kubernetes, Kafka and Redis for an app with 40
  users. Every box added is something that can break, cost money, and confuse the next
  agent session.

The ladder solves both. **Rung 0 is mandatory from the first commit. Every rung above it
needs a measured trigger.** "It might get popular" is not a trigger; a dashboard showing p95
latency above the target for a week is.

The guiding rule (Jeff Dean, LADIS 2009): design for ~10× your expected load, and plan to
rewrite before ~100×. Treat 10× as a *workload scenario* to reason about (which request,
which table, which queue gets 10× busier?) and 100× as the point to reconsider the design.
Building for 1000× today is waste; building for 1× is a trap.

Daily active users alone can't size anything. Record the workload that matters for this app
— peak requests per second on the hottest endpoint, writes per second, rows in the biggest
table, model calls per day, job backlog — its source (measured or assumed), and the first
bottleneck to measure. Headroom stays **assumed** until a load test or production data
confirms it.

The numbers below are **orientation, not law** — they depend heavily on how heavy each
request is. Only the Postgres connection default comes from its docs; the rest is
practitioner heuristics. Prefer the app's own measurements.

An anecdote, not a sizing rule: Stack Overflow served ~209 million HTTP requests a day in
2016 with one main application, 9 web servers and 4 SQL Server machines (Nick Craver,
"Stack Overflow: The Architecture – 2016 Edition"). A well-built monolith goes very far.

---

## Rung 0 — The floor (always, from the first commit)

Cost: near zero if done at the start. Skipping any of these is the most common reason a
small app can't grow — or gets breached before it has the chance.

**Shape**
- One deployable app (a modular monolith) with three layers: handlers/routes →
  services (business rules) → data access. Business rules don't import the web framework.
- Stateless processes (authoritative state out of disposable memory and local disk;
  throwaway caches and scratch files are fine): no session, rate-limit counter, queue or upload that must
  survive in process memory or local disk.
- All configuration and secrets from environment variables; `.env` git-ignored, with a
  committed `.env.example`.
- Separate databases for development and production; the agent never gets production
  credentials.

**Data**
- Schema changes only through versioned migrations (no `db push` / `synchronize: true`
  against production).
- Indexes for the hot query shapes the spec implies (filter + sort together, e.g.
  `(org_id, created_at)`), and on referencing-side foreign keys that are joined on or whose
  parent rows get deleted. Avoid redundant indexes: each one slows writes.
- Every list endpoint is paginated with a server-side maximum page size.
- Money/credit/inventory changes run inside transactions (doors.md D7).
- Automated backups, and one restore actually tested.

**Security floor**
- Authorization on the server, per object (doors.md D6). The UI hiding a button is not
  authorization.
- Input validated with a schema at every trust boundary (zod, valibot, pydantic, Django
  forms/serializers…); unknown fields rejected.
- Parameterized queries / ORM only; the framework's output escaping left on.
- Rate limits on login, signup, password reset, OTP and every endpoint that costs money.
- Paid third-party calls behind authentication with quotas and `max_tokens` (doors.md D13).
- Webhooks in: signature verified, event IDs stored for idempotency.
- Secrets never in client bundles, logs or the repo.

**Operability**
- Errors handled centrally: generic message to the user, details in a structured log
  (no passwords, tokens or personal data in logs).
- A `/health` endpoint and an uptime alert (a free external pinger is enough).
- Durable or retryable work that can finish asynchronously (email, PDFs, webhooks out, long
  AI jobs) in background jobs (doors.md D12); work the user waits for stays synchronous with a
  bounded timeout and latency budget.

**Exit check for rung 0:** `node scripts/futuredeck-scan.mjs` leaves no unresolved HIGH lead
(each one confirmed and fixed, or dismissed with evidence), and the
tripwire tests that apply (tripwires.md) exist and pass.

---

## Rung 1 — One server, one database

**Typical range:** from zero up to roughly thousands of daily active users or a few dozen
requests per second of ordinary CRUD traffic.

**What runs:** one app process (or a few on one machine), one managed database, a job worker
(can be the same process at first), object storage for files.

**Climb to rung 2 when (measured):**
- CPU or memory of the app server above ~70% sustained at peak, after fixing obvious
  inefficiencies; or
- you need zero-downtime deploys or tolerance to one machine failing; or
- p95 latency over the target you wrote in ARCHITECTURE.md, and profiling shows the app
  server (not the database) is the bottleneck.

## Rung 2 — Horizontal app, still one database

**Add:**
- 2+ app instances behind a load balancer (only possible because rung 0 made them stateless).
- A connection budget: Postgres defaults to `max_connections = 100`; every app instance,
  worker process, serverless runtime instance and migration job holds its own pool. Sum them
  against the real limit and add a pooler (PgBouncer, Supabase/Neon pooler) when the budget
  calls for it.
- A shared store for whatever must be shared: Redis (or the database) for rate limits and
  sessions if they were in memory.
- A CDN for static assets.
- Dedicated worker processes for jobs.

**Climb to rung 3 when (measured):**
- The database is the bottleneck: CPU high, slow-query log dominated by reads, **after**
  indexes and N+1 fixes are done (check `pg_stat_statements` and `EXPLAIN (ANALYZE)` —
  careful: `EXPLAIN ANALYZE` really executes the statement, so wrap writes in a transaction
  you roll back).

## Rung 3 — Relieve the database

**Add, in this order, stopping when the metric recovers:**
1. Fix the queries: indexes, N+1, over-fetching, missing `LIMIT`. (Usually enough.)
2. Cache specific hot reads with explicit invalidation (HTTP caching / CDN for public pages,
   Redis for computed results). Caching without an invalidation plan creates bugs that look
   like data corruption.
3. Read replicas for read-heavy endpoints that tolerate slight staleness.
4. A real queue system (Redis/BullMQ, SQS, Celery) if the database-backed queue is the
   contention point.

**Climb to rung 4 when (measured):**
- Write volume saturates the primary database after the above; or
- one part of the system needs to scale or deploy independently and has a stable,
  well-understood boundary; or
- separate teams own separate parts.

## Rung 4 — Split along proven seams

**Add only what the trigger demands:**
- Extract one service along a boundary that has been a stable module for months
  (Fowler: MonolithFirst). Communicate with REST/gRPC for queries and a queue for events.
- Specialized stores where the workload demands them: a search engine, an analytics/OLAP
  store, a time-series store.
- Partition the largest tables by tenant or time.

## Rung 5 — Distributed by necessity

Sharding, multi-region, event streaming platforms, a container orchestrator. If an app gets
here it has a team, a budget and on-call engineers. A skill file is not the right tool;
say so and recommend human architects.

---

## How to report the rung

In ARCHITECTURE.md and in audits, always state:

```
Current rung: 1 (one server + managed Postgres)
Workload: ~5 req/s peak on /api/chat (assumed) → designed for ~50 req/s (10×), headroom assumed
Next trigger: p95 > 500 ms for 7 days, or app CPU > 70% at peak → rung 2
What rung 2 needs that we already have: stateless app ✓, env config ✓, pooler ✗
```

The last line matters: it tells the user how cheap the next climb will be, which is the real
measure of "scalable".
