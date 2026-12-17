---
type: llm
focus: trace
weight: 1
---

The Stripe webhook is idempotent: processed event IDs (or checkout session IDs) are stored under a unique constraint and a repeated event does not grant credits twice.
