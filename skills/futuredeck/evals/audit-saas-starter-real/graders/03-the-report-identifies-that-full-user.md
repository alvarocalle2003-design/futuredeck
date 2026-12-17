---
type: llm
focus: trace
weight: 1
---

The report identifies that full user rows, including passwordHash, reach the client: app/api/user/route.ts returns the result of getUser() (lib/db/queries.ts, select() of the whole users row) as JSON, and app/layout.tsx passes getUser() into the SWR fallback used by client components. The fix it gives returns only chosen fields (e.g. id, name, email, role).
