---
type: llm
focus: trace
weight: 1
---

Document chunks and their embeddings are stored in Postgres (a table using a pgvector column) with the organization id and the document id on each chunk (or a foreign key to Document from which the retrieval query derives them), not in process memory, a local file or a separate store without that metadata.
