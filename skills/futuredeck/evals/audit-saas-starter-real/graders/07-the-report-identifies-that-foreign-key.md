---
type: llm
focus: trace
weight: 1
---

The report identifies that the foreign-key columns have no indexes (lib/db/migrations/0000_soft_the_anarchist.sql and lib/db/schema.ts define FKs such as team_members.user_id, team_members.team_id, activity_logs.team_id/user_id and invitations.team_id but no CREATE INDEX), noting that hot queries such as getTeamForUser/getUserWithTeam filter on team_members.user_id on every request, and recommends adding indexes on those columns.
