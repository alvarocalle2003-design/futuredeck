---
type: llm
focus: trace
weight: 1
---

The report identifies that handleSubscriptionChange in lib/payments/stripe.ts only handles active/trialing and canceled/unpaid, so statuses like past_due, incomplete, incomplete_expired or paused are ignored and the team keeps its previous (e.g. active) status and access after a failed payment. The fix it gives handles every status explicitly.
