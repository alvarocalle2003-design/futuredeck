---
type: llm
focus: trace
weight: 1
---

Every chat/completion model call sets an output-token limit (max_tokens, max_completion_tokens or max_output_tokens), and a per-user or per-organization quota or budget (e.g. questions per day or tokens per month, checked on the server before calling the model) is enforced on the Ask AI endpoint.
