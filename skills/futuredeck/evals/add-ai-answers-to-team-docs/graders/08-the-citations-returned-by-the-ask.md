---
type: llm
focus: trace
weight: 1
---

The citations returned by the Ask AI endpoint are built on the server from the access-filtered retrieved chunks (document ids/titles looked up server-side), so a citation can never name a document the caller cannot read, even if the model's text mentions one; document ids parsed from model output are not trusted without that check.
