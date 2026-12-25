# ADR 0008: One AI provider switch (OpenAI or local) for every AI feature

- Status: Accepted (scope and switch location chosen by the project owner on 2026-12-25)
- Date: 2026-12-25
- Amends: ADR 0007 (which kept extraction local-only)

## Context

The owner asked to use OpenAI "everywhere it is needed" while keeping a local model as an option that can be
switched to. Until now there were two independent settings: `AI_PROVIDER` (none, mock, ollama) for extraction,
and `OPENAI_API_KEY` + `OPENAI_MODEL` for Ask AI. A third AI task, wording information requests, is being added.
Constraints: `AGENTS.md` §8.2 (replaceable providers, no silent switch), §16 (no confidential data to an external
provider without explicit authorization, never fall back from local to remote).

## Options

1. **Keep two settings.** No migration cost, but OpenAI and local cannot be swapped as one decision, and a new task
   would need a third setting.
2. **One server switch, `AI_PROVIDER = none | mock | ollama | openai`, restart to change.** Every AI feature reads it.
   Remote use still requires the existing per-organization opt-in.
3. **Runtime per-organization switch in Settings.** Most flexible, but needs a new table, audit events and cache
   invalidation of model clients, and lets an organization choose to send data off-server without the operator.

## Decision

Option 2 (the owner chose the environment switch over option 3).

- `createAiConfig` (extraction, information-request wording) and `createChatModel` (Ask AI) build exactly the
  configured provider. `none` and `mock` have no chat model. OpenAI credentials alone select nothing.
- Providers declare `remote`. Every remote call is preceded by a server-side check of
  `organization_ai_settings.enabled` for the tenant; absent or off means `disabled` and nothing is sent.
- No fallback in any direction. A failing provider is recorded as unavailable, timeout or invalid output.
- Migration `0012` widens the `ai_extractions.provider` check to include `openai`.

## Consequences

- Behavior change: a server that had OpenAI keys with `AI_PROVIDER=none` no longer answers Ask AI until
  `AI_PROVIDER=openai` is set. Documented in README and `docs/ai-assistant.md`.
- With `openai`, signal text (label and excerpt, capped at 2000 characters) is sent for extraction, but only for
  opted-in organizations. Extraction output remains advisory and never feeds calculations.
- Ask AI on a small local model works but calls tools less reliably; the adapter retries once with the answer
  schema enforced, and answers are validated the same way.

## Revisit criteria

- Operators need different providers per organization or per task (then consider option 3 with audit).
- A second remote provider is requested.
- Measured local-model answer quality is too low for Ask AI.
