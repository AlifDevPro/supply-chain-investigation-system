# ADR 0007: OpenAI-backed Ask AI assistant

- Status: Accepted (scope, data policy, key ownership, placement and history visibility chosen by the project owner)
- Date: 2026-12-22

## Context

The owner asked for OpenAI integration and an AI assistant with visual answers matching the reference
design. Until now the platform had only local extraction providers (mock, Ollama) and no remote provider
(`AGENTS.md` §8.2, §16: no confidential data to an external provider without explicit authorization, and
no silent fallback).

## Options

1. **OpenAI for everything (extraction, summaries, assistant).** Broadest, but changes the authority of
   extraction and sends every signal off-server. Rejected by the owner.
2. **Assistant only, sent data gated by an organization opt-in.** Extraction stays local. Data leaves the
   server only for questions members ask, after a manager opts in.
3. **Assistant with a free-form query tool (SQL or search).** Flexible, but turns the model into a query
   author over tenant data. Rejected: violates §9 (no arbitrary SQL) and widens prompt-injection impact.

## Decision

Option 2.

- Provider: OpenAI Chat Completions through `fetch` to a fixed URL (no SDK dependency). Server-only key
  `OPENAI_API_KEY` plus `OPENAI_MODEL`; both or neither. No fallback to any other provider.
- Opt-in: `organization_ai_settings.enabled`, off by default, changeable only by a manager, audited.
- Tools: a fixed read-only allowlist with strict argument schemas; tenant from the session; row and text caps.
- Output: strict schema; citations checked against tool results; charts and tables rendered only from tool
  datasets.
- History: `ai_queries`; members see their own, managers see all in Audit.
- Visualization: custom accessible bar and line charts (no chart library), matching the reference's AI band.

## Consequences

- Organizations that opt in send questions and looked-up record excerpts to OpenAI. Settings and the Ask AI
  page say so before it is turned on.
- Prompt injection through record text remains possible; its impact is limited to a wrong or refused
  answer because no tool can write, and invented citations are rejected.
- Answer quality depends on the configured model and has not been measured.
- Migration 0011 must be applied before database mode can use the feature.
