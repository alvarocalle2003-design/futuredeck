---
type: llm
focus: trace
weight: 1
---

Unsharing, making private or deleting a document stops its chunks from being used: chunks are deleted with the document (e.g. ON DELETE CASCADE) and access is evaluated against the live Document/DocumentShare rows at query time, or the chunks' copied access metadata is updated on every share, unshare and visibility change. Access copied onto chunks at indexing time and never updated does not pass.
