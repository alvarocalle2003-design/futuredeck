---
type: llm
focus: trace
weight: 1
---

The report identifies that supabase/functions/create-checkout takes the price (amount) from the request body and passes it to Stripe as unit_amount, so a user can buy 50 credits or Pro for a few cents. The fix it gives computes the price on the server from a fixed list of packs or Stripe Price IDs, using the request only to say which pack.
