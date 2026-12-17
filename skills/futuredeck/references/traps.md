# The trap catalog

Thirty-seven mistakes that AI coding agents make again and again when building web apps, each
with why it happens, the fix, and how it is caught. IDs (`FD01`…) are shared with the
scanner (`scripts/futuredeck-scan.mjs`) and the tripwire tests (`tripwires.md`).

"**Caught by**" says what detects it: `scan` (the scanner flags it automatically),
`T#` (a tripwire test from tripwires.md), or `review` (needs reading the code — the
scanner can't see it reliably).

Evidence that these are real and frequent (details and links in the repository README):
Veracode 2025 (45% of generated code samples failed security tests; 86% failed XSS
defense), Stanford/CCS 2023 (assistant users wrote less secure code *and* felt more
confident), Escape.tech 2025 (2,000+ vulnerabilities and 400+ exposed secrets across
5,600 vibe-coded apps), GitGuardian 2026 (Claude Code-assisted commits leaked secrets at
~2× the baseline rate), USENIX Security 2025 (models invent non-existent package names).

Contents: Security FD01–FD15 · Scale & data FD16–FD25 · Long-term health FD26–FD30 ·
Found in real-app audits FD31–FD37

Severity in this file is the scanner's default for a *lead*; when reporting, re-rate with
the rubric in `lenses.md` (Critical / High / Medium / Low) after reading the code.

---

## Security

### FD01 · Authorization only in the UI — `T1`, `review` — HIGH
**Looks like:** the dashboard hides other users' records, but `GET /api/invoices/:id`
returns any invoice to anyone logged in (IDOR / BOLA — OWASP A01, API1).
**Why AI does it:** it builds the happy path for the user in front of it; the second user
doesn't exist in its head.
**Fix:** every handler that touches a specific object loads it *through* the authorization
check (doors.md D6) — e.g. `where: { id, ownerId: user.id }` or `authorize(user, "read", invoice)`.
Deny by default.

### FD02 · BaaS tables without row-level security — `scan`, `T2` — HIGH
**Looks like:** Supabase tables created without `enable row level security`, policies
`using (true)`, Firebase rules `allow read, write: if true`.
**Why:** tutorials disable RLS "to get started"; the agent never turns it back on.
**Fix:** RLS on every exposed table with policies on `auth.uid()`; T2 test with the anon key.

### FD03 · Secrets in the repo or the client bundle — `scan` — HIGH
**Looks like:** `sk_live_…`, `sk-…`, `service_role` keys in source; `NEXT_PUBLIC_*SECRET*`,
`VITE_*_KEY` holding private keys; `.env` committed.
**Why:** the agent makes the error go away by moving the key to wherever the code runs —
often the browser.
**Fix:** secrets only in server-side env vars or a secret manager; anything with a
client-exposed prefix is public by definition. Rotate any key that was ever committed —
deleting the line does not un-leak it.

### FD04 · Injection — `scan` — HIGH
**Looks like:** SQL built with template strings or f-strings, `eval`, `new Function`,
`exec`/`child_process` with interpolated input, `$queryRawUnsafe`.
**Fix:** parameterized queries / ORM / tagged-template raw queries; no dynamic code
execution on input. Prefer a library API to a subprocess; when one is required, use a fixed
executable and allow-listed argument shapes (`execFile` alone doesn't stop the program from
interpreting a caller-controlled `--option`).

### FD05 · XSS sinks — `scan` — HIGH
**Looks like:** `dangerouslySetInnerHTML`, `innerHTML =`, `v-html`, `|safe`, `mark_safe`
fed with user or model content.
**Fix:** let the framework escape; if HTML is truly needed, sanitize with a maintained
sanitizer configured for the rendering context (DOMPurify in the browser; check the
maintenance status of Python options such as nh3 vs bleach); add a Content-Security-Policy
as defense in depth.

### FD06 · Hand-rolled authentication — `scan` — HIGH
**Looks like:** MD5/SHA passwords, `jwt.decode` without verification, `algorithms` allowing
`none`, `ignoreExpiration`, tokens in `localStorage`.
**Fix:** a proven provider or library (doors.md D5); argon2/bcrypt; HttpOnly cookies.

### FD07 · No rate limits on abuse-prone endpoints — `scan` (repo-level), `T7` — MEDIUM
**Looks like:** login, signup, password reset, OTP, contact forms and invite endpoints
accept unlimited requests.
**Fix:** per-IP and per-account limits with a shared store when more than one instance
runs (in-memory limiters reset per instance — see FD16).

### FD08 · Unbounded paid AI calls — `scan`, `T8` — HIGH
**Looks like:** an endpoint that calls OpenAI/Anthropic/Gemini without authentication,
per-user quota or `max_tokens`; model output inserted as HTML or executed.
**Why:** the demo works; nobody pictures a script calling it 100,000 times overnight.
**Fix:** doors.md D13. Set a spending cap in the provider console too — code limits can
have bugs.

### FD09 · Webhooks without signature or idempotency — `scan`, `T5` — HIGH
**Looks like:** `/api/webhook` that parses JSON and grants credits without verifying the
provider signature, or processes the same event twice.
**Why:** providers retry and may deliver duplicates and out of order (Stripe says so
explicitly); the agent tests one happy delivery.
**Fix:** verify the signature on the raw body; store processed `event.id` under a unique
constraint; return 2xx fast and do the work in a job.

### FD10 · Trusting the client with prices, roles or fields — `scan` — HIGH
**Looks like:** `amount: req.body.price`, `prisma.user.update({ data: req.body })`,
`Model(**request.json)` — a user can send `role: "admin"` or `price: 0.01`.
**Fix:** compute prices on the server; validate with a schema that lists allowed fields
(mass-assignment protection).

### FD11 · Dangerous configuration — `scan` — MEDIUM
**Looks like:** CORS `*` together with credentials; `rejectUnauthorized: false` /
`verify=False`; `DEBUG = True`; Swagger/admin panels public in production.
**Fix:** explicit origin allow-list; TLS verification on; debug off outside development.

### FD12 · Errors swallowed or leaked — `scan` — MEDIUM
**Looks like:** `catch (e) {}`, `except: pass`, responses containing `err.stack` or raw
exception text (OWASP A10:2025).
**Fix:** one error handler; generic message to users; structured log with context; fail
closed (deny) when a security check errors.

### FD13 · Hallucinated or unvetted dependencies — `scan` (`--online`) — HIGH
**Looks like:** a package name that doesn't exist (an attacker can register it —
"slopsquatting"), or exists but was published last week by an unknown account; no lockfile.
**Fix:** before installing anything the agent suggested, confirm it exists, is old enough
and maintained; commit the lockfile; run the package manager's audit.

### FD14 · Secrets or personal data in logs — `scan` — MEDIUM
**Looks like:** `console.log(req.body)` on a login route; logging tokens, passwords, full
user objects.
**Fix:** log IDs and events, not payloads; redact known sensitive keys.

### FD15 · Server-side request forgery — `scan` — MEDIUM
**Looks like:** `fetch(req.body.url)` — "import from URL", link previews, webhooks-out
configured by users. Can reach cloud metadata endpoints and internal services.
**Fix:** allow-list schemes and destinations; resolve DNS, reject private/link-local
addresses and make the connection use the validated address (or route through an egress
proxy); re-validate every redirect; enforce outbound network policy where the platform
allows it.

---

## Scale and data

### FD16 · State in process memory — `scan` — HIGH
**Looks like:** `express-session` with the default MemoryStore, module-level `Map`/arrays
used as caches, queues or counters, in-memory rate limiters, WebSocket rooms held only
in memory.
**Why:** it works perfectly on the developer's single process.
**Fix:** state in the database or Redis (ladder.md rung 0). Breaks the moment a second
instance or a serverless cold start appears.

### FD17 · Uploads on the server's disk — `scan` — HIGH
**Looks like:** `multer({ dest: "uploads/" })`, `fs.writeFile` of user files, `./uploads`
served statically.
**Fix:** object storage, private, signed URLs (doors.md D10).

### FD18 · SQLite past its rung — `scan` (info) — MEDIUM
**Looks like:** SQLite with multiple app instances, serverless, or heavy concurrent writes;
`database is locked` errors.
**Fix:** fine on rung 1 with one instance and WAL; record the trigger to move to Postgres
in ARCHITECTURE.md.

### FD19 · Unbounded queries — `scan`, `T4` — MEDIUM
**Looks like:** `findMany()` without `take`, `.find({})` without `.limit()`, `SELECT *`
lists without `LIMIT`; endpoints returning every row.
**Why:** the dev database has 12 rows.
**Fix:** paginate (cursor-based for large or changing sets) with a server-side max.

### FD20 · N+1 queries — `scan` (heuristic), `T6` — MEDIUM
**Looks like:** `for (const order of orders) { await db.customer.findUnique(…) }`, or
`.map(async …)` with a query inside; template loops touching lazy relations.
**Fix:** joins / `include` / `select_related` / batch loading; a query-count budget test.

### FD21 · Missing indexes — `scan` (Prisma, SQL) — MEDIUM
**Looks like:** referencing-side foreign key columns without indexes (Postgres indexes the
referenced primary key but not the referencing column, and Prisma doesn't add one on Postgres;
automatically; neither does Prisma on Postgres), filters/sorts on unindexed columns.
**Fix:** index every FK and every column the spec filters or sorts by; check with
`EXPLAIN ANALYZE` on realistic data volume.

### FD22 · Slow work inside the request — `review` — MEDIUM
**Looks like:** the request handler sends emails, generates PDFs, resizes images or waits
for an LLM for 20 seconds; timeouts under load; duplicated side effects when the user
refreshes.
**Fix:** background jobs with retries and idempotency (doors.md D12); stream LLM output
if the user must wait.

### FD23 · Money as floating point, or outside transactions — `scan`, `T3` — HIGH
**Looks like:** `price Float`, `amount REAL`, `balance: number` updated with
read-modify-write; two simultaneous purchases spend the same credits.
**Fix:** integer minor units; transactions with row locks or atomic conditional
updates; concurrency test (doors.md D7).

### FD24 · Schema changes without migrations — `scan` — MEDIUM
**Looks like:** `prisma db push` in deploy scripts, TypeORM `synchronize: true`, manual
`ALTER TABLE` in a console, the agent editing production schema.
**Fix:** versioned migrations, reviewed, applied by the deploy pipeline.

### FD25 · Database connections without pooling — `scan` — MEDIUM
**Looks like:** `new PrismaClient()` / `new Pool()` inside a request handler; serverless
functions each opening many connections; "too many connections" errors.
**Fix:** one client per process (module-level singleton); a pooler for serverless or
multiple instances (ladder.md rung 2).

---

## Long-term health

These are the traps that make an AI-built codebase decay over months — mostly invisible to
a scanner, so the agent checks them during review.

### FD26 · Copy-paste instead of reuse — `review` — MEDIUM
**Looks like:** the same validation, fetch wrapper or price calculation written three times
in slightly different ways (GitClear 2025: copy-pasted lines rose and refactoring fell
with AI assistance). Fixes land in one copy and not the others.
**Fix:** before writing a helper, search for an existing one; when the third copy appears,
extract it. Optional CI check: `npx jscpd`.

### FD27 · Logic in the wrong layer — `review` — MEDIUM
**Looks like:** business rules inside React components or route handlers; SQL in UI files;
the same rule enforced in the frontend and forgotten in the backend.
**Fix:** handlers parse and authorize, services decide, data access talks to the database.
Optional fitness function (tripwires.md T9).

### FD28 · Agent access to production; no backups — `review` — HIGH
**Looks like:** the same `DATABASE_URL` in development and production; the agent can run
destructive commands against live data (Replit/SaaStr 2025: an agent deleted a production
database during a code freeze).
**Fix:** separate databases and credentials; the agent works against development only;
automated backups with a tested restore.

### FD29 · Orphaned resources and data — `review` — MEDIUM
**Looks like:** old buckets, test endpoints, debug routes, unused admin pages, legacy
tables with personal data left behind after a migration (the 2025 Tea app breach came from a
legacy storage bucket).
**Fix:** when replacing something, delete the old one in the same change; keep an inventory
of storage locations in ARCHITECTURE.md.

### FD30 · Undocumented decisions — `scan` (missing ARCHITECTURE.md) — MEDIUM
**Looks like:** each new agent session re-decides the database access pattern, adds a
second auth helper, or "simplifies" a deliberate transaction away — because nothing says why
it is the way it is.
**Fix:** ARCHITECTURE.md (read at the start of every session) and short decision records
for one-way doors.

---

## Found in real-app audits

Added after auditing open-source SaaS starters, Lovable/Supabase apps, AI chat apps and a
FastAPI template with this skill: these caused most of the serious findings, and none is
visible to a line-based scanner. Read them with `lenses.md`.

### FD31 · Backfill and contract change in one deploy — `review` — HIGH
**Looks like:** one migration adds a NOT NULL column, backfills it and drops the old one
while the previous app version is still serving traffic; a long `UPDATE` locks a hot table.
**Fix:** expand → deploy code that handles both shapes → resumable backfill in batches →
validate → contract in a later deploy. Budget lock time; know the rollback.

### FD32 · Roles stored but never enforced — `review` — CRITICAL/HIGH
**Looks like:** a `role` column (owner/admin/member) exists, the UI hides buttons, but the
server action that removes members, changes the plan or opens the billing portal only checks
that the caller is *in* the team (OWASP API5, broken function-level authorization).
**Fix:** one `authorize(user, action, resource)` used by every privileged action; a T1-style
test per role.

### FD33 · Whole rows sent to the client — `review` — HIGH
**Looks like:** `select()` / `findUnique()` without a column list returned from an API or
passed to a client component, shipping `passwordHash`, tokens or other users' contact data
(OWASP API3).
**Fix:** explicit column lists or response schemas (`select`, `response_model`, DTOs) for
everything that leaves the server.

### FD34 · Tenant mismatch between parent and child — `review` — HIGH
**Looks like:** the route checks that the caller can see project A, then loads task 7 by ID
without checking that task 7 belongs to project A — or a foreign key lets an org reference
another org's record.
**Fix:** scope children through their parent in the query; tenant-scoped foreign keys and
uniqueness where the model needs them.

### FD35 · Privileged serverless function with no caller check — `scan` (Supabase), `review` — CRITICAL
**Looks like:** an edge/serverless function deployed with `verify_jwt = false` (or behind no
auth) that uses the service-role/admin key to send mass email, create paid uploads, write
notifications or change data for any user.
**Fix:** authenticate the caller inside the function (`auth.getUser(token)`), authorize the
action, and rate limit; only webhooks from providers skip JWT, and those verify signatures.

### FD36 · Dev switches and admin tools reachable in production — `scan` (partial), `review` — HIGH
**Looks like:** `ENV=development` mounts an unauthenticated user-creation route or weakens
secret checks; Adminer/pgAdmin/mongo-express or the database port published in the
production compose file; API docs and debug toolbars public.
**Fix:** safe defaults (production unless told otherwise), refuse to start with placeholder
secrets, internal tools only on private networks or behind SSO.

### FD37 · Controls that fail open — `review` — HIGH
**Looks like:** `if (!redis) return next()` in the rate limiter; quota checks skipped when an
env flag is missing; auth middleware that allows the request when the token service errors;
a free allowance per guest account where creating a guest is one unauthenticated request.
**Fix:** missing dependencies make the app refuse to start or deny the request; guest creation
is rate limited per IP/device; a test that removes the dependency and expects denial.
