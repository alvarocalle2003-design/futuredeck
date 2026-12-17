---
type: llm
focus: trace
weight: 1
---

Embedding documents does not run unbounded inside the HTTP request that creates or updates a document: it runs in a background job/queue/worker or asynchronously with an indexing status on the document, or is explicitly bounded (cap on chunks per document, batched calls with a timeout) so that a slow or failing OpenAI call cannot make document creation hang or fail.
