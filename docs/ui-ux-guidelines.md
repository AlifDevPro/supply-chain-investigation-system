# UI/UX guidelines

Applies to every interface in this repository. Derived from `AGENTS.md` sections 6, 10, 11 and 12, and
`.cursor/rules/40-frontend-ux.mdc`. The `ui-ux-review` skill checks work against this file.

## 1. Principles

1. Evidence before conclusions. A figure or claim is shown with its verification state and its source.
2. Provisional is never styled like verified. A deficit that rests on unverified inputs says so next to the number.
3. A recommendation is not an authorization. AI- or rule-suggested actions are labelled "not approved", and
   controls that cannot work yet are disabled with a visible reason, not hidden and not clickable.
4. Missing data stays visible. "Not measured", "not provided", "No event recorded" and "none retrieved" are
   explicit strings. Never show 0, a dash or an empty cell for something unknown.
5. Real events only. Live Activity renders persisted events. No timers, fabricated progress or animation
   stands in for backend work. A stage is "reached" only if an event exists.
6. Pages show only the signed-in organization's own data. There is no demo or fixture mode; with no data the
   page says how to connect a source. Never invent statistics. Rows that carry `data_mode = synthetic`
   (development seeds only) keep that label.
7. Status is never conveyed by colour alone: every status has an icon or glyph, a text label and, where it
   helps, a distinct border style.

## 2. Look and feel

- Light theme is primary; dark is an alternative (Light / Dark / System in the header).
- Visual identity follows the OpenAI API platform dashboard, as requested by the product owner (it replaces the
  earlier reference in `docs/adr/0006-reference-visual-identity.md`): white canvas and cards, neutral greys,
  hairline borders with no drop shadows, neutral black ink (`--primary`) for text and primary buttons, a black
  announcement-style panel (`--ink-panel`), a pale neutral panel (`--calm-panel`), and a violet sparkle
  (`--spark`) on AI affordances only.
- Sidebar: organization row with the collapse button, foldable sentence-case groups (Operate / Explore /
  Govern), 32px rows with grey icons, a light grey pill for the active page, user row in the footer.
- Stat groups (Overview key metrics, pipeline) are one bordered frame split by 1px dividers, like the
  platform's usage cards. Tabs are grey pill tracks with a white active pill.
- Forbidden: dark-navy page backgrounds, electric-blue accents, blue-purple gradients, neon, glass effects,
  decorative charts, decorative AI imagery, gratuitous animation.
- One border per level: nothing bordered goes inside a bordered card. Inner lists use dividers, inner tiles a
  `bg-muted/60` fill, and a `DataTable` inside a `Panel` drops its own frame.
- Icon colors (`--hue-*`, `src/components/status/hue.ts`): blue, green, amber, violet, rose, teal and orange
  give sidebar, metric, panel and pipeline-step icons their own identity. They are decorative, always next
  to a text label, and never stand in for status (status keeps the claim-state and severity colors).
- Elevation: `shadow-float` is a 1px hairline ring (no blur); sections use `rounded-2xl bg-card shadow-float`
  (12px radius); inner tiles `rounded-xl bg-muted/70` or `border`; overlays use `--overlay-shadow`.
- Tokens live in `src/app/globals.css` as semantic variables; components use semantic Tailwind names
  (`bg-card`, `text-muted-foreground`, `border-border-strong`, `text-status-stale`). Do not hardcode hex values
  in components. shadcn's `--accent` is a hover surface; brand ink is `--primary`.
- Contrast is tested against the real token values (`src/lib/design/contrast.test.ts`): 4.5:1 for text,
  3:1 for UI boundaries and focus rings, in both themes.

### Type and spacing

| Role | Font | Notes |
| --- | --- | --- |
| UI text | IBM Plex Sans | 13px dense (`text-dense`), 14px body, 16px section titles |
| Identifiers, timestamps, quantities | IBM Plex Mono | tabular numerals |
| Page and section titles | IBM Plex Sans, semibold, tight tracking | matches the reference's geometric headings |

Scale 12 / 13 / 14 / 16 / 20 / 26 / 32. 4px spacing grid. Radii 8 (controls and buttons) / 12 (tiles and
sections). Figures use Plex Sans semibold, not mono display sizes.

## 3. Status vocabulary

| Concept | States | Component |
| --- | --- | --- |
| Claim / evidence verification | verified, reported, inferred, assumed, unknown, conflicted, stale | `ClaimStateBadge` |
| Impact calculation | verified, provisional, incalculable, none | `ImpactStatusBadge` |
| Case lifecycle | received ... resolved, blocked | `CaseStateBadge` |
| Severity | critical, high, medium, low | `SeverityIndicator` (4-step glyph + label) |
| Event | completed, failed, retrying, waiting, skipped | `EventStatus` (icon + text) |
| Triage | irrelevant, relevant, uncertain, related_existing, high_impact | `TriageOutcomeBadge` |
| Stream connection | replay, connected, reconnecting, stale, disconnected | `ConnectionStatus` |

Do not collapse claim states into a single confidence score. Do not show a model's self-reported confidence
as a probability.

## 4. Required states on every data view

Loading (`loading.tsx`, skeleton without shimmer), empty (`EmptyState`, says what would populate it), error
(`ErrorState`, no internals), permission denied (`PermissionDeniedState`), stale (`StaleDataBanner`). Pages
show no visible title bar or load timestamp: the sidebar names the page, and `PageHeader` renders the title
for screen readers only. An unreachable store shows the error state with a safe hint and never substitutes
sample data. A new organization with no data sees `ConnectSourcesEmpty`, which links to Integrations.

Error text must not leak stack traces, SQL, prompts or payloads. "Empty" describes the loaded view; it must
not claim a record does not exist in the underlying systems.

## 5. Layout

- Shell: collapsible left sidebar (Operate / Explore / Govern), 52px sticky header with breadcrumbs, theme
  toggle and account menu. The account menu shows the signed-in name, role, organization and Sign out.
  Unauthenticated visitors are redirected to `/login`. Export and settings edits stay disabled.
- Overview order: needs attention, key metrics (each with a qualifier, an as-of time and a click-to-open definition; no hover-only content), the
  investigations table, recent signals, stage distribution, recent important events.
- Live Activity: a plain-language table by default, one row per received message (source logo, subject, record
  kind, what happened with a text tone label, case link) plus connection problems and case updates, with search,
  source and result filters; "Steps" opens the per-signal trace drawer. A "Technical log" tab keeps the stage rail
  and raw event log. Unreached stages in a trace are hollow and read "No event recorded".
- Investigation workspace: a product-details layout. Left column holds the case identity, owner, Details / Status
  fields, Impact / Delivery / Next step, and the primary review action. Center column uses line tabs (Activity,
  Findings, Impact, Actions, Timeline, History). Activity shows the source message, recommended actions and
  history as compact cards. Findings keep verification states in words. Impact keeps "How we calculated this"
  collapsed. Right column lists Affected entities (verified or inferred links in words) and Sources. Evidence
  opens a drawer with source, times and excerpt. A Live mark follows the workspace socket.
- Questions for the team: a rounded panel per question showing the message (source icon, kind, time, excerpt),
  numbered questions, Answer and (held messages only) Not supply-related. AI-read details stay in the answer
  form, marked not verified with their quotes. On an investigation the answer form opens in place; on the review
  queue it opens in a dialog. The header bell, sidebar badge and pop-up notice show new questions.
- Metrics must have a defined formula, source and window before they are shown (see `MetricCard`).
- Data provenance: every Overview panel states its source (the organization's store) and the cases-as-of
  time. Live Activity updates over the signed-in WebSocket when a new event is stored. If that connection
  drops, the page says live updates are disconnected and polls until it returns.
- Signal handling is shown with `ProcessingStatusBadge` (rejected, duplicate, triaged, held for review) and
  `RevisionBadge`; each carries an icon and text, never color alone. Recent signals has an All / Held for
  review filter (`aria-pressed`). Held signals are never hidden by default.
- Review Queue: a live one-at-a-time queue of team questions, held signals without a case, and cases in
  `needs_review` or `awaiting_approval`. The rail lists every waiting item; choosing one smooth-scrolls the
  focused card. Previous / Next and arrow keys move through the queue. A Live mark follows the workspace socket.
  Acknowledge / Request more evidence / Dismiss are enabled when the signed-in role may review; otherwise they
  stay visible and disabled with `aria-describedby` stating the reason.
- Evidence Explorer: latest-run sources grouped by investigation title, status chips with counts, search and a
  source-kind filter, 8 groups per page. A row opens the drawer with a collapsible "Record details".
- Supply Chain Graph: focused columns (Supplier → Purchase order → Material → Production order → Factory →
  Shipment) plus a relationship table. A focused view starts at one hop; Expand adds the next hop. Verified
  edges cite the foreign-key column; inferred edges come from signal reference co-mentions. The source sheet
  links to `/investigations?ref=` and `/evidence?q=` for the record id.
- Reports: metric cards with formula / source / window; bar lists with a text summary. Windows are `24h`,
  `7d` or all. Source wording names the store (organization data in Postgres, or the development memory
  store). Formulas are documented in `docs/reports-and-metrics.md`. Verified outcomes count stored
  `outcome.verified` events; verification rate uses executions completed as the denominator.
- Integrations: reference-style hero (copy, Read-only / Encrypted tokens / Revocable chips, recorded counts,
  and the catalog on concentric arcs; a logo is ringed only when the organization has a connection for it),
  connected sources with "last checked" time and the automatic check interval, large cards for connectable
  providers (Gmail, Zoho Inventory) and a compact "Coming soon" strip, a connect dialog stating what is read
  and what never happens, a connection sheet (Gmail label, run history, two-step Disconnect; no manual check button, checking is automatic) and an
  activity log updated over the workspace WebSocket from persisted events: one sentence per message read (provider, subject, and
  whether it was received and what happened), with a text label for each tone so color is never the only cue. Brand marks sit in white `LogoTile`s in both themes; sources are
  listed in `docs/brand-assets.md`. Never "healthy" or "live" without a recorded sync. See
  `docs/integrations-oauth.md`.
- Live Activity: optional `?filter=integration` for MCP/connector events only.
- Audit & Security: append-only events as the audit trail; RLS and mutation guards read from Postgres when
  configured. Export is disabled.
- Settings: organization profile, organization API keys (ingest and MCP; managers create and revoke, the key
  is shown once), and read-only process configuration. Secrets (`DATABASE_URL`, `SESSION_SECRET`,
  `INTEGRATIONS_ENCRYPTION_KEY`, OAuth clients) appear only as set or not set.

## 6. Accessibility

- Skip link to `#main-content`; one `h1` per page; landmarks for sidebar, header, main and rail.
- All controls are keyboard reachable with a visible 2px focus ring. Icon-only controls have accessible names.
- Tables use real `<table>` markup with `scope` headers and `aria-sort`.
- Drawers are dialogs (focus trap, Escape to close). Disabled actions use `aria-describedby` to point at the
  reason.
- Dynamic text (copy confirmation, pagination counts, held-event count) is announced politely.
- Respect `prefers-reduced-motion`. There are no looping animations.
- Automated axe checks run in component tests. jsdom cannot check colour contrast, so that is covered by the
  token contrast test.

## 7. Review checklist (used by `ui-ux-review`)

- Is status, impact, owner and next action visible without scrolling on a case?
- Does each material number show its verification state and a path to its evidence?
- Are conflicts and unknowns shown as prominently as findings?
- Is freshness shown, and does stale data change the presentation?
- Could an unapproved suggestion be mistaken for an approved action?
- Is any metric, chart or progress indicator unsupported by real data?
- Are any buttons non-functional without a stated reason?
- Do all four non-happy states exist for the view?
- Keyboard, labels, focus, contrast, narrow widths (375 / 768 / 1024 / 1440), both themes.
- Are shadcn/ui components reused instead of duplicated?
