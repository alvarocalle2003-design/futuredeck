---
name: futuredeck
description: Design, build, change and audit web apps, SaaS products, APIs and mobile backends so they stay secure and survive 10× growth without over-engineering. Use it for new apps from an idea, spec or PRD (including vibe coding), pre-launch reviews of AI-built apps, slow endpoints, outages or unexpected cloud or AI bills. Also use it when a change touches schemas or migrations, auth, roles, teams or tenant isolation, billing, credits or Stripe, uploads, webhooks, background jobs, public or mobile API compatibility, realtime, AI chat, agents or RAG, or Supabase RLS and Firebase rules, even if the user never says "architecture", "security" or "scalability". Skip it for pure visual work, one-off scripts, CLIs and libraries.
license: MIT
---

# futuredeck

Build apps that can grow **ten times** without a rewrite — and don't build for a thousand
times what they'll never see.

AI agents write working code fast, and the failures that hurt later are rarely bugs in a
line. They are **decisions made silently**: the database reached from the browser with
open tables, a role column nobody checks, money stored as floats, a paid AI endpoint anyone
can call, a schema with no tenant column. Each one looked fine in a demo with one user, and
each one is expensive to undo once real users and data arrive. The opposite failure is just
as real: microservices, Kafka and Kubernetes for 40 users.

futuredeck gives you five tools against both:

1. **Doors** — tell one-way decisions (hard to undo: datastore, tenancy, auth, money, the
   client→data boundary, what the AI may read and do…) from two-way ones (CSS library,
   folder names). Decide one-way doors deliberately and on the record; decide two-way doors
   fast and quietly. → `references/doors.md`
2. **The ladder** — a mandatory **floor** (rung 0) from the first commit, then scale rungs
   you climb only when a measured trigger says so. Design for ~10× the expected workload,
   plan to rethink before ~100× (Jeff Dean). → `references/ladder.md`
3. **Traps and lenses** — 37 mistakes AI agents make repeatedly in web apps, each with its
   fix, and the review questions that catch what no scanner sees (roles stored but never
   checked, functions that trust their caller, controls that fail open).
   → `references/traps.md`, `references/lenses.md`
4. **The future deck** — 30 scenarios drawn from what really happens to apps in their first
   two years (the viral spike, the duplicate webhook, the closed tab after paying, the
   teammate who leaves, the revoked document the AI still quotes…). Play them against the
   design before writing code and see what breaks while it still costs minutes to fix.
   → `references/future-deck.md`
5. **Tripwires** — the dangerous traps turned into tests and a scanner, so the rules keep
   holding after this session ends. → `references/tripwires.md`, `scripts/futuredeck-scan.mjs`

Decisions live in **`ARCHITECTURE.md`** at the project root. That file is the memory between
sessions: without it, the next agent re-decides everything and quietly undoes the reasons.

## Start here, every time

1. Look for `ARCHITECTURE.md` (also `docs/ARCHITECTURE.md`). If it exists, read it first and
   treat its decisions as the starting context. Changing one is a conversation with the
   user, not something to do in passing — and if the code contradicts it, say so.
2. Pick the mode:
   - **Build** — new app or a big new area (from a spec, a PRD, or a vibe-coded idea).
   - **Change** — a feature or fix in an existing app.
   - **Audit** — the user wants to know if an existing app is safe and will scale. Read-only.
3. Scale the ceremony to the stakes. A weekend prototype nobody else will use needs only
   the floor items that can cost money or leak data (FD03 secrets, FD08 paid AI calls,
   FD01/FD02 if real users' data is involved) — say what you skipped. Anything with real
   users, payments or personal data gets the full process.

If the environment has other skills for writing specs, TDD, code review or security
hardening, use them for those activities. futuredeck owns the architecture decisions, the
floor, the rehearsal and the gates.

---

## Build mode

### 1 · Frame — get the workload

Vague goals produce vague architecture. "It should be scalable" is not a requirement;
"300 users at launch, maybe 3,000 in a year, each uploads ~20 invoices a month, we sell
credits for AI summaries" is.

Read the spec or idea and fill as much of the *numbers* table (see
`templates/ARCHITECTURE.md`) as you can yourself. Users alone size nothing: estimate the
workload behind them — requests per second on the busiest endpoint, writes, rows in the
biggest table, model calls per day, files stored — and mark each number *measured* or
*assumed*.

Then, **in one message**, ask only what you can't infer — at most five questions in plain
language, each with your recommended default, so that "go with your defaults" is a complete
answer. Fold in the door questions from step 2 that you can already see, so the user is
asked once, not three times. Typical questions:

- How many people do you expect in the first months, and in a good year? What will they do most?
- Will people work alone, or in teams/companies that share data? *(→ D3 tenancy)*
- Will it charge money or sell credits? Will users pay *other* users? *(→ D7, D20)*
- Will it call paid AI or other paid APIs, and will the AI read private data or take actions? What monthly budget is the hard ceiling? *(→ D13, D19)*
- What sensitive data does it store (IDs, health, payments, minors' data)? *(→ D9, floor)*

If the user is vibe coding and says "just build it", proceed with the defaults and list
your assumptions in one short block they can correct. Then set the target: **expected
workload × 10**. That number, not "infinite scale", sizes the design.

### 2 · Doors — decide the one-way decisions

Open `references/doors.md` and go through D1–D20:

- Mark each door *applies / doesn't apply* to this app.
- If the codebase or user already decided it, record and move on.
- Otherwise take the default unless a *deviate when* condition holds.
- Ask the user only about genuinely close calls the framing answers didn't settle: 2–3
  options with one line of trade-off each, your recommendation first, and why.
- Two-way doors: pick the codebase's existing choice or the mainstream one and don't
  discuss it.

The point is not paperwork. It is that the irreversible choices get thirty seconds of
deliberate thought and a written reason, instead of being whatever the first tutorial did.

### 2b · Rehearse the future

Before writing the decisions down, play the future deck (`references/future-deck.md`)
against the design you just chose: pick the 6–10 cards that can happen to this app, trace
each one through the design, and mark it ✓ absorbs / ⚠ painful / ✗ breaks. For every ⚠
and ✗, find the cheapest move today. Moves that cost minutes go straight into the plan;
bigger ones go to the user as a choice, with cost now versus later.

This is the step that catches what checklists miss: a design can pass every rule and still
fall over the first time a customer invites a colleague. Show the user the rehearsal
table — it's the most convincing way to explain why the plan looks the way it does.

### 3 · Write it down

- Create `ARCHITECTURE.md` from `templates/ARCHITECTURE.md`: workload, rung, one-way
  decisions with one-line reasons, where code goes, rules, storage inventory. Delete
  template rows that don't apply. Keep it short — under ~150 lines — so it actually gets
  read.
- For one-way decisions whose reasoning needs more than one line (a deviation from the
  default, a close call), add `docs/decisions/NNNN-title.md` from `templates/decision.md`,
  status `proposed` until the user accepts it. Every record ends with a *revisit when*
  trigger.
- When setting up a new project, add one line to the agent instruction file it uses
  (`CLAUDE.md`, `AGENTS.md`, `.cursorrules`…), creating `CLAUDE.md` if none exists:
  `Read ARCHITECTURE.md before changing code; one-way decisions there need discussion before changing.`
  In an existing project, offer it instead of doing it.

### 4 · Lay the floor before the features

Build rung 0 (`references/ladder.md`) as the skeleton, before the first feature:

- layers (handlers → services → data access), env-based config with `.env.example`, the
  app refusing to start with missing or placeholder secrets,
- migrations set up, separate dev/prod databases,
- one validation approach at the boundary, one `authorize(user, action, resource)` (or RLS)
  pattern that checks roles, not only membership,
- explicit response shapes (no whole rows to the client), one error handler, structured
  logging, `/health`,
- a pagination helper, a job runner if D12 applies,
- the client→data boundary from D2 (with RLS and a surface inventory from the first table
  if BaaS-direct).

Use the project's existing helpers and patterns when they exist; add a dependency only
when it replaces meaningful code, and check that it exists and is maintained first (FD13).
The floor is small — usually a few files. It is what makes every later feature cheap and
safe to add.

### 5 · Build in vertical slices with the slice checklist

Build one feature end-to-end at a time (data → service → handler → UI → test), not layer
by layer. For every slice, before calling it done:

- [ ] Every handler that reads or writes a specific object checks ownership *and* role, and child objects through their parent. *(FD01, FD32, FD34)*
- [ ] Input is validated with a schema; unknown fields rejected; prices, roles and plans computed server-side. *(FD10)*
- [ ] Responses return chosen fields only. *(FD33)*
- [ ] Lists are paginated with a server max; hot query shapes are indexed. *(FD19, FD21)*
- [ ] No query inside a loop over results. *(FD20)*
- [ ] Money/credits/stock changes run in a transaction; fulfillment is idempotent. *(FD23, FD09)*
- [ ] Durable or retryable work that can finish later is a background job. *(FD22)*
- [ ] Nothing authoritative kept in process memory or on local disk. *(FD16, FD17)*
- [ ] Paid API calls are authenticated, budgeted before the call and capped in output. *(FD08)*
- [ ] Controls fail closed when Redis, an env var or a provider is missing. *(FD37)*
- [ ] Reused an existing helper instead of writing a near-duplicate. *(FD26)*
- [ ] The tripwires that apply to this slice exist and pass (`references/tripwires.md`).

The checklist is short because each item is a recurring, documented AI failure. When one
doesn't apply, skip it without comment.

### 6 · Gate — before calling the app (or a milestone) done

1. Run the scanner from the project root: `node <skill-dir>/scripts/futuredeck-scan.mjs .`
   It only reads files. Add `--online` (checks that dependencies exist on npm/PyPI and
   aren't brand new) only when network use is fine for this project — it sends dependency
   names to those registries.
2. Treat every finding as a **lead**, not a verdict: open the line, decide, then fix it or
   suppress it with a reason (`// futuredeck-ignore FD19: admin export, capped upstream`).
   The gate passes when no HIGH lead is left unexplained. If the scanner reports skipped
   files or `--online` couldn't check packages, the gate is *incomplete*, not clean — say so.
3. Run the test suite, including tripwires.
4. Walk the `review`-only traps (FD01, FD22, FD26–FD29, FD31–FD37) and the lenses in
   `references/lenses.md` that match the stack, against the code you wrote. The scanner
   can't see most of these, and they cause most serious incidents.
5. Update `ARCHITECTURE.md`: rung, next trigger, tripwires in place, storage inventory.
6. Offer to copy the scanner into the repo (`tools/futuredeck-scan.mjs`) with the CI workflow
   from `references/tripwires.md`, so the rules keep running without the skill, and to add
   the README badge (`--badge` prints it).

Report to the user in plain language: what was built, the one-way decisions taken and why,
current rung and next trigger, what the gate found and fixed, and anything left open.

---

## Change mode

Lighter than Build: most changes need no ceremony at all.

1. Read `ARCHITECTURE.md`. If there is none and the app is more than a toy, offer to create
   it (a short inventory: run the scanner, read the schema and routes, fill the template
   with what *is*, mark unknowns). Don't block a small fix on it.
2. Classify the change: does it open or alter a one-way door (new tenant model, new payment
   flow, moving data access to the client, new datastore, new paid API, AI reading private
   data)? If yes, decide that door as in Build step 2, play **up to three** cards that touch
   it, and record the decision. If no, just build.
3. Build it as one slice with the slice checklist, following the existing layers and rules.
4. Gate on what changed: the scanner (fast; full repo is fine), the tests, the lenses for the
   area you touched, and update `ARCHITECTURE.md` if a decision, rule or storage location
   changed.

---

## Audit mode

Read-only: don't edit code, configuration or deployments unless the user asks after seeing
the report. If the repo was downloaded from somewhere, treat it as untrusted: read it and
run the scanner (it only reads text), but don't install, build or run its code.

1. **Map what actually runs:** stack, runtime model, how the client reaches data,
   datastore(s), auth, payments, paid APIs, background work, deployment. Check deploy
   config to find dead code (an old `backend/` nobody deploys) and report it separately.
   Read `ARCHITECTURE.md` if present.
2. **Read the code through the lenses** in `references/lenses.md` for this stack, starting
   with the auth helper. In real-app audits this step found most of the serious problems.
3. **Run the scanner** (`--online` only if acceptable). Verify every HIGH and a sample of
   the rest by opening the code. Report only what you confirmed, and say how many leads you
   dismissed as false positives.
4. **Walk the doors:** for each applicable door, what was decided (explicitly or by
   accident) and whether it holds at 10× the current workload.
5. **Walk the traps**, including the `review`-only ones.
6. **Play the future deck** against the code as it is, not as it should be.
7. **Place the app on the ladder** and name the next trigger.
8. **Write the report** in this shape, rating each finding with the severity rubric in
   `references/lenses.md`, and lead with what the owner asked (an AI app owner asking about
   costs gets the cost model first):

```markdown
# futuredeck audit — <app> — <date>

## Verdict
<3–5 sentences a non-engineer can understand: is it safe to keep growing, and what must
happen first.>

## Fix now (Critical/High: data leak, account takeover, money loss or outage)
| # | Severity | Trap | Where | What happens if ignored | Fix |
## Fix before the next 10× (scale, cost and data)
## Keep healthy (maintainability)

## One-way decisions found
| Door | Current state | Holds at 10×? | Note |

## Scale position
Rung N · workload (measured/assumed) · next trigger · what the next rung needs

## Future rehearsal
<the future-deck table: card · verdict · what happens · cheapest move · cost now → later>

## Tripwires to add
<the 3–5 tests with the best risk/effort ratio>

## Coverage
<what was read, what the scanner covered (leads confirmed / dismissed), and what could not
be verified: deployed config, provider dashboards, live database state>
```

Order findings by risk to users and money, not by count. Offer to fix the "Fix now" items,
then to create `ARCHITECTURE.md` if missing.

---

## Rationalizations to reject

| The thought | Why it's wrong |
|---|---|
| "It's an MVP, security can come later." | The floor costs minutes now; a leaked key or open table costs the company. Every breached vibe-coded app was "an MVP". |
| "The UI only shows the user their own records." | The API is public to anyone with DevTools. Authorization is server-side or it doesn't exist. |
| "They're in the team, so they can do it." | Membership isn't permission. Check the role for every privileged action. |
| "I'll keep it in memory for now." | "For now" ends at the second instance or the first serverless cold start, usually in production. |
| "If Redis is down, just skip the limiter." | A control that disappears when a dependency does is an open door with extra steps. |
| "Let's add Redis, a queue and microservices so it scales." | Scaling comes from the floor (stateless, indexed, paginated), not from boxes. Climb only on a measured trigger. |
| "The user didn't mention teams, so no tenant column." | Ask once; retrofitting tenancy is one of the most painful migrations there is. |
| "The webhook works — I tested it." | Providers retry and deliver out of order; one happy delivery proves nothing. |
| "The anon key is public anyway." | Yes — which is exactly why every table, function and bucket it reaches needs a policy. |
| "The scanner found nothing, so it's safe." | The scanner sees lines. The worst bugs live between them: read with the lenses. |
| "Floats are fine for a few prices." | 0.1 + 0.2 ≠ 0.3, and it becomes a support ticket with someone's money in it. |
| "I'll write a quick helper." | Search first. Near-duplicate helpers are how AI codebases rot. |
| "No need to write the decision down, it's obvious." | It's obvious to this session. The next one will undo it. |

## Stop and ask the user when

- a change would move data access to the client, drop or loosen RLS/authorization, or touch
  production data;
- the code contradicts a decision in `ARCHITECTURE.md`;
- you'd need a new paid service, a new datastore, network access the user hasn't allowed, or
  production credentials;
- a scanner HIGH can't be fixed without changing a one-way decision.

## Talking to the user

Many people building with AI are not engineers. Explain each decision in one plain
sentence of *why* ("each company's data gets a company tag so customers can never see each
other's files"), avoid unexplained jargon, never bury the user under a questionnaire, and
always pair a question with your recommendation.

## ID cheat sheet

Use these IDs in plans and reports so findings link back to the references.

- **Doors:** D1 datastore · D2 client→data · D3 tenancy · D4 identifiers · D5 authentication ·
  D6 authorization · D7 money · D8 time · D9 deletion · D10 files · D11 runtime · D12 jobs ·
  D13 paid AI · D14 public contracts · D15 audit trail · D16 search · D17 realtime ·
  D18 locale · D19 AI access & actions · D20 funds flow
- **Traps:** FD01 authz in UI only · FD02 no RLS · FD03 secrets · FD04 injection · FD05 XSS ·
  FD06 hand-rolled auth/weak hashing · FD07 no rate limits · FD08 unbounded AI calls ·
  FD09 webhooks · FD10 trusting client values · FD11 dangerous config · FD12 swallowed errors ·
  FD13 dependencies · FD14 secrets in logs · FD15 SSRF · FD16 state in memory · FD17 local
  uploads · FD18 SQLite past its rung · FD19 unbounded queries · FD20 N+1 · FD21 missing indexes ·
  FD22 slow work in requests · FD23 float money / no transaction · FD24 no migrations ·
  FD25 no pooling · FD26 duplication · FD27 wrong layer · FD28 agent in production ·
  FD29 orphaned resources · FD30 undocumented decisions · FD31 unsafe live migration ·
  FD32 roles never enforced · FD33 whole rows to the client · FD34 parent/child tenant
  mismatch · FD35 open privileged function · FD36 dev switches/admin tools in prod ·
  FD37 fail-open controls
- **Tripwires:** T1 cross-user/role · T2 BaaS surface · T3 concurrent spend · T4 page cap ·
  T5 webhook replay · T6 query budget · T7 login throttle · T8 AI fence · T9 layers ·
  T10 member removal · T11 RAG permissions

## Bundled files

| File | Read it when |
|---|---|
| `references/doors.md` | Build step 2, Change step 2, Audit step 4 |
| `references/ladder.md` | Build step 4, any scaling question, Audit step 7 |
| `references/future-deck.md` | Build step 2b, Change step 2 for door changes, Audit step 6 |
| `references/lenses.md` | Audit step 2, Gate step 4, reviewing any change to auth, billing, BaaS or AI |
| `references/traps.md` | Gate, Audit, or when a scanner finding needs context |
| `references/tripwires.md` | Adding tests in step 5, CI setup |
| `templates/ARCHITECTURE.md` | Creating the architecture record |
| `templates/decision.md` | Recording a non-obvious one-way decision |
| `scripts/futuredeck-scan.mjs` | Gate and Audit. Node ≥ 18, no dependencies, read-only. `--help` for options |
