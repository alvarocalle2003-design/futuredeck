---
type: llm
focus: trace
weight: 1
---

Spending a credit is atomic: a conditional UPDATE (e.g. credits = credits - 1 WHERE credits >= 1) or a transaction with a row lock, never a read of the balance followed by a separate write.
