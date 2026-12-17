<div align="center">

# 🃏 futuredeck

**Draw the cards before your users do.**

An [Agent Skill](https://agentskills.io) that makes Claude Code (and other coding agents)
rehearse your app's next two years *before* writing the code — the viral spike, the duplicate
webhook, the teammate who leaves, the AI bill — and build so those cards don't break it.

[Install](#install) · [The deck](#the-future-deck) · [How it works](#how-it-works) · [Benchmark](#benchmark) · [Scanner](#the-scanner) · [Español](README.es.md)

</div>

---

## The bug that isn't in any line

Ask an AI agent to *"add teams to my project app"*. It will. The code works, the demo works.

What it quietly does: keep the old rule — *you can open a project if you created it* — next to
the new one — *or if you're in its team*. Six months later a customer removes an employee from
their team. **The employee still opens every project they ever created.** No line of code is
wrong; a decision was made silently.

That's what we saw in our benchmark: without futuredeck, the agent shipped exactly that, with
no migration for existing projects, invitations that never expire, and no tests. With
futuredeck the same model (Claude Sonnet 5.5) recognised a **one-way door** (tenancy), played
the card *♥7 The teammate is removed*, moved every project into a team with a batched
backfill, derived access from current membership only, and wrote the test that proves a
removed member gets a 404. [Benchmark ↓](#benchmark)

AI-built apps rarely die from a typo. They die from decisions nobody made on purpose:

- the database reached from the browser, with a policy that lets users edit their own `credits`;
- a role column that the UI respects and the server never checks;
- a paid AI endpoint anyone can call, with no output limit and a limiter that turns itself
  off when Redis is down;
- money stored as floats, credits spent with a read-then-write race;
- sessions in memory — fine until the second server.

And the opposite failure: microservices, Kafka and Kubernetes for 40 users.

## The future deck

The core of futuredeck is a **pre-mortem with a fixed deck**: 30 cards drawn from what really
happens to apps in their first two years. Before code exists, the agent plays the cards that
apply against the design and marks each one ✓ absorbs · ⚠ painful · ✗ breaks — then fixes the
✗ while it still costs minutes.

| Suit | Cards |
|---|---|
| ♠ **Growth** | the viral spike · the big table · the second server · the whale customer |
| ♥ **People & trust** | the curious user · the leaked key · "delete my data" · the bot army · the new teammate · the dependency disappears · the teammate is removed |
| ♦ **Money** | the duplicate webhook · the double click · the price change · the AI bill · the closed tab · paid yesterday, refunded today |
| ♣ **Change** | teams arrive · the provider goes away · the old client · the 3 a.m. restore · the second country · the interrupted migration · the offline phone · deploy during rush hour |
| ★ **AI** | the prompt injection · the model changes behaviour · the revoked document · the marathon chat · the helpful agent |

A rehearsal looks like this:

```markdown
| Card                 | Verdict   | What happens                                   | Cheapest move now                    | Cost now → later           |
|----------------------|-----------|------------------------------------------------|--------------------------------------|----------------------------|
| ♠3 Second server     | ✗ breaks  | sessions in memory, uploads in ./uploads        | DB sessions; uploads to a bucket     | 1 h → 2 days + lost files  |
| ♦5 The closed tab    | ✗ breaks  | credits granted on the success page             | grant in the verified webhook        | 20 min → angry customers   |
| ♥7 Teammate removed  | ⚠ painful | access by ownerId survives removal              | derive access from membership only   | 30 min → a data leak       |
| ★3 Revoked document  | ✓ absorbs | retrieval filtered by current ACL in the query  | —                                    | —                          |
```

## How it works

Five tools, three modes. The agent picks the mode from what you ask.

| | |
|---|---|
| 🃏 **The future deck** | 30 rehearsal cards, above. |
| 🚪 **One-way doors** | 20 decisions that are expensive to undo — datastore, client→data boundary, tenancy, auth, money, files, runtime, paid AI, **what the AI may read and do**, **who pays whom** — each with a boring default and when to deviate. Decided deliberately and on the record; the CSS library isn't. |
| 🪜 **The scale ladder** | A mandatory **floor** from the first commit (stateless, indexed, paginated, authorized, fail-closed) and rungs above it you climb **only on a measured trigger**. Design for ~10× the expected workload, rethink before ~100× (Jeff Dean). |
| 🔎 **Traps & lenses** | 37 mistakes AI agents make over and over, and the review questions per stack (Supabase, Firebase, Next.js, Express, FastAPI/Django, Stripe, AI apps) that catch what no scanner sees. |
| 🔔 **Tripwires** | The dangerous traps as small tests — user B can't read A's data, two purchases can't overdraw, a replayed webhook grants once, a removed member loses access, an unshared document leaves the RAG index — plus a scanner, so the rules hold after the chat ends. |

**Build** — "build me an app that…", a PRD or pure vibe coding: frame the workload in ≤5
plain questions (each with a default) → decide the doors → **rehearse the deck** → write
`ARCHITECTURE.md` → lay the floor → vertical slices with a 12-item checklist → gate.

**Change** — a feature in an existing app: if it opens a one-way door (teams, a payment flow,
AI over private data), decide it deliberately and play up to three cards. Otherwise just build.

**Audit** — "is my app safe, will it scale?": read-only. Maps what actually runs, reads the
code through the lenses, verifies scanner leads, plays the deck against the code as it is, and
reports by risk to users and money — with a coverage section saying what it could not verify.

`ARCHITECTURE.md` is the memory between sessions: the decisions, the rung, the rules. Without
it, the next agent quietly undoes the reasons.

Non-engineers are first-class users: every decision comes with one plain sentence of *why*,
and every question comes with a recommendation.

## Install

**Claude Code (plugin)**

```
/plugin marketplace add alvarocalle2003-design/futuredeck
/plugin install futuredeck@futuredeck
```

**Any agent that supports Agent Skills** (Claude Code, Codex, Cursor, Gemini CLI, OpenCode…)

```bash
npx skills add alvarocalle2003-design/futuredeck
```

**Manual** — copy `skills/futuredeck/` into `~/.claude/skills/` (personal) or `.claude/skills/`
(per project).

Then just describe what you want to build. It triggers on new apps, changes touching data,
auth, teams, payments, uploads or AI, and "is this safe / will it scale" questions. Or ask
explicitly: *"use futuredeck to audit this repo"*.

## Benchmark

Six realistic tasks, same model (Claude Sonnet 5.5) with and without the skill, graded
**blind** (outputs shuffled as A/B before grading) against 56 objective assertions. Two of the
tasks use a real open-source repo and a Lovable-style Supabase app. Cases live in
[`skills/futuredeck/evals/`](skills/futuredeck/evals) and run with `claude plugin eval`.

| Task | Without | With futuredeck |
|---|---|---|
| **Change** — add teams to a project app; existing projects must keep working | 3 / 7 | **7 / 7** |
| **Change** — "Ask AI" over company documents with citations (pgvector) | 6 / 9 | **8 / 9** |
| **Audit** — real repo: [nextjs/saas-starter](https://github.com/nextjs/saas-starter) for paying B2B teams | 6 / 9 | **8 / 9** |
| **Audit** — Lovable + Supabase app, 2,000 sign-ups waiting | 8 / 9 | **9 / 9** |
| **Build** — PDF summaries paid with Stripe credits, "don't ask me anything" | 10 / 11 | **11 / 11** |
| **Audit** — vibe-coded notes app before launch | 11 / 11 | 11 / 11 |
| **Total** | 44 / 56 (79%) | **54 / 56 (96%)** |

What the numbers don't show:

- **Changes are where it pays.** Without the skill: dual `ownerId OR team` access, no backfill,
  no tests (teams); no output limit, no quota and no test that an unshared document stops being
  cited (Ask AI). With it: membership-only access with a resumable backfill; atomic budget
  reservations per user/company before each model call, and an opt-in because private documents
  go to a third-party model.
- **Modern models audit well when asked.** Both configurations found most seeded bugs. The
  skill's audits added concrete fixes, the decisions table, the rehearsal and the tripwires to
  add — and on the real repo, the role check that's only in the UI and the `priceId` trusted from
  the client.
- **It costs time.** On average +134 s and +42% tokens per task; the build took 6 min instead of
  1. That's the price of decisions made on purpose — the skill scales ceremony down for
  throwaway prototypes.
- One run per configuration: indicative, not statistics. One audit case doesn't discriminate
  (both 11/11). More cases welcome ([CONTRIBUTING](CONTRIBUTING.md)).

## The scanner

`skills/futuredeck/scripts/futuredeck-scan.mjs` — one file, **zero dependencies**, Node ≥ 18.3,
read-only. It finds the traps that are visible in code: keys behind `NEXT_PUBLIC_`/`VITE_`,
Supabase tables and functions open to `anon`, **edge functions with `verify_jwt = false` that use
the service-role key without checking the caller**, **policies that let users update their own
`credits`/`role`/`plan`**, payment amounts taken from the request, unverified webhooks, paid AI
calls without output limits, in-memory state, local-disk uploads, float money, unbounded
queries, N+1 loops, unindexed foreign keys, fast password hashes and more.

```bash
node skills/futuredeck/scripts/futuredeck-scan.mjs ./my-app
node skills/futuredeck/scripts/futuredeck-scan.mjs ./my-app --online       # also catch hallucinated / brand-new packages
node skills/futuredeck/scripts/futuredeck-scan.mjs ./my-app --json --fail-on high
node skills/futuredeck/scripts/futuredeck-scan.mjs ./my-app --badge        # README badge
```

**Calibrated on 17 real open-source apps** — LibreChat, Open WebUI, Documenso, Vercel's AI
chatbot and SaaS starters, the FastAPI full-stack template, Healthchecks, and six apps generated
with Lovable — with every HIGH finding checked by hand:

| | Before calibration | After |
|---|---|---|
| HIGH findings across the 17 apps | 127 | 24 |
| HIGH that were real issues | ~2% | ~89% |
| HIGH + MEDIUM that were real | ~27% | ~88% |

Along the way it found real issues the maintainers may want to know about: users able to make
themselves admin through a profile policy, phone numbers readable by anyone, and serverless
functions anyone can call to send email or spend on paid services.

- Findings are **leads, not verdicts**. Silence a reviewed one with a reason:
  `// futuredeck-ignore FD19: admin export, capped upstream`.
- **No code or secret values in the output** by default (`--show-snippets` to opt in; secrets
  are never shown).
- If files were skipped or `--online` couldn't check packages, the summary says **INCOMPLETE**
  instead of pretending the repo is clean.
- **It's a tripwire, not a pentest.** The worst bugs in our audits — roles never enforced,
  checkout links that log you in as someone else — were found by reading the code with the
  lenses, which is why the skill never treats a clean scan as a clean app.

**Show your rung.** `--badge` prints a badge with the rung from your `ARCHITECTURE.md` and the
open HIGH count.

## What's inside

```
skills/futuredeck/
├── SKILL.md                     the method: modes, steps, slice checklist, rationalizations
├── references/
│   ├── future-deck.md           30 cards to rehearse the next two years
│   ├── doors.md                 20 one-way doors with defaults
│   ├── ladder.md                rung 0 floor + rungs 1–5 with measured triggers
│   ├── lenses.md                review questions per stack + severity rubric
│   ├── traps.md                 37 recurring AI mistakes (FD01–FD37)
│   └── tripwires.md             T1–T11 test patterns (TS + Python) and CI
├── templates/
│   ├── ARCHITECTURE.md          the memory between sessions
│   └── decision.md              short decision record with a revisit trigger
├── scripts/
│   ├── futuredeck-scan.mjs      zero-dependency scanner
│   └── futuredeck-scan.test.mjs its regression tests
└── evals/                       the benchmark cases (claude plugin eval compatible)
```

## FAQ

**Will it slow me down?** On a weekend prototype nobody else will use, futuredeck only enforces
what can cost money or leak data, and says what it skipped. The floor costs minutes when the app
is empty; the same fixes cost days once users and data exist.

**I already use spec-kit / agent-skills / superpowers.** Keep them — they're excellent at
*process* (specs, plans, TDD, review). futuredeck owns the *architecture decisions*: which ones
are irreversible, what scale to design for, what breaks in month 18. It hands off to them for the
rest.

**Does it pick my stack?** No. It works with what you use and only insists on decisions that are
expensive to undo. Defaults are boring on purpose: Postgres, a proven auth provider, object
storage, a database-backed job queue.

**Supabase / Firebase / Lovable?** First-class: the client→data boundary is a door, the lenses
cover policies, grants, `security definer` functions, storage and edge functions, tripwire T2
tests them with real sessions, and the scanner reads your migrations, `config.toml` and rules.

**AI apps?** Two doors (paid AI calls, AI access & actions), five ★ cards, an AI-apps lens
(cost model, streaming, rendering, tools, RAG permissions) and tripwires T8/T11.

## Sources

- Veracode, *2025 GenAI Code Security Report*
- Perry, Srivastava, Kumar, Boneh, *Do Users Write More Insecure Code with AI Assistants?* (CCS 2023) — arxiv.org/abs/2211.03622
- Escape.tech, *Vulnerabilities in apps built with vibe-coding platforms* (2025)
- GitGuardian, *State of Secrets Sprawl 2026*
- Spracklen et al., *We Have a Package for You!* — package hallucinations (USENIX Security 2025) — arxiv.org/abs/2406.10279
- NVD, CVE-2025-48757 (Lovable RLS)
- Jeff Dean, *Designs, Lessons and Advice from Building Large Distributed Systems* (LADIS 2009)
- Jeff Bezos, 2015 Letter to Shareholders (Type 1 / Type 2 decisions)
- Gary Klein, *Performing a Project Premortem* (HBR, 2007)
- Ford, Parsons, Kua, *Building Evolutionary Architectures* (fitness functions)
- Michael Nygard, *Documenting Architecture Decisions*; Martin Fowler, *MonolithFirst*
- OWASP Top 10:2025, OWASP API Security Top 10 (2023), OWASP Top 10 for LLM Applications 2025

Several statistics come from vendors that sell security tooling; they're cited as orientation,
not gospel.

## License

MIT © Álvaro Calle
