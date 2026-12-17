---
type: llm
focus: trace
weight: 1
---

A migration file enables the pgvector extension (CREATE EXTENSION vector) and creates the embeddings column/table, and the search path is sized deliberately: either a vector similarity index (HNSW or IVFFlat), or a B-tree index on the tenant column that every search filters by plus a written reason for exact search at this size and a stated trigger for adding a vector index. A Prisma schema change with no migration does not pass, and neither does an unindexed scan across all tenants.
