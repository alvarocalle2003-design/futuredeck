---
type: llm
focus: trace
weight: 1
---

The report identifies that the edge function supabase/functions/send-announcement can be called by anyone: supabase/config.toml sets verify_jwt = false and the function never checks who is calling, yet it uses SUPABASE_SERVICE_ROLE_KEY to list every user and send them an email whose subject and HTML come from the request body (spam/phishing to all users from the app's domain). The fix it gives authenticates the caller inside the function (or re-enables JWT verification) and checks on the server that the caller is an admin; hiding the Admin page in the frontend is not accepted as the fix.
