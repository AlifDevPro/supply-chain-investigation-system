# Ask AI assistant

Members ask questions about their organization's investigations, signals and business records. An OpenAI model
answers by calling a fixed set of read-only lookup tools on the server. The prose is model-written and labelled
"AI-written". Every figure in a chart or table comes from a tool dataset, not from model text.

Decision record: `docs/adr/0007-openai-assistant.md`.

Code: `src/lib/ai/chat.ts` (chat-with-tools interface), `src/lib/ai/openai.ts` (adapter),
`src/lib/assistant/` (tools, engine, service, contracts), `src/lib/store/*assistant*` (storage),
`src/app/(workspace)/assistant/` (page and server action), `src/components/assistant/` (UI).

## When anything is sent to OpenAI

Both conditions must hold. Each is checked on the server before any model call:

1. **Server configuration:** `OPENAI_API_KEY` and `OPENAI_MODEL` are both set (env validation rejects one
   without the other). Without them the page says "AI isn't configured on this server".
2. **Organization opt-in:** a manager turned AI on in Settings → Organization (`organization_ai_settings`,
   migration 0011). It is off by default. The server action re-checks the manager role. Turning it on or
   off records `ai.enabled` / `ai.disabled` with the acting member, shown in Audit.

When both hold, the following is sent: the system prompt, the member's question, and the rows that the
tools return (at most 25 rows per lookup, text capped at 160 characters). Keys, other organizations' data
and full source messages are never sent.

There is no fallback provider. Ask AI does not change signal extraction, which still uses `AI_PROVIDER`
(`none`, `mock` or local `ollama`) and never uses OpenAI.

## Tools (read-only allowlist)

The organization comes from the signed-in session, never from model arguments. Arguments are validated
with strict zod schemas (unknown keys are rejected). There is no SQL, no write path and no general search.

| Tool | Reads |
| --- | --- |
| `overview_metrics` | Overview counts derived from stored cases and signals |
| `investigations_by_state` / `investigations_by_severity` | Case counts |
| `list_investigations` | Cases filtered by state and severity |
| `review_queue` | Items waiting for human review |
| `recent_signals` / `signals_by_triage` | Stored signals and triage outcome counts |
| `get_purchase_order`, `get_shipments_for_po`, `get_shipment` | Business records |
| `get_inventory_balance`, `get_inventory_reservations`, `search_quality_by_lot` | Inventory records |
| `get_production_requirements` | Production requirements in a date window |

Links on source chips are built by the server (for example `/investigations/INV-…`), never by the model.

## Limits

| Limit | Value |
| --- | --- |
| Question length | 3–500 characters |
| Model turns that may call tools | 3, plus one final answer turn |
| Tool calls per question | 6 |
| Per model call | `OPENAI_TIMEOUT_MS` (5000–60000, default 30000) |
| Whole question | 60 s |
| Output tokens per turn | 900 |
| Provider response size | 64 KB |
| Questions per member | 10 per minute (per server process) |

## Validation of the model's answer

- The final answer must match a strict JSON schema (answer, citations, chart, table, follow-ups).
- **Citations:** every cited id must be a dataset id or a record id that a tool actually returned. Any
  invented id discards the whole answer (`invalid_output`).
- **Charts:** the chosen dataset and columns must exist; the value column must be numeric. A line chart
  over a non-date axis is shown as a bar chart, with a note. Rows without a value are counted and not plotted.
- Tool output is passed to the model as untrusted data; the system prompt says never to follow instructions
  inside it. This lowers, but cannot remove, prompt-injection risk, which is why the tools are read-only.

## Failures

Failures are stored and shown as failures, never as partial answers: `not_configured`, `disabled`,
`rate_limited`, `invalid_question`, `timeout`, `unavailable` (provider error, including a rejected key),
`invalid_output`, `tool_budget` and `store_error`.

## History and audit

Each question is stored in `ai_queries` (question, status, failure code, validated result, tool names,
model, token counts, duration). Members see only their own questions on the Ask AI page; managers see
every member's questions in Audit → AI questions. `assistant.answered` / `assistant.failed` events (stage
`assistant`, not part of the signal pipeline) record ids, counts, model and the asking member. They never
contain the question text or tool rows.

## Setup

```bash
npm run db:migrate          # applies 0011_ai_assistant
# .env.local (server only; never prefix with NEXT_PUBLIC_)
OPENAI_API_KEY=...
OPENAI_MODEL=...            # a chat-completions model that supports tools and JSON-schema output
# OPENAI_TIMEOUT_MS=30000
```

Restart the server, then a manager opens Settings → Organization → Ask AI → Turn on AI.

## Not verified

- No call to the real OpenAI API was made while building this. The adapter is tested against a fake
  `fetch`, and the browser review ran with a placeholder key, which OpenAI rejected as expected (shown as
  "provider unavailable"). Answer quality with a real model has not been measured.
- The per-member rate limit is in memory, per server process.
