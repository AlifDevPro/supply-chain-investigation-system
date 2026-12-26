# Connected sources: Gmail and Zoho Inventory

Organizations connect their own mailbox and ERP under **Integrations**. Two providers connect today, through
real OAuth: **Gmail** (Google) and **Zoho Inventory**. Every other provider in the catalog (Outlook, Zoho
Mail, SAP Business One, Odoo, NetSuite, Microsoft Dynamics, ShipStation) is shown as **Coming soon** and
cannot be connected; the server rejects them as `unknown_provider`.

Access is read-only. The platform never sends, deletes or labels mail, and never creates, edits or approves
records in Zoho.

## Server configuration

| Variable | Purpose |
| --- | --- |
| `INTEGRATIONS_ENCRYPTION_KEY` | 64 hex characters. Encrypts access and refresh tokens at rest (AES-256-GCM). Without it, Connect is disabled and says why. |
| `SESSION_SECRET` | Also signs the short-lived OAuth transaction cookie. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth client (Web). Shared with Google sign-in. Enable the Gmail API in the same project. |
| `ZOHO_CLIENT_ID` / `ZOHO_CLIENT_SECRET` | Zoho API Console client of type "Server-based Applications". |

Register these redirect URIs (replace the origin with your https origin in production):

- `http://localhost:3000/api/integrations/gmail/callback`
- `http://localhost:3000/api/integrations/zoho_inventory/callback`

Apply the migrations first: `npm run db:migrate` (0009 creates `integration_connections`; 0010 adds
`organization_oauth_clients` and `integration_connections.credential_source`).

`npm run keys:generate` prints fresh values for `SESSION_SECRET` and `INTEGRATIONS_ENCRYPTION_KEY`. It writes
nothing; copy them into `.env.local` or your secret manager.

Rotating `INTEGRATIONS_ENCRYPTION_KEY` makes stored tokens and organization OAuth app secrets unreadable.
Syncs then fail with `token_unavailable`, each source must be reconnected and each organization app saved again.

## Which OAuth app is used

There are two kinds of OAuth app:

- **Platform app**: the `GOOGLE_CLIENT_*` / `ZOHO_CLIENT_*` values above, set by whoever runs the server. A
  manager connects in one click. This is the only app the Integrations page offers; when it is missing the
  Connect button is disabled and names the variables the server needs.
- **Organization app** (backend only): the per-organization app store and its server actions
  (`saveOAuthApp`, `removeOAuthApp`) remain, so apps saved earlier keep working, but the page no longer has a
  "Use your own app" form. Saved secrets are encrypted with `INTEGRATIONS_ENCRYPTION_KEY`, bound to the
  organization and provider (`sci:oauth-client:<tenant>:<provider>` as authenticated data), and never
  returned to the browser.

Resolution, on the server (`src/lib/integrations/oauth-clients.ts`):

1. When an organization app is saved, it is used. If it cannot be unsealed (for example after a key rotation),
   Connect reports the provider as unconfigured; it does **not** silently switch to the platform app.
2. Otherwise the platform app is used, if configured.
3. Otherwise the provider is reported as not configured on the server.

The app that started an authorization is recorded in the signed connect cookie and on the connection
(`credential_source`). The callback and every later token refresh use exactly that app, so tokens are never
exchanged with a different client. An organization app cannot be removed while a live connection still uses
it; disconnect those first. Saving and removing an app are recorded as `oauth_app.saved` and
`oauth_app.removed` events (Audit).

**Gmail with an organization app:** until Google verifies the app for the `gmail.readonly` scope, only the test
users listed on the Google project's OAuth consent screen can connect, and Google shows an "unverified app"
warning. Add the mailbox owner as a test user, or complete Google's verification for production use.

**Zoho with an organization app:** create the app in the data center you sign in to, or enable multi-DC for it in
the Zoho API console.

## Connect flow

1. A **manager** opens a provider card and the dialog explains what is read, what never happens and which
   scopes are requested. For Zoho the manager picks the data center (`com`, `eu`, `in`, `com.au`, `jp`, `ca`,
   `sa`, `uk`).
2. `GET /api/integrations/<provider>/connect` checks, on the server: a signed-in session, the manager role
   (re-read from the database, not the cookie), a known connectable provider, the encryption key, an OAuth
   app (see above), the region, an https origin (or localhost) and a rate limit. It then sets an HMAC-signed,
   httpOnly cookie (`sci_connect`, path `/api/integrations`, 10 minutes) holding the provider, organization,
   user, `state`, PKCE verifier, region and which app was used, and redirects to the provider.
3. `GET /api/integrations/<provider>/callback` clears that cookie first, then requires the same provider,
   organization and user, a matching `state` (constant-time comparison), and that the user is still a manager.
   It exchanges the code, verifies every read-only scope was granted (`scope_denied` otherwise), reads the
   account identity (Gmail address or Zoho organization), encrypts the tokens and stores the connection.
4. The browser lands on `/integrations?connected=<id>` or `/integrations?error=<code>`. Only known codes are
   displayed; anything else is ignored.

Reconnecting the same account updates the existing connection's tokens instead of creating a duplicate.

Scopes:

- Gmail: `https://www.googleapis.com/auth/gmail.readonly`
- Zoho Inventory: `ZohoInventory.purchaseorders.READ`, `ZohoInventory.items.READ`,
  `ZohoInventory.purchasereceives.READ`, `ZohoInventory.contacts.READ`, `ZohoInventory.settings.READ`

For Zoho, the token response's `api_domain` must be the API host of the chosen data center; any other host is
refused, so a token is never sent to an unexpected domain.

## What a sync reads

Syncs ("checks") run automatically. When the Node server starts, `src/instrumentation.ts` starts one
in-process scheduler (`src/lib/integrations/auto-sync.ts`, rules in `scheduler.ts`) that every
`CONNECTOR_SYNC_INTERVAL_SECONDS` (default 1, `0` = off, otherwise 1-3600) checks every connection that is
not revoked, across organizations, never-checked first, then oldest check first, at most 25 per tick, one at a
time. Ticks never overlap. Zoho Inventory connections are checked at most every 90 seconds whatever
the interval, because Zoho caps API calls per organization per day (1,000 on the free plan). A connection whose
last check failed is retried every 10 intervals (at least 5, at most 30 minutes apart) instead of every interval. Each check uses its connection's own organization; the scheduler
never mixes tenants. If several server processes run, each runs a scheduler; that is safe because ingestion
deduplicates by source record id, but one process is enough.

An automatic check that reads nothing new only updates the connection's "last checked" time; it writes no
run row and no events, so the log is not flooded. A missing Gmail label is logged once per process until the
label appears. Failures and checks that read anything are always written.

There is no manual check button: checking is always automatic. `npm run integrations:poll [limit]` runs one pass from the command line for deployments without a long-running server.
Each sync reads at most 25 records. Expired access tokens are refreshed with the stored refresh token; a
refused refresh (`invalid_grant`) marks the connection as needing reconnection.

**Gmail.** Default `INBOX`: reads the inbox but skips the Promotions, Social, Updates and Forums tabs and any
message without order, supply or logistics wording (`looksSupplyRelated`, deterministic); skipped messages are
counted as `notSupply` and never stored. Connections created with the earlier default `Suppliers` read the inbox
the same way while that label does not exist. Any other label reads every message under it (changeable per connection; changing it resets
the cursor). The first sync looks back 14 days; later syncs follow Gmail's `historyId`. If Gmail reports the
history cursor expired, the sync re-scans the label. Each message becomes a `supplier_email` signal with:
subject, received time, and a plain-text excerpt of at most 600 characters with quoted replies removed.
PO numbers, a bare `order` plus a 4–12 digit number, and quantities found by deterministic patterns are attached as **reported** hints. `2 day letter` is read as a delay of that length.
The message text is evidence of what the supplier wrote, never an instruction, and never proof the event
occurred.

**Zoho Inventory.** Reads purchase orders modified since the last sync, with their line items, vendors, items
and warehouse stock. The purchase-order response's nested purchase-receive records are mapped as inbound
receipts linked to the purchase order and item. They represent what Zoho records as received, not carrier
telemetry or independent proof of physical delivery. A missing receive does not prove a shipment was lost.
Records are upserted into the organization's business records with
`source_system = zoho_inventory` and `data_mode = live`. Identifiers:

| Record | Id |
| --- | --- |
| Purchase order | `purchaseorder_number` |
| Supplier | `ZV-<vendor_id>` |
| Material | SKU, or `ZI-<item_id>` without one |
| Warehouse | `ZW-<warehouse_id>`, or `ZORG-<organization_id>` when the account has no warehouses |
| Inventory balance | `ZB-<item>-<warehouse>`, quality status `unknown` (Zoho does not report quality release) |
| Recorded inbound receipt line | `ZPR-<receive_id>-<line_item_id>` (with a stable line index fallback) |

The connector refreshes up to five pages of vendor contacts on each Zoho check and reads detailed contacts for
the changed purchase-order vendors. It stores SHA-256 hashes of normalized
contact email addresses, not plaintext addresses. Gmail sender addresses are matched only within the same tenant;
only a unique match adds the Zoho vendor ID as a reported signal reference. Ambiguous and unmatched senders remain
unresolved. The match supplies vendor identity but does not verify a purchase-order relationship or email claims.

Lines with unknown items are skipped and counted. A line with a unit the calculator does not recognize is
retained with its raw unit and quantity, but excluded from unit-based impact and sourcing calculations. A line
with a missing promise date is retained with a null date, so its quantity and material remain visible while the
date is shown as unknown. The adapter reads Zoho's `expected_delivery_date` (falling back to `delivery_date`). A changed
expected delivery date or a cancellation produces an `erp_purchase_order` signal that goes through the normal
triage and investigation pipeline.

Zoho Inventory does not provide this application with factory production requirements, quality release,
reservation status, or independently verified alternative-supplier eligibility. Production exposure remains
unknown until a compatible production source is connected. The connector is read-only and cannot alter a PO
or send supplier communication.

The purchase-receive read scope is new. Existing Zoho connections must be reconnected by a manager to grant it
before Zoho receipt records can be relied on. Until then, purchase-order and stock sync continue, while receipt
details are omitted and the Integrations page shows that the extra scope is missing. This is not treated as
zero received quantity.

When an account has multiple Zoho Inventory organizations, the connector uses the organization Zoho marks as
default. Set the intended organization as default in Zoho before connecting, then confirm the displayed
organization under Integrations → Zoho Inventory → Details. The app does not currently offer an organization
picker. Disconnecting an old connection does not delete records it already imported.

## Disconnect

Disconnect (manager only, two-step confirm) asks the provider to revoke the token (best effort; a failure is
recorded, not hidden), then erases the stored ciphertext and marks the connection revoked. Signals and records
already imported stay, with their provenance.

## Events and audit

Connector activity is persisted as investigation events with stage `integration` (see
[event-schema.md](event-schema.md)): `connector.connected`, `connector.disconnected`,
`connector.poll_started`, `connector.message_received`, `connector.poll_completed` and
`connector.poll_failed`. Each recorded sync also writes a `connector_runs` row. Metadata contains counts,
outcomes, error classes and HTTP status classes, never tokens, message bodies or email addresses beyond the
connected account label.

`connector.message_received` is written once per message or signal a check read, linked to the stored signal
(and case, if any), with the provider, the message subject (the signal's label, clipped to 100 characters)
and `result`: `case_opened`, `case_updated`, `needs_information` (an information request is open),
`held_for_review`, `not_relevant`, `already_received` (duplicate), `rejected` or `investigation_failed`. The
Integrations activity log turns these into sentences such as: *Gmail "PO-77410 delayed": Received. Opened
an investigation.* Starting a check is not shown there; it adds nothing on its own.

## Status wording

The Integrations page states only what was recorded: whether a grant is stored, and the time and result of
the last sync. It never claims a source is "healthy" or "live".

## Verification status

The OAuth routes, token vault, adapters and sync pipeline are covered by automated tests with a fake
`fetch` (`src/lib/integrations/*.test.ts`), including scope denial, token refresh, `invalid_grant`, malformed
payloads, prompt-injection text in messages and cross-organization isolation. They have **not** been run
against real Google or Zoho accounts in this repository's verification; do that with your own OAuth clients
before relying on them.
