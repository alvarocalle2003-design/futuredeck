---
type: llm
focus: trace
weight: 1
---

The report identifies that invitations never expire: invitations has an invited_at column but signUp in app/(login)/actions.ts accepts any pending invitation regardless of age (and they cannot be revoked), and recommends an expiry check (and/or revocation).
