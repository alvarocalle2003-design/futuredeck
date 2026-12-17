# Architecture

<!-- Maintained with the futuredeck skill. Agents: read this file before changing code.
     Keep it under ~150 lines. It records decisions and their reasons, not documentation. -->

## What this app is

<!-- One or two sentences: what it does and for whom. -->

## The numbers

<!-- Mark each figure (measured) or (assumed). Headroom stays assumed until a load test or
     production data confirms it. -->

| | Today / at launch | Designed for (≈10×) |
|---|---|---|
| Daily active users | | |
| Peak requests/s on the busiest endpoint | | |
| Writes per second | | |
| Largest table (rows) | | |
| Model / paid API calls per day | | |
| Files stored | | |
| Sensitive data | <!-- none / emails / payments / health / IDs / minors --> | |
| Money flows | <!-- none / one-off payments / subscriptions / credits --> | |
| Paid APIs (AI, SMS…) | <!-- provider + monthly budget cap --> | |
| Latency target | <!-- e.g. p95 < 500 ms on main pages --> | |

## Scale rung

```
Current rung: unknown <!-- 0–5 from ladder.md, e.g. 1 (one server + managed Postgres) -->
Next trigger: <measured condition> → next rung
Ready for next rung: <!-- e.g. stateless app ✓ · env config ✓ · connection budget ✗ -->
```

## One-way decisions

| Door | Decision | Why (one line) | Revisit when | Record |
|---|---|---|---|---|
| D1 Datastore | | | | |
| D2 Client→data | | | | |
| D3 Tenancy | | | | |
| D5 Authentication | | | | |
| D6 Authorization | | | | |
| D7 Money | | | | |
| D11 Runtime | | | | |
| D12 Background work | | | | |
| D13 Paid AI calls | | | | |
| D19 AI access & actions | | | | |

<!-- Remove rows that don't apply; add others from doors.md that do.
     "Record" links to docs/decisions/NNNN-*.md when the reasoning needs more than one line. -->

## Where code goes

```
src/
  app/ or routes/     handlers: parse input, authenticate, authorize, call a service, shape the response
  services/           business rules; no framework or UI imports
  data/ or db/        database access; the only place that writes queries
  jobs/               background work
  lib/                small shared helpers (search here before writing a new one)
```

<!-- Replace with the project's real layout. The point is that a new session knows where
     a piece of logic belongs without guessing. -->

## Rules for anyone changing this code (humans and agents)

1. Read this file first. If a change touches a one-way decision above, stop and discuss it.
2. Every query on user/org data goes through <!-- the repository / authorize() / RLS -->.
3. Every list is paginated (max <!-- 100 --> per page).
4. Money is integer minor units and changes only inside a transaction.
5. Privileged actions check the caller's role through <!-- authorize() -->, not only membership.
6. Secrets live in env vars on the server; nothing secret uses a client-exposed prefix.
7. New dependency → check it exists, is maintained, and is not already covered by one we have.
8. Before finishing: <!-- the gate command, e.g. `node tools/futuredeck-scan.mjs .` --> and the test suite pass.

## Tripwires in place

| Test | Guards |
|---|---|
| <!-- tests/security/t1-cross-user.test.ts --> | <!-- T1: users can't access each other's data --> |

## Storage inventory

<!-- Every place data lives: database(s), buckets, caches, third parties that receive personal
     data. Needed for deletion requests and to avoid forgotten "legacy" buckets. -->

| Where | What | Retention |
|---|---|---|
| | | |
