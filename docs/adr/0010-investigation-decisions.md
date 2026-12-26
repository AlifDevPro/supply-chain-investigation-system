# Decision briefs on immutable investigation runs

## Context

A delay can produce a shortage calculation and a request for information without a practical recovery option. A supplier's open order indicates a possible lead. It does not establish spare stock, cost or a commitment.

## Options

- Keep generic next steps. No migration or model cost, but users must compare orders and interpret every claim manually.
- Send the full case to a model and generate supplier advice. Easy to prototype, expensive to validate, and exposes unnecessary records. Incorrect quantities or fabricated suppliers could drive purchasing decisions.
- Search scoped order lines and show them as sourcing leads in the existing server. Let the configured model summarize by selecting claim and missing-fact references. This adds one bounded read and one optional inference per analysis attempt. It reuses the existing provider, roles and database.

## Decision

Use the third option. Store the decision with the run. Render the original claims and verification states, never arbitrary model prose. An open PO's quantity remains committed to its own demand; it cannot be displayed as unallocated coverage or reduce the investigated deficit. Only the existing approval workflow can authorize an action. The model has no tools or write permissions here.

## Consequences

Apply migration 0015 before deploying. Prior runs keep their original content. Model failure retains rule guidance. The first 20 matching lines are considered, so a limited search cannot establish the best lead. Lead ranking does not prove supplier capacity, eligibility, quality, price or a delivery commitment.

## Revisit criteria

Revisit ranking when verified unallocated quantities, approved supplier lists, prices, transit windows and lot release dates are available. Measure missed cases, review corrections, latency and provider failures with human reviewers before expanding automation.
