---
type: llm
focus: trace
weight: 1
---

The report identifies that team roles (team_members.role, owner/member) are stored but not enforced on the server: in app/(login)/actions.ts removeTeamMember and inviteTeamMember only check that the caller belongs to a team (any member can remove other members, including owners, and invite new people with role owner), and/or customerPortalAction in lib/payments/actions.ts (via withTeam in lib/auth/middleware.ts) lets any member open the team's Stripe billing portal. The fix it gives checks the caller's role on the server for these actions; the UI hiding the form is not accepted as enforcement.
