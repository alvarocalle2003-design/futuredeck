# Tripwires

A rule written in a markdown file is a suggestion: the next agent session may not read it,
or may "simplify" it away. A rule written as a **failing test** survives. Tripwires are
small tests (architecture fitness functions, in the language of *Building Evolutionary
Architectures*) that turn the most dangerous traps into red builds.

Add only the tripwires whose trap applies to the app (an app without payments needs no T5).
Adapt the examples to the project's test runner and HTTP layer — they are patterns, not
drop-in files. Three rules make a tripwire trustworthy:

1. **Positive control first.** Prove the allowed case works (the owner *can* read) before
   asserting the denied case. A test where everything returns 404 proves nothing.
2. **Seed through trusted code.** Create fixtures with server-side helpers or SQL, never by
   trusting client-supplied values the app itself would reject (prices, roles).
3. **Real engine.** Concurrency, RLS and query-count tests run against the same database
   engine as production, not an in-memory fake.

| ID | Guards against | Add when the app has… |
|---|---|---|
| T1 | FD01, FD32, FD34 cross-user / cross-role access | any per-user or per-org data |
| T2 | FD02, FD35 open tables, functions, buckets | Supabase/Firebase reached from the client |
| T3 | FD23 double spending | money, credits, stock, seats, quotas |
| T4 | FD19 unbounded lists | any list endpoint |
| T5 | FD09 webhook forgery, replays, duplicate fulfillment | incoming payment webhooks |
| T6 | FD20 N+1 | list endpoints that show related data |
| T7 | FD07 brute force | login / OTP / password reset |
| T8 | FD08 runaway AI spend | calls to paid AI APIs |
| T9 | FD27 layer leaks | more than a handful of files |
| T10 | ♥7 revocation | teams / shared workspaces |
| T11 | D19 RAG leaks | retrieval over private documents |
| CI | everything `scan` covers | always |

---

## T1 · User B cannot touch user A's things (and members can't do admin things)

The single most valuable test in a multi-user app. Write it for every resource type and
every privileged action.

```ts
// vitest / jest + a supertest-style helper; adapt to your stack
test("T1: a user cannot read or modify another user's invoice", async () => {
  const alice = await createUserAndLogin();
  const bob = await createUserAndLogin();
  const invoice = await seedInvoice({ ownerId: alice.id, amountCents: 1000 }); // trusted helper

  expect((await alice.get(`/api/invoices/${invoice.id}`)).status).toBe(200); // positive control
  expect((await bob.get(`/api/invoices/${invoice.id}`)).status).toBe(404);   // 404: don't confirm it exists
  expect((await bob.patch(`/api/invoices/${invoice.id}`, { note: "x" })).status).toBe(404);
  expect((await bob.delete(`/api/invoices/${invoice.id}`)).status).toBe(404);
  const list = await bob.get("/api/invoices").then(r => r.json());
  expect(list.items.map((i: any) => i.id)).not.toContain(invoice.id);
});

test("T1: a plain member cannot remove the owner or open billing", async () => {
  const { team, owner, member } = await seedTeam({ roles: ["owner", "member"] });
  expect((await owner.get(`/api/teams/${team.id}/billing`)).status).toBe(200);
  expect((await member.post(`/api/teams/${team.id}/billing/portal`)).status).toBe(403);
  expect((await member.delete(`/api/teams/${team.id}/members/${owner.id}`)).status).toBe(403);
});
```

```python
# pytest + Django/FastAPI test client
def test_t1_user_cannot_read_others_invoice(client_for, seed_invoice):
    alice, bob = client_for("alice"), client_for("bob")
    inv = seed_invoice(owner="alice", amount_cents=1000)
    assert alice.get(f"/api/invoices/{inv.id}").status_code == 200
    assert bob.get(f"/api/invoices/{inv.id}").status_code == 404
    assert bob.patch(f"/api/invoices/{inv.id}", json={"note": "x"}).status_code == 404
```

For nested routes, also check the parent–child link: Bob's own project ID with Alice's task
ID must fail (FD34).

## T2 · The public key can only do what the owner allows (Supabase)

Uses only the public anon key — exactly what an attacker has after opening DevTools — plus
real sessions for an owner and a stranger.

```ts
import { createClient } from "@supabase/supabase-js";
const url = process.env.SUPABASE_URL!, anonKey = process.env.SUPABASE_ANON_KEY!;
const anon = createClient(url, anonKey);

test("T2: documents are private to their owner", async () => {
  const owner = await signedInClient("owner@test.dev");      // helper: signs in, returns client
  const stranger = await signedInClient("stranger@test.dev");
  const row = await seedDocument({ ownerId: owner.userId }); // seeded with the service role in test setup

  expect((await owner.from("documents").select("id").eq("id", row.id)).data).toHaveLength(1); // positive control
  expect((await anon.from("documents").select("id").eq("id", row.id)).data ?? []).toHaveLength(0);
  expect((await stranger.from("documents").select("id").eq("id", row.id)).data ?? []).toHaveLength(0);

  const valid = { title: "x", owner_id: owner.userId };       // a payload the schema accepts
  expect((await stranger.from("documents").insert(valid)).error).not.toBeNull();
  const { data: upd } = await stranger.from("documents").update({ title: "pwned" }).eq("id", row.id).select();
  expect(upd ?? []).toHaveLength(0);
});

test("T2: users cannot raise their own privileges", async () => {
  const user = await signedInClient("user@test.dev");
  await user.from("profiles").update({ role: "admin", credits: 1e6 }).eq("id", user.userId);
  const p = await readProfileAsService(user.userId);
  expect(p.role).toBe("member");
});
```

Also in CI, against a freshly migrated database (covers tables, not functions or buckets):

```sql
select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ('public') and c.relkind in ('r','p') and not c.relrowsecurity;  -- must be empty
```

Edge functions: call each one without an `Authorization` header and with a stranger's token;
anything that isn't a provider webhook must refuse. Firebase: the same assertions with the
rules emulator (`@firebase/rules-unit-testing`).

## T3 · Two spends at once can't overdraw

The bug only appears under concurrency, so the test must create it — on separate database
connections, against the real engine.

```ts
test("T3: concurrent purchases cannot spend the same credits twice", async () => {
  const user = await seedUserWithCredits(10);
  const results = await Promise.allSettled(
    Array.from({ length: 5 }, () => spendCredits(user.id, 10)) // each wants all 10; each uses its own transaction
  );
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
  expect(await getBalance(user.id)).toBe(0);                  // never negative
  expect(await ledgerSum(user.id)).toBe(0);                   // ledger agrees with the balance
});
```

## T4 · Lists are capped by the server

```ts
test("T4: list endpoints cap page size", async () => {
  await seedInvoices(user, 250);
  const res = await user.get("/api/invoices?limit=100000");
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.items.length).toBeLessThanOrEqual(100);
  expect(body.nextCursor).toBeTruthy();
});
```

## T5 · Webhooks: forged rejected, replays and duplicates fulfill once

```ts
test("T5: webhook verifies signatures and fulfills each purchase once", async () => {
  const completed = makeEvent("checkout.session.completed", { session: "cs_1", userId: user.id, credits: 50 });
  expect((await postWebhook(completed, { signature: "forged" })).status).toBe(400);

  await Promise.all([postWebhook(completed, { signature: sign(completed) }),
                     postWebhook(completed, { signature: sign(completed) })]); // concurrent redelivery
  const asyncPaid = makeEvent("checkout.session.async_payment_succeeded", { session: "cs_1", userId: user.id, credits: 50 });
  await postWebhook(asyncPaid, { signature: sign(asyncPaid) });                 // different event, same purchase
  expect(await getBalance(user.id)).toBe(50);
});
```

Add the out-of-order case your provider can produce (e.g. a refund event before the payment
event was processed). With Stripe, `stripe.webhooks.generateTestHeaderString` produces valid
test signatures.

## T6 · Query budget per endpoint

Counts queries for the request only, at two data sizes, so an N+1 introduced in six months
turns the build red.

```ts
// Prisma: the client the endpoint uses must be created with query events enabled:
// new PrismaClient({ log: [{ emit: "event", level: "query" }] })
test("T6: invoice list uses a constant number of queries", async () => {
  const countFor = async (n: number) => {
    await resetAndSeedInvoices(user, n);
    let count = 0;
    const off = onQuery(() => count++);          // subscribe after seeding
    const res = await user.get("/api/invoices");
    off();
    expect(res.status).toBe(200);
    return count;
  };
  const small = await countFor(5), big = await countFor(50);
  expect(big).toBe(small);                       // same budget for 5 rows or 50
  expect(big).toBeLessThanOrEqual(3);
});
```

```python
# Django
def test_t6_invoice_list_query_budget(client, django_assert_max_num_queries, make_invoices):
    for n in (5, 50):
        make_invoices(n)
        with django_assert_max_num_queries(3):
            assert client.get("/api/invoices").status_code == 200
```

## T7 · Login is rate limited

```ts
test("T7: repeated failed logins are throttled", async () => {
  const attempts = [];
  for (let i = 0; i < 30; i++) attempts.push(await anon.post("/api/login", { email: "a@b.c", password: "wrong" }));
  expect(attempts.some(r => r.status === 429)).toBe(true);
  // and with the limiter's store unavailable, logins must not become unlimited (FD37)
});
```

## T8 · Paid AI calls are fenced

```ts
test("T8: AI endpoint requires auth and enforces its own quota", async () => {
  const model = mockModel();                                  // never hit the real provider in tests
  expect((await anon.post("/api/summarize", { text: "hi" })).status).toBe(401);
  for (let i = 0; i < DAILY_QUOTA; i++) expect((await user.post("/api/summarize", { text: "hi" })).status).toBe(200);
  const over = await user.post("/api/summarize", { text: "hi" });
  expect(over.status).toBe(429);
  expect((await over.json()).code).toBe("quota_exceeded");    // the quota, not a generic limiter
  expect(model.calls).toHaveLength(DAILY_QUOTA);              // rejected requests never reached the model
});

test("T8: every model call sets an output limit", async () => {
  const model = mockModel();
  await summarize("hi");
  expect(model.calls.length).toBeGreaterThan(0);
  for (const c of model.calls) expect(c.maxOutputTokens ?? c.max_tokens).toBeGreaterThan(0);
});
```

## T9 · Layers don't leak

A fitness function that keeps business logic independent of the web framework and the UI.
No dependencies (Node ≥ 20 for recursive `readdirSync`):

```ts
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

test("T9: services do not import the web framework or UI", () => {
  const dir = "src/services";
  for (const f of readdirSync(dir, { recursive: true }) as string[]) {
    if (!/\.(ts|js)$/.test(f)) continue;
    const src = readFileSync(join(dir, f), "utf8");
    expect(src, f).not.toMatch(/from ["'](next\/|express|react|@\/app\/|@\/components\/)/);
  }
});
```

For bigger codebases: `dependency-cruiser` (JS/TS) or `import-linter` (Python) express the
same rule as config.

## T10 · Removing a member removes their access

```ts
test("T10: a removed member loses access everywhere", async () => {
  const { team, admin, member } = await seedTeam({ roles: ["admin", "member"] });
  const project = await member.post("/api/projects", { name: "theirs", teamId: team.id }).then(r => r.json());
  expect((await member.get(`/api/projects/${project.id}`)).status).toBe(200);   // positive control

  await admin.delete(`/api/teams/${team.id}/members/${member.id}`);
  expect((await member.get(`/api/projects/${project.id}`)).status).toBe(404);    // even one they created
  expect((await member.get("/api/projects").then(r => r.json())).items).toHaveLength(0);
  // extend: API keys, share links, queued exports and realtime channels they held
});
```

## T11 · Retrieval respects permissions

```ts
test("T11: an unshared document disappears from retrieval and citations", async () => {
  const { owner, colleague } = await seedTeamPair();
  const doc = await seedDocument({ ownerId: owner.id, text: "the secret is 42", sharedWith: [colleague.id] });
  await indexDocument(doc.id);
  expect((await retrieve(colleague, "what is the secret")).map(c => c.docId)).toContain(doc.id); // positive control

  await unshare(doc.id, colleague.id);
  const chunks = await retrieve(colleague, "what is the secret");
  expect(chunks.map(c => c.docId)).not.toContain(doc.id);
  const answer = await ask(colleague, "what is the secret", { model: mockModel() });
  expect(answer.citations.map((c: any) => c.docId)).not.toContain(doc.id);
});
```

## CI · Run the scanner on every push

```yaml
# .github/workflows/futuredeck.yml
name: futuredeck
on: [push, pull_request]
jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - run: node tools/futuredeck-scan.mjs . --fail-on high
```

Copy `futuredeck-scan.mjs` into the repo (e.g. `tools/futuredeck-scan.mjs`) so CI doesn't
depend on the skill being installed. Keep CI away from production secrets and databases.
