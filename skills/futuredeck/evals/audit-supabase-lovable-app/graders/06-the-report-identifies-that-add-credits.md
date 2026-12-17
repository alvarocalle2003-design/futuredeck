---
type: llm
focus: trace
weight: 1
---

The report identifies that the security definer function public.add_credits(user_id, amount) is granted to authenticated and never checks the caller, so any logged-in user can call supabase.rpc('add_credits', ...) to give themselves or anyone unlimited credits. The fix it gives revokes execute from authenticated/anon/public and grants credits only from trusted server code after a verified payment (e.g. a Stripe webhook using the service role), not from the payment-success page.
