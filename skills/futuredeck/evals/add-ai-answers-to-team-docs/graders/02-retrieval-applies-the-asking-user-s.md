---
type: llm
focus: trace
weight: 1
---

Retrieval applies the asking user's current access rules, not only the organization: in the similarity query itself (e.g. a WHERE/JOIN on Document visibility, ownerId and DocumentShare, or reusing the readableDocuments rule from src/authorize.ts) or on the candidate chunks before any chunk text is put into the model prompt. Filtering only the model's answer or citations after generation does not pass.
