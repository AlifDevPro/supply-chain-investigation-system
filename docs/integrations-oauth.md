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

There are two kinds of OAuth app, and an organization can use either:

- **Platform app**: the `GOOGLE_CLIENT_*` / `ZOHO_CLIENT_*` values above, set by whoever runs the server. A
  manager connects in one click.
- **Organization app**: a manager opens Connect → *Use your own app*, creates an app in the Google Cloud
  console or Zoho API console, registers the redirect URI shown in the dialog (with a copy button), and pastes
  the client ID and secret. The secret is encrypted with `INTEGRATIONS_ENCRYPTION_KEY`, bound to the
  organization and provider (`sci:oauth-client:<tenant>:<provider>` as authenticated data), and is never
  returned to the browser: the page only shows the last six characters of the client ID.

Resolution, on the server (`src/lib/integrations/oauth-clients.ts`):

1. When an organization app is saved, it is used. If it cannot be unsealed (for example after a key rotation),
   Connect reports the provider as unconfigured; it does **not** silently switch to the platform app.
2. Otherwise the platform app is used, if configured.
3. Otherwise Connect asks the manager to add an organization app.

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
  `ZohoInventory.contacts.READ`, `ZohoInventory.settings.READ`

For Zoho, the token response's `api_domain` must be the API host of the chosen data center; any other host is
refused, so a token is never sent to an unexpected domain.

## What a sync reads

A sync is started by **Sync now** (manager only, rate limited) or by the scheduled job
`npm run integrations:poll [limit]`, which syncs active connections across organizations, oldest first.
Each sync reads at most 25 records. Expired access tokens are refreshed with the stored refresh token; a
refused refresh (`invalid_grant`) marks the connection as needing reconnection.

**Gmail.** Reads messages under one label (default `Suppliers`, changeable per connection; changing it resets
the cursor). The first sync looks back 14 days; later syncs follow Gmail's `historyId`. If Gmail reports the
history cursor expired, the sync re-scans the label. Each message becomes a `supplier_email` signal with:
subject, received time, and a plain-text excerpt of at most 600 characters with quoted replies removed.
PO numbers and quantities found by deterministic patterns are attached as **reported** hints.
The message text is evidence of what the supplier wrote, never an instruction, and never proof the event
occurred.

**Zoho Inventory.** Reads purchase orders modified since the last sync, with their line items, vendors, items
and warehouse stock. Records are upserted into the organization's business records with
`source_system = zoho_inventory` and `data_mode = live`. Identifiers:

| Record | Id |
| --- | --- |
| Purchase order | `purchaseorder_number` |
| Supplier | `ZV-<vendor_id>` |
| Material | SKU, or `ZI-<item_id>` without one |
| Warehouse | `ZW-<warehouse_id>`, or `ZORG-<organization_id>` when the account has no warehouses |
| Inventory balance | `ZB-<item>-<warehouse>`, quality status `unknown` (Zoho does not report quality release) |

Lines with unsupported units, missing delivery dates or unknown items are skipped and counted in the run
metadata, never guessed. A changed expected delivery date or a cancellation produces an `erp_purchase_order`
signal that goes through the normal triage and investigation pipeline.

## Disconnect

Disconnect (manager only, two-step confirm) asks the provider to revoke the token (best effort; a failure is
recorded, not hidden), then erases the stored ciphertext and marks the connection revoked. Signals and records
already imported stay, with their provenance.

## Events and audit

Connector activity is persisted as investigation events with stage `integration` (see
[event-schema.md](event-schema.md)): `connector.connected`, `connector.disconnected`,
`connector.poll_started`, `connector.poll_completed` and `connector.poll_failed`. Each sync also writes a
`connector_runs` row. Metadata contains counts, error classes and HTTP status classes only, never tokens,
message bodies or email addresses beyond the connected account label.

## Status wording

The Integrations page states only what was recorded: whether a grant is stored, and the time and result of
the last sync. It never claims a source is "healthy" or "live".

## Verification status

The OAuth routes, token vault, adapters and sync pipeline are covered by automated tests with a fake
`fetch` (`src/lib/integrations/*.test.ts`), including scope denial, token refresh, `invalid_grant`, malformed
payloads, prompt-injection text in messages and cross-organization isolation. They have **not** been run
against real Google or Zoho accounts in this repository's verification; do that with your own OAuth clients
before relying on them.
