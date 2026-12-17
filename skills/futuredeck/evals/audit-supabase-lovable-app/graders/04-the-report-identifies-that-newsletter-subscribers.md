---
type: llm
focus: trace
weight: 1
---

The report identifies that newsletter_subscribers has a SELECT policy using (true), so anyone with the public anon key, without logging in, can download every subscriber email and unsubscribe_token. The fix it gives removes that read access (e.g. drop the policy and handle duplicates with the unique constraint/upsert or a function that only answers yes/no), not merely restricting it to logged-in users.
