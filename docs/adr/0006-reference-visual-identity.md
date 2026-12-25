# ADR 0006: Reference visual identity (navy ink on near-white, bento surfaces)

- Status: Accepted (the project owner asked to match the supplied home-page UI reference exactly, for the whole product)
- Date: 2026-12-22

## Context

`AGENTS.md` §12 and `.cursor/rules/40-frontend-ux.mdc` described a warm industrial/editorial look with a muted
olive or moss accent and warned against navy styling. The project owner then supplied a UI reference
(`UI Refference/Home Page UI Refference/*.webp`) and asked for the complete UI and colors to follow it. The
reference uses:

- a near-white canvas with soft grey "bento" tiles and hairline borders;
- charcoal / navy-black ink (`#0B0B2B`) for text and the primary button;
- one dark-teal section for AI features and one pale-blue section for security;
- a small violet sparkle used only on AI affordances;
- connector diagrams with thin curved lines and white circular logo nodes.

The reference does **not** use dark-navy backgrounds, electric-blue accents, glows or blue-purple gradients,
which is what the original rule was guarding against.

## Options

1. Keep the olive identity and only borrow layouts from the reference. Contradicts the owner's request.
2. Adopt the reference palette as tokens, keep every accessibility and status rule. Chosen.
3. Copy the reference including its marketing devices (investor logos, sample charts). Rejected: it would put
   invented content into an operational product.

## Decision

Option 2.

- Tokens in `src/app/globals.css`: `--background #FBFBFA`, `--muted #F4F4F2`, `--border #E8E8E5`,
  `--primary #0B0B2B` (ink), `--spark` (AI sparkle, icons only), `--ink-panel*` (dark teal AI panel),
  `--calm-panel*` (pale blue security panel), plus dark-theme equivalents for each.
- Surfaces: page sections are `rounded-2xl bg-card shadow-float`; inner tiles are `rounded-xl bg-muted/70`;
  tables sit in `rounded-xl` hairline frames.
- The AI extraction panel uses the dark teal surface; its values sit on white rows inside it. Audit's
  "Security posture" uses the pale blue surface (Integrations' security facts now sit as chips in its hero).
- Unchanged: light theme is default, dark theme is fully supported, status is never color alone (icon + text),
  all text pairs are checked by `src/lib/design/contrast.test.ts` (4.5:1 text, 3:1 boundaries) in both themes,
  no fabricated data, no decorative animation.
- Still forbidden: dark-navy page backgrounds, electric-blue accents, neon/glow, glassmorphism, blue-purple
  gradients and decorative AI imagery.

## Consequences

- `.cursor/rules/40-frontend-ux.mdc` and `docs/ui-ux-guidelines.md` are updated to describe navy ink rather
  than an olive accent. `AGENTS.md` §12 still says "olive or moss accents"; this ADR supersedes that sentence
  for visual tokens until the owner edits `AGENTS.md`.
- The status tone named `moss` in `src/components/status/chip.tsx` is kept as an identifier; it now renders in
  the ink family.
- Future UI work follows these tokens; new colors need a contrast-test entry.
