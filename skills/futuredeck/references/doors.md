# One-way doors for web apps

A **one-way door** is a decision that gets expensive to undo once real users and real data
exist: you need a data migration, a rewrite, a breaking change for clients, or you have
already leaked something. A **two-way door** can be changed in an afternoon. (Bezos, 2015
letter to shareholders: Type 1 vs Type 2 decisions.)

AI agents get this backwards. They make one-way decisions silently — whatever the first
tutorial in their training data did — and then burn time deliberating over two-way ones
like the CSS library. This file is the list of doors that are one-way in almost every web
app, with a boring default for each.

How to use it:

1. During **Frame**, walk the list and mark each door: *applies / doesn't apply*.
2. For each door that applies, check whether the codebase or the user already decided it.
   If yes, record it and move on. Don't relitigate a decision already made.
3. If not decided: take the **default** unless one of the **deviate when** conditions
   holds. Ask the user only for the doors marked **ask** — and give your recommendation
   with the question, so "go with your recommendation" is always a valid answer.
4. Record every one-way decision in `ARCHITECTURE.md` (and an ADR for the non-obvious ones).

Contents: D1 Datastore · D2 Client→data boundary · D3 Tenancy · D4 Identifiers ·
D5 Authentication · D6 Authorization model · D7 Money · D8 Time · D9 Deletion & retention ·
D10 Files · D11 Runtime model · D12 Background work · D13 Paid AI calls ·
D14 Public API & webhooks contracts · D15 Audit trail · D16 Search · D17 Realtime ·
D18 Locale & text · D19 AI access & actions · D20 Funds flow · Two-way doors (don't ask)

---

## D1 · Primary datastore — ask only if the user has a preference

**Why one-way:** every query, migration and backup depends on it; moving data between
engines with live users is a project of its own.

**Default:** PostgreSQL (managed: Supabase, Neon, RDS, Railway, Render…). Relational,
transactional, JSON columns when you need flexibility, full-text search, and it grows
far beyond what a small app needs.

**Deviate when:**
- Single server, modest concurrent writes, and the user wants zero ops → **SQLite** is a
  valid choice (WAL mode; one writer at a time). Record the trigger to move: a second app
  instance, serverless, or `database is locked` / write-latency problems.
- The codebase already uses another database → keep it unless it's actively failing.
- Genuinely document-shaped data with no cross-record invariants and no money → a document
  store is fine, but "it's easier for the AI" is not a reason.

**Never:** a JSON file on disk or in-memory arrays as the database of something users will
rely on.

## D2 · How the client reaches data — the most dangerous door in AI-built apps

**Why one-way:** if the browser talks directly to the database (Supabase/Firebase client
SDKs), *every* table is an API and security lives entirely in row-level policies. Moving
to an own-API later means rewriting every data call; leaving policies open leaks
everything (Lovable CVE-2025-48757, Moltbook, Tea).

**Default:** the browser talks to **your server** (API routes, server actions, a backend),
and only the server talks to the database with privileged credentials.

**Deviate when:** the user explicitly wants a BaaS-direct architecture (common with
Supabase/Firebase). Then these become non-negotiable from day 0:
- **Inventory the surface:** every table, view, function, storage bucket, realtime channel
  and edge function reachable with the public key. Grant each role only the operations it
  needs (no blanket `grant all … to anon`).
- **Supabase:** RLS enabled on every exposed table, policies keyed on `auth.uid()` or
  membership; privileged columns (role, credits, plan, badges) not updatable through
  "update own row" policies; `security definer` functions re-check the caller and set
  `search_path`; storage policies compare the path/owner with `auth.uid()`; edge functions
  authenticate the caller before using the service-role key (FD35).
- **Firebase:** Firestore / Realtime Database / Storage rules require `request.auth` and
  match the owner; no test-mode time rules; rules tested with the emulator.
- The service-role / admin key exists **only** on servers; record every place that uses it,
  because it bypasses RLS.
- Tripwire T2 with real sessions: anonymous and cross-tenant reads and writes denied, the
  owner allowed.
- Anything involving money, credits, quotas or third-party paid APIs goes through a server
  function, never a client write.

## D3 · Tenancy — ask if B2B or "teams/workspaces" appear anywhere

**Why one-way:** retrofitting "which organization owns this row" onto a live database is
one of the most painful migrations there is, and every missing filter is a data leak
between customers.

**Default:**
- B2C (each user owns their stuff) → every user-owned row has `owner_id`.
- B2B / teams / workspaces → every tenant-owned row has `org_id` (or `workspace_id`) **from
  the first migration**, even if every org has one member today. Shared database, shared
  schema, tenant column, enforced in one place (repository layer or RLS). Resolve the active
  organization and membership on the server for every request, scope child rows through their
  parent, and use tenant-scoped uniqueness and foreign keys where the model needs it (FD34).
  Decide what removing a member revokes: sessions, API keys, queued jobs, shared links.

**Deviate when:** regulation or a contract demands physical isolation (database per
tenant). Rare for small apps; record it as an ADR.

## D4 · Identifiers

**Why one-way:** IDs end up in URLs, emails, other systems, exports and foreign keys.

**Default:** UUIDv7 (or ULID) primary keys — sortable by time, opaque, safe to generate
anywhere. Opaque is not a permission: access is still enforced per operation (FD01). If the stack makes integer keys much easier, keep integers internally
and expose a separate random public ID.

**Avoid:** sequential IDs in public URLs (enumeration: `/invoice/1043` → try `/invoice/1042`).
IDs above 2^53 sent as JSON numbers (JavaScript loses precision — send them as strings).

## D5 · Authentication — ask which provider only if not already chosen

**Why one-way:** user identities, password hashes and sessions are the hardest data to
migrate; rolling your own is the most common source of critical bugs.

**Default:** a proven provider or library: the platform's own (Supabase Auth, Firebase
Auth), a hosted one (Clerk, Auth0, WorkOS), or the framework standard (Auth.js / Better
Auth, Django auth, Devise, Laravel). Sessions in `HttpOnly; Secure; SameSite=Lax` cookies.

**Never:** hand-written password hashing (MD5/SHA-x), JWTs without expiry or signature
verification, tokens in `localStorage`, "admin" decided by a client-side flag.

Your own `users` table with an internal ID, plus a mapping from `(issuer, subject)` to it,
so switching or adding a provider only adds mappings. Normalize emails and make them unique.
Mobile apps: credentials in the platform's secure storage (Keychain/Keystore), push tokens
bound to the current account and removed on logout.

## D6 · Authorization model

**Why one-way:** if permission checks are sprinkled across 40 handlers, you can't audit or
change them; if they live only in the UI, there are none.

**Default:** one place that answers "can this user do X to this object?" — a small
`authorize(user, action, resource)` function or policy module (or RLS when D2 is
BaaS-direct). Every handler that reads or writes a specific object calls it. Deny by
default. Start with ownership + a simple role (`member`, `admin`); add fancier models only
when a real requirement appears.

## D7 · Money, credits and quotas — ask what is being sold, if anything

**Why one-way:** money bugs are silent until someone audits, and historical financial data
can't be "fixed" by a migration.

**Default:**
- Store amounts as **integers in minor units** following the provider's currency rules
  (zero-decimal currencies exist), plus a currency code. Never floats.
- Prices and totals computed **on the server** from your database, never taken from the
  request body.
- The payment provider (Stripe, Paddle, Mercado Pago…) is the source of truth for
  payments; your database mirrors it via **verified, idempotent webhooks**: verify the
  signature over the exact request bytes, deduplicate deliveries by event ID, and make
  fulfillment unique by the business key (checkout session / payment intent / invoice) —
  two different events can describe the same purchase. Grant only after settlement; process
  refunds from provider state, which may arrive before you saw the payment.
- Credits/balances: an **append-only ledger** table (`+100 purchase`, `-3 usage`) and the
  balance derived from it, or a balance column updated inside a transaction with a
  row lock / atomic `UPDATE … SET balance = balance - 3 WHERE balance >= 3`.
- Anything that spends money or credits runs in a **transaction** and has a concurrency
  test (tripwires.md T3).

## D8 · Time

**Default:** store instants as `timestamptz` (it stores the instant, not the zone); store
the user's IANA time zone (`Europe/Madrid`) separately when the app shows local times or
schedules recurring things. Dates without time
(birthdays, due dates) as `date`, not midnight timestamps.

## D9 · Deletion and retention

**Why one-way:** you can't un-delete, and you can't prove deletion of data you forgot existed
(Tea app: a "legacy" bucket nobody deleted leaked 72,000 ID photos).

**Default:** decide per entity: hard delete, or soft delete (`deleted_at`) with a purge job.
Write down how long sensitive data (IDs, documents, health, payment info) is kept and how a
user's data is erased on request within the applicable legal deadline (GDPR: one month).
Include backups (retention period, and re-applying deletions after a restore) and list any
retention exceptions (invoices kept for tax law). When migrating storage, delete the old copy.

## D10 · Files and uploads

**Default:** object storage (S3, R2, Supabase Storage, GCS), **private by default**, served
through short-lived signed URLs. Size and type limits on upload. Keys like
`{org_id}/{uuid}` — never the user's filename as the key.

**Never:** writing uploads to the app server's local disk (lost on redeploy, breaks with a
second instance) or public buckets for private documents.

## D11 · Runtime model

**Why one-way:** it decides what you can do at all: long requests, websockets, background
workers, connection counts, cold starts.

**Default:** whatever the hosting the user already has; otherwise one long-running
container/process (Render, Railway, Fly, a VPS with Docker) — the simplest model that
allows background workers and persistent connections. Serverless is fine for request/
response apps, but then: a connection pooler for the database, no in-process state, no
work after the response, and a separate place for jobs.

Either way the process is **stateless**: no sessions, caches, counters, queues or files
that must survive in its memory or disk (Twelve-Factor VI). This one rule is what makes
"add a second server" possible later.

## D12 · Background work

**Default:** if anything takes more than ~1–2 seconds or calls an unreliable third party
(LLM, email, PDF generation, image processing, webhooks out), it runs as a **job** with
retries and idempotency, and the request returns immediately. Start with a queue backed by
the database you already have (pg-boss, Graphile Worker, Solid Queue, Django-Q/Procrastinate,
Oban); move to Redis/BullMQ/Celery when a measured need appears.

## D13 · Paid AI / third-party API calls — ask about budget

**Why one-way:** an unauthenticated, unlimited endpoint that calls a paid model is a
blank cheque, and prompt/response data shape is hard to change once stored.

**Default:**
- Only authenticated users can trigger paid calls (guest accounts count as unauthenticated
  if creating one is free); **reserve the estimated cost atomically** against user, tenant
  and global budgets *before* the call, settle after; output limit (`max_tokens` /
  `maxOutputTokens`) on every call including calls inside tools; bounded input (truncate or
  summarize history — re-sending the whole chat each turn grows cost fast); bounded retries
  and tool steps; usage and cost recorded per user. Provider caps and alerts as a second
  line, where the provider offers them.
- One module wraps the provider (so switching model/provider touches one file).
- Model output is untrusted input: validate/parse it, never `eval` it, never render it as
  raw HTML, never let it pick SQL or shell commands (OWASP LLM05).
- Decide whether prompts/outputs are stored, for how long, and whether personal data may
  be sent to the provider at all.

## D14 · Public contracts: API shape, webhooks out, mobile clients

**Why one-way:** once someone else's code (a mobile app you can't force-update, a
customer's integration) depends on your response shape, changing it breaks them.

**Default:** internal-only API → change freely. Anything external → version it (`/v1`),
add fields but don't remove or rename, paginate every list (cursor-based), and document
error shapes. "Additive" can still break clients that decode enums strictly: test against the
oldest supported client. Mobile/offline clients: retryable writes carry a client-generated
operation ID (idempotent per user) and you choose a conflict strategy for stale edits.

## D15 · Audit trail

**Default:** if the app has admins, money, or sensitive data, keep an append-only
`audit_events` table (who, what, which object, when, from where) from day one. You can't
backfill history you didn't record.

## D16 · Search

**Default:** your database's full-text search (Postgres `tsvector`, or `pg_trgm` for fuzzy).
A dedicated search engine only when a measured need appears (relevance tuning, facets at
scale, millions of documents).

## D17 · Realtime

**Default:** polling or Server-Sent Events first; WebSockets when real bidirectional
interaction is needed. Authorize every channel join, drop subscriptions when permissions
change, decide best-effort vs resumable delivery (cursor, dedupe, snapshot fallback), and bound
per-connection buffers. Realtime pushes D11 toward long-running processes or a managed
realtime service — decide them together.

## D18 · Locale and text

**Default:** UTF-8 everywhere. If more than one language is even plausible, keep
user-facing strings in one place (an i18n file) from the start — extracting hundreds of
hardcoded strings later is tedious and error-prone.

---

## D19 · AI access and action boundary — ask if the AI reads private data or takes actions

**Why one-way:** once embeddings, caches and tool integrations exist without permission
metadata, retrofitting "who may see this chunk" means re-indexing everything; an agent that
acts with a service account can't be narrowed without redesign.

**Default:**
- Every indexed chunk carries tenant, ACL and source provenance; retrieval filters by the
  caller *before* results reach the prompt; deleting or unsharing a document removes it from
  the index and caches.
- Tools execute under the caller's scoped identity, validate their arguments as untrusted
  input, and irreversible actions (payments, emails, deletes) need explicit confirmation.
- Content from users, documents, web pages and tool results never grants permissions —
  the boundary is enforced in code, not in the prompt (OWASP LLM01, LLM06).

## D20 · Funds flow — ask for marketplaces, platforms and payouts

**Why one-way:** who charges, who is owed and who absorbs refunds and disputes shapes the
ledger, tax and provider account model (e.g. Stripe Connect account types); changing it
after money has moved is a migration of financial history.

**Default:** if users pay *other* users, record per transaction: customer payment, platform
fee, seller payable, payout, refunds and disputes — each separately reconcilable against the
provider. Decide early who bears refunds after a payout, and use the provider's platform
product rather than moving money yourself.

---

## Two-way doors — decide quickly, don't ask

These are cheap to change. Pick what the codebase already uses, or the mainstream option
for the stack, write nothing about them, and move on:

UI component library · CSS approach · icon set · folder naming · test runner · linter and
formatter · logging library · HTTP client · date library · state management library ·
email-sending provider (behind one module) · hosting provider for a stateless app ·
analytics tool · feature flag tool.

If you notice yourself writing pros and cons for one of these, stop: that time belongs to
the one-way doors.
