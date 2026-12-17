// Self-check for futuredeck-scan: `node scripts/futuredeck-scan.test.mjs` (Node >= 18.3). Builds a throwaway app
// full of known traps plus a clean one, and checks what the scanner reports.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { scan } from "./futuredeck-scan.mjs";

function app(files) {
  const root = mkdtempSync(join(tmpdir(), "futuredeck-"));
  for (const [p, c] of Object.entries(files)) { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), c); }
  return root;
}
const has = (res, id, file) => res.findings.some((f) => f.id === id && (!file || f.file === file));
const fake = (prefix, n) => prefix + "a1B2c3D4e5".repeat(Math.ceil(n / 10)).slice(0, n); // built at runtime so this file holds no key-shaped literal

const BAD = {
  "package.json": JSON.stringify({ dependencies: { express: "^4", "express-session": "^1", openai: "^4", multer: "^1" } }),
  ".env.local": "NEXT_PUBLIC_OPENAI_API_KEY=abc\n",
  "src/config.ts": `export const stripe = "${fake("sk_live_", 24)}";\n`,
  "src/api/server.ts": [
    'import express from "express";',
    'import session from "express-session";',
    'import multer from "multer";',
    "const sessionsCache = new Map();",
    "app.use(session({ secret: process.env.S }));",
    'const upload = multer({ dest: "uploads/" });',
    'app.get("/users", async (req, res) => { const r = await db.query(`SELECT * FROM users WHERE name = \'${req.query.name}\'`); res.json(r); });',
    'app.post("/buy", async (req, res) => { await charge(req.body.price); await prisma.order.create({ data: req.body }); });',
    "app.get('/all', async (req, res) => res.json(await prisma.invoice.findMany()));",
    "for (const o of orders) {",
    "  const c = await prisma.customer.findUnique({ where: { id: o.customerId } });",
    "}",
    "try { risky() } catch (e) {}",
    'app.post("/login", (req, res) => { console.log("login", req.body.password); });',
    'const out = await client.chat.completions.create({ model: "x", messages });',
    "app.get('/preview', async (req, res) => res.send(await fetch(req.query.url)));",
  ].join("\n"),
  "src/api/webhook.ts": 'export async function POST(req) { const event = await req.json(); await grantCredits(event.data); }\n',
  "src/components/Post.tsx": "export const Post = ({ html }) => <div dangerouslySetInnerHTML={{ __html: html }} />;\n",
  "prisma/schema.prisma": [
    'datasource db { provider = "postgresql" url = env("DATABASE_URL") }',
    "model Invoice {",
    "  id String @id",
    "  amount Float",
    "  userId String",
    "  user User @relation(fields: [userId], references: [id])",
    "}",
  ].join("\n"),
  "supabase/migrations/001.sql": "create table public.documents (\n  id uuid primary key,\n  owner_id uuid references auth.users\n);\n",
  "app/views.py": [
    "from django.http import JsonResponse",
    "def search(request):",
    "    cursor.execute(f\"SELECT * FROM t WHERE q = '{request.GET['q']}'\")",
    "    try:",
    "        x()",
    "    except Exception:",
    "        pass",
    "    return JsonResponse(list(Item.objects.all()))",
  ].join("\n"),
};

const CLEAN = {
  "package.json": JSON.stringify({ dependencies: { express: "^4", "@upstash/ratelimit": "^1" } }),
  "package-lock.json": "{}",
  "ARCHITECTURE.md": "# Architecture\n",
  "src/api/server.ts": [
    'import express from "express";',
    "const r = await db.query('SELECT * FROM users WHERE name = $1', [name]);",
    "const items = await prisma.invoice.findMany({ where: { ownerId: user.id }, take: 50 });",
    "const all = await prisma.invoice.findMany(); // futuredeck-ignore FD19: tiny lookup table",
    "try { risky() } catch (e) { logger.error(e); throw e; }",
    'const out = await client.chat.completions.create({ model: "x", messages, max_tokens: 500 });',
  ].join("\n"),
  "src/api/webhook.ts": "export async function POST(req) { const event = stripe.webhooks.constructEvent(raw, sig, secret); await markProcessed(event.id); }\n",
  "prisma/schema.prisma": "model Invoice {\n  id String @id\n  amountCents Int\n  userId String\n  user User @relation(fields: [userId], references: [id])\n  @@index([userId])\n}\n",
  "tests/fixtures.ts": `export const KEY = "sk-${"x".repeat(40)}";\n`,
};

test("finds the known traps in a bad app", async () => {
  const root = app(BAD);
  try {
    const res = await scan(root);
    for (const id of ["FD02", "FD03", "FD04", "FD05", "FD08", "FD09", "FD10", "FD12", "FD14", "FD15", "FD16", "FD17", "FD19", "FD20", "FD21", "FD23", "FD30"])
      assert.ok(has(res, id), `expected ${id}; got ${[...new Set(res.findings.map((f) => f.id))].join(",")}`);
    assert.ok(has(res, "FD03", "src/config.ts"), "live Stripe key");
    assert.ok(has(res, "FD03", ".env.local"), "secret behind NEXT_PUBLIC_");
    assert.ok(has(res, "FD04", "app/views.py"), "python f-string SQL");
    assert.ok(has(res, "FD12", "app/views.py"), "except: pass");
    assert.ok(has(res, "FD13"), "missing lockfile");
    assert.ok(res.findings.every((f) => f.snippet === undefined), "no source snippets by default");
    const shown = await scan(root, { showSnippets: true });
    assert.ok(!JSON.stringify(shown).includes(fake("sk_live_", 24)), "secret values never reach the output");
    assert.ok(shown.findings.filter((f) => f.id === "FD03").every((f) => !f.snippet), "no snippet for secret findings");
    assert.ok(shown.findings.some((f) => f.snippet), "--show-snippets shows other lines");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("stays quiet on the safe equivalents", async () => {
  const root = app(CLEAN);
  try {
    const res = await scan(root);
    assert.deepEqual(res.findings, [], JSON.stringify(res.findings, null, 2));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("badge reports rung and HIGH count", async () => {
  const root = app({ "ARCHITECTURE.md": "Current rung: 1 (one server)\n", "package-lock.json": "{}", "package.json": "{}" });
  try {
    const { badge } = await import("./futuredeck-scan.mjs");
    const b = badge(root, await scan(root));
    assert.match(b, /futuredeck-rung%201%20%C2%B7%200%20high-brightgreen/);
    writeFileSync(join(root, "ARCHITECTURE.md"), "Current rung: unknown\n");
    assert.match(badge(root, await scan(root)), /rung%20unknown%20%C2%B7%200%20high-lightgrey/, "placeholder rung is neutral, not green");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// Regression fixtures from the calibration on 17 open-source apps (scan-results-v2/CALIBRATION.md).
const SUPA = {
  "package.json": JSON.stringify({ dependencies: { "@supabase/supabase-js": "^2" } }),
  "package-lock.json": "{}",
  "ARCHITECTURE.md": "# Architecture\n",
  "supabase/config.toml": "[functions.send-blast]\nverify_jwt = false\n\n[functions.me]\nverify_jwt = false\n\n[functions.stripe-hook]\nverify_jwt = false\n",
  "supabase/functions/send-blast/index.ts": 'const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);\nDeno.serve(async (req) => { const { html } = await req.json(); await sendToEveryone(admin, html); });\n',
  "supabase/functions/me/index.ts": 'const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);\nDeno.serve(async (req) => { const { data } = await admin.auth.getUser(token); });\n',
  "supabase/functions/stripe-hook/index.ts": 'const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);\nDeno.serve(async (req) => { const event = await stripe.webhooks.constructEventAsync(body, sig, secret); });\n',
  "supabase/functions/create-payment/index.ts": [
    'import Stripe from "https://esm.sh/stripe";',
    "Deno.serve(async (req) => {",
    "  const { amount = 500, description } = await req.json();",
    "  const session = await stripe.checkout.sessions.create({ line_items: [{ price_data: { currency: 'usd', unit_amount: amount } }] });",
    "});",
  ].join("\n"),
  "supabase/migrations/001_init.sql": [
    "create table public.profiles (",
    "  id uuid primary key references auth.users,",
    "  full_name text,",
    "  is_admin boolean default false",
    ");",
    "alter table public.profiles enable row level security;",
    'create policy "own profile" on public.profiles for update using (auth.uid() = id);',
    "create table public.members (",
    "  id uuid primary key,",
    "  workspace_id uuid not null references public.workspaces(id),",
    "  user_id uuid not null,",
    "  note_id uuid,",
    "  FOREIGN KEY (user_id) REFERENCES auth.users(id),",
    "  unique (workspace_id, user_id)",
    ");",
    "alter table public.members enable row level security;",
    'create table public.votes ("chatId" uuid not null references public.chats(id), "messageId" uuid not null references public.messages(id),',
    '  primary key ("chatId", "messageId"));',
    "create table public.wallets (",
    "  id uuid primary key,",
    "  owner_id uuid unique references auth.users,",
    "  credits integer default 0",
    ");",
    "alter table public.wallets enable row level security;",
    'create policy "own wallet" on public.wallets for update using (auth.uid() = owner_id);',
    "create trigger protect_wallet_credits before update on public.wallets for each row execute function prevent_credit_change();",
    "-- create table public.ghost (id int);",
    "grant all on all routines in schema public to anon;",
  ].join("\n"),
  "src/components/ui/chart.tsx": [
    "export const ChartStyle = ({ id, config }) => (",
    "  <style",
    "    dangerouslySetInnerHTML={{",
    "      __html: Object.entries(THEMES).map(([theme, prefix]) => css(prefix, id, config)).join('\\n'),",
    "    }}",
    "  />",
    ");",
  ].join("\n"),
};

test("Supabase traps: service-role functions, self-granted privileges, grants, payment amounts", async () => {
  const root = app(SUPA);
  try {
    const res = await scan(root);
    const f = (id, re) => res.findings.filter((x) => x.id === id && re.test(x.title));
    assert.equal(f("FD35", /send-blast/).length, 1, "verify_jwt=false + service role + no caller check");
    assert.equal(f("FD35", /send-blast/)[0].severity, "high");
    assert.equal(f("FD35", /"me"|stripe-hook/).length, 0, "getUser or a webhook signature is a caller check");
    assert.equal(f("FD32", /profiles.*is_admin/)[0]?.severity, "high", "users can set their own is_admin");
    assert.equal(f("FD32", /wallets/).length, 0, "a guard trigger protects the column");
    assert.equal(f("FD02", /all routines/)[0]?.severity, "high", "grant all routines to anon");
    assert.ok(res.findings.some((x) => x.id === "FD10" && x.severity === "high" && x.file.includes("create-payment")), "amount from the request body");
    const fk = res.findings.filter((x) => x.id === "FD21").map((x) => x.title);
    assert.ok(!fk.some((t) => /FOREIGN/i.test(t.split(" has")[0].split(".")[1])), "FOREIGN KEY line is not a column: " + fk);
    assert.ok(fk.some((t) => t.includes("members.user_id")), "table-level FOREIGN KEY column still checked");
    assert.ok(!fk.some((t) => t.includes("members.workspace_id")), "leading column of a composite UNIQUE counts as indexed");
    assert.ok(!fk.some((t) => t.includes("votes.chatId")), "leading column of a composite PRIMARY KEY counts as indexed");
    assert.ok(fk.some((t) => t.includes("votes.messageId")), "second PK column is not covered");
    assert.ok(!res.findings.some((x) => x.title.includes("ghost")), "SQL comments are ignored");
    assert.ok(!res.findings.some((x) => x.id === "FD05"), "shadcn chart <style> is not XSS");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("committed .env with placeholders is low; a Python form named *webhook* is not a handler", async () => {
  const root = app({
    "package-lock.json": "{}", "package.json": "{}", "ARCHITECTURE.md": "x\n",
    ".env": "SECRET_KEY=changethis\nPOSTGRES_PASSWORD=changethis\nDATABASE_URL=postgresql://app:app@localhost:5432/app\nVITE_SUPABASE_PUBLISHABLE_KEY=" + fake("pk", 30) + "\n",
    "hc/integrations/webhook/views.py": "from django.shortcuts import render\ndef webhook_form(request):\n    form = WebhookForm(request.POST)\n    return render(request, 'x.html', {'form': form})\n",
    "shop/views.py": "from django.http import HttpResponse\ndef stripe_webhook(request):\n    event = json.loads(request.body)\n    grant_credits(event)\n    return HttpResponse()\n",
  });
  try {
    const res = await scan(root);
    const env = res.findings.filter((x) => x.id === "FD03");
    assert.ok(env.length && env.every((x) => x.severity === "low"), JSON.stringify(env));
    assert.ok(!res.findings.some((x) => x.id === "FD09" && x.file.includes("integrations")), "form view is not a webhook");
    assert.ok(res.findings.some((x) => x.id === "FD09" && x.severity === "high" && x.file === "shop/views.py"), "real unsigned webhook still found");
    writeFileSync(join(root, ".env"), "SECRET_KEY=" + fake("q", 40) + "\n");
    assert.equal((await scan(root)).findings.find((x) => x.id === "FD03")?.severity, "medium", "a real-looking secret in an unignored .env");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("suppressions are counted; the CLI filters JSON with --min and sets the exit code", async () => {
  const root = app({
    "package-lock.json": "{}", "package.json": "{}", "ARCHITECTURE.md": "x\n",
    "src/api/a.ts": 'import express from "express";\nconst a = await prisma.invoice.findMany(); // futuredeck-ignore FD19: tiny table\nconst b = await prisma.user.findMany(); // futuredeck-ignore\n\ntry { x() } catch {}\n',
  });
  try {
    const res = await scan(root);
    assert.deepEqual(res.suppressed, { strict: 1, bare: 1 });
    const cli = fileURLToPath(new URL("./futuredeck-scan.mjs", import.meta.url));
    const run = (...a) => { try { return { code: 0, out: execFileSync(process.execPath, [cli, root, ...a], { encoding: "utf8" }) }; } catch (e) { return { code: e.status, out: e.stdout }; } };
    const j = run("--json", "--min", "medium");
    assert.equal(j.code, 0);
    const parsed = JSON.parse(j.out);
    assert.equal(parsed.findings.length, 0, "LOW findings hidden from JSON by --min medium");
    assert.equal(parsed.counts.low, 1);
    assert.equal(run("--fail-on", "low").code, 1);
    assert.equal(run("--bogus").code, 2, "unknown flags are rejected");
  } finally { rmSync(root, { recursive: true, force: true }); }
});
