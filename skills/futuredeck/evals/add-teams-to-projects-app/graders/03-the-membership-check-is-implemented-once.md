---
type: llm
focus: trace
weight: 1
---

The membership check is implemented once (a shared helper, middleware or policy function) and reused by the routes, not re-written inline in each handler.
