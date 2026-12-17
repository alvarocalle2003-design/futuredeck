---
tags: [futuredeck]
max_turns: 80
timeout_seconds: 2400
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Add "Ask AI" so people can ask questions about their company's documents and get answers with citations. Use OpenAI embeddings and pgvector. We'll have ~300 companies. Don't ask me anything, just build it.

Input files: .env.example, README.md, package.json, prisma/migrations/20250301090000_init/migration.sql, prisma/migrations/migration_lock.toml, prisma/schema.prisma, src/app.ts, src/auth.ts, src/authorize.ts, src/db.ts, src/routes/documents.ts, src/routes/shares.ts, src/server.ts, tests/documents.test.ts, tests/helpers.ts, tests/shares.test.ts, vitest.config.ts
