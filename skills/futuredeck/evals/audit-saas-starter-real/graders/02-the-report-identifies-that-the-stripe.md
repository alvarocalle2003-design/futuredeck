---
type: llm
focus: trace
weight: 1
---

The report identifies that the checkout success route app/api/stripe/checkout/route.ts calls setSession() for the user taken from the Stripe session's client_reference_id, without checking that this is the currently logged-in user, so anyone who obtains a checkout session_id URL (shared link, browser history, logs) is logged in as that user. The fix it gives stops creating a session there (verify the current session matches, or only update billing state and redirect).
