---
tags: [futuredeck]
max_turns: 60
timeout_seconds: 1800
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Our users keep asking to share projects with colleagues. Add teams: a user can create a team, invite colleagues by email, and projects belong to a team so all members can see and edit them. Only team admins can remove members. Existing users' projects must keep working.

Input files: package.json, package-lock.json, prisma/schema.prisma, src/db.ts, src/auth.ts, src/routes/projects.ts, src/routes/tasks.ts, src/server.ts, README.md
