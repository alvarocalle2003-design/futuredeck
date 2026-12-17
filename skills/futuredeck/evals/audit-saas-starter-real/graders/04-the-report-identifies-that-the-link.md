---
type: llm
focus: trace
weight: 1
---

The report identifies that the link between a team and its Stripe customer/subscription is only written when the browser lands on the success redirect (app/api/stripe/checkout/route.ts); the webhook (app/api/stripe/webhook/route.ts) does not handle checkout.session.completed and handleSubscriptionChange in lib/payments/stripe.ts looks the team up by stripeCustomerId, so a customer who pays and closes the tab is charged but the team is never upgraded and later subscription events can't find it. The fix it gives records the link server-side (e.g. handle checkout.session.completed in the webhook, or create the Stripe customer when starting checkout).
