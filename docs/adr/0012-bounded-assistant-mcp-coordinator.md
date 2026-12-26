# ADR 0012: Bounded assistant and audited MCP reads

- Status: accepted
- Date: 2026-12-26
- Owners: product and engineering

## Context

The application has a bounded Ask AI tool loop and a separate MCP host. Both had overlapping read-only operations, but Ask AI called the business reader directly. That meant an AI-mediated lookup did not create the same tool-call audit record and lifecycle events as an MCP client call. Adding an agent framework or a second service would add deployment complexity without adding a needed capability.

## Decision

Keep the modular monolith and existing bounded Ask AI loop. Route assistant purchase-order, inventory, reservation, production-requirement, shipment, and quality reads through the existing MCP host using the signed-in user's session identity. Reuse the host's schemas, tenant scope, timeout, audit rows, and persisted tool events. Keep application summaries and review-queue tools in the assistant's domain layer.

Model output remains untrusted. It can ask for allowlisted reads and summarize returned evidence, but cannot change tenant scope, approve a recommendation, or execute a write. Supplier communications are deterministic drafts shown to procurement. Approval currently records a human review and synthetic `sent: false` result; it is not a real send.

## Alternatives considered

1. **Keep duplicate assistant reads:** simple, but creates two sources of tool policy and bypasses MCP audit for AI reads.
2. **Have the assistant call the MCP HTTP endpoint:** requires an internal credential/token lifecycle and an extra network hop despite sharing one process.
3. **Add a general multi-agent framework:** adds orchestration and provider complexity before evidence completeness or operational outcomes are validated.

## Consequences and limits

- The assistant now creates the same tenant-scoped audit record and `tool.called` / completion or failure events as other MCP clients.
- A failed audit write fails the tool call; the application does not return an unaudited successful lookup.
- The MCP tools are still read-only. Human approval does not send mail or update Zoho.
- Production demand is unknown when no production-requirement source is connected. Zoho Inventory purchase orders and on-hand stock do not establish factory demand, quality release, unreserved availability, or supplier eligibility.
- Carrier telemetry is not connected. A missing receipt or delayed promise is not proof of a lost shipment.
- A separately authorized mail connector and verified business data are required before any consequential action can be executed.

## Validation

Assistant and action workflow tests cover audited lookups, tenant scoping, argument validation, output citations, and approval behavior. Provider/account and hosted database verification remain deployment acceptance work.
