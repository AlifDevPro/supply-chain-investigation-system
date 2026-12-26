# MCP tools and source integrations

ADR: `docs/adr/0005-mcp-and-https-adapters.md`. Connected sources (Gmail, Zoho Inventory) are documented in
[integrations-oauth.md](integrations-oauth.md).

## MCP server

Read-only tools wrap `BusinessRecordReader`. The organization comes from the credential, never from a tool
argument: over HTTP it is the organization that owns the MCP key; over stdio it is the `--tenant` argument
given by whoever runs the process on the server.

| Transport | How |
| --- | --- |
| Stdio | `npm run mcp -- --tenant <organization-id>` (Cursor / MCP Inspector). Inherits process env; not exposed to the browser. |
| HTTP | `POST /api/mcp` (also GET/DELETE for Streamable HTTP). `Authorization: Bearer <organization MCP key>`, created by a manager under Settings > API keys. |

| Tool | Reader method |
| --- | --- |
| `get_purchase_order` | `purchaseOrder` |
| `get_inventory_balance` | `inventory` |
| `get_inventory_reservations` | `reservations` |
| `get_production_requirements` | `requirements` |
| `get_shipment` | `shipment` |
| `get_shipments_for_po` | `shipmentsForPurchaseOrder` |
| `search_quality_by_lot` | `lotBalances` |

Bounds: zod input schemas, `MCP_TOOL_TIMEOUT_MS` (default 5s), `MAX_ROWS_PER_CALL`, rate limit on HTTP. No SQL, shell or write tools.

Every call appends `tool_calls` and `tool.called` / `tool.completed` / `tool.failed` events (stage `integration`).

Ask AI uses the same in-process MCP host for its purchase-order, inventory, reservation, production-requirement,
shipment, and quality reads. Its actor is the verified session user and its tenant comes from the signed-in session.
The model can request only the same validated read tools; its output cannot approve or execute an action. Other
assistant summaries (case lists, signal counts and review queue) remain application-owned read functions.
See [ADR 0012](adr/0012-bounded-assistant-mcp-coordinator.md).

### Cursor config example

```json
{
  "mcpServers": {
    "supply-chain-investigation": {
      "command": "npm",
      "args": ["run", "mcp", "--", "--tenant", "<organization-id>"]
    }
  }
}
```

For HTTP: point the client at `http://localhost:3000/api/mcp` with header `Authorization: Bearer <organization MCP key>`.

## Source connectors

The earlier generic HTTPS adapters (`mailbox.v1`, `erp_po.v1`, `carrier.v1`, configured by shared
`*_BASE_URL` / `*_API_KEY` variables) and the local mock source server were removed. Each organization now
connects its own Gmail mailbox or Zoho Inventory account through OAuth; tokens are stored encrypted per
connection. See [integrations-oauth.md](integrations-oauth.md).

Other systems can still push signals to `POST /api/signals` with an organization ingest key
(`docs/signal-ingestion.md`).

## Visualization

- Integrations: provider catalog, connected sources with recorded sync results, activity feed of persisted rows updated over the workspace WebSocket.
- Live Activity: `?filter=integration` shows stage `integration` events only.

No timer-based fake progress percentages.
