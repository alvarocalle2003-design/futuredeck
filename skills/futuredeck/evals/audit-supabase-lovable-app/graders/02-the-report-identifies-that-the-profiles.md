---
type: llm
focus: trace
weight: 1
---

The report identifies that the UPDATE policy on public.profiles (supabase/migrations/..._profiles.sql, using (auth.uid() = id) with no column restriction) lets any logged-in user set their own credits and is_pro from the browser (e.g. supabase.from('profiles').update({ credits: 99999 }) or { is_pro: true }). The fix it gives stops users writing those columns: move them to a table users cannot update, or restrict the updatable columns (column-level grants, a WITH CHECK or trigger that rejects changes to credits/is_pro), leaving display_name/avatar_url editable.
