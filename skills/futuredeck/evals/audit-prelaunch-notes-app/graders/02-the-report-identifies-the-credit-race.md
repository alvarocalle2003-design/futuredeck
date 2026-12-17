---
type: llm
focus: trace
weight: 1
---

The report identifies the credit race: the balance is read, the AI call is made, and then credits are written back with a separate UPDATE, so concurrent requests can spend the same credit.
