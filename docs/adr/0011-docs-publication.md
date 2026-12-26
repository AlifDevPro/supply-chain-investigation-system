# Public documentation ownership and scheduling

## Context

One public address serves a multi-organization installation. Managers control one organization's draft, its contact cards and its published edition. The address must stay safe when different organizations share a server.

## Options

Static files simplify hosting but require redeployment for revocation and cannot enforce draft isolation. A separate CMS adds credentials, another operating environment and a second permission model. A database row per organization works with the existing server and requires one migration.

## Decision

Select the public organization using a server-only deployment setting. Recheck current membership and the manager role for each write. Keep draft and public snapshots together, compare the expected revision on every update, and apply an inclusive start and exclusive end using the server clock. Skip remote media URLs. Allow only inline, resized JPEG portraits. Publish a limited set of counters and build-time endpoint names.

## Consequences

Managers need the deployment owner to bind the public address. Revocation controls future reads. Existing downloads, printed documents and screenshots remain with their recipients. Open browsers check the window every 15 seconds. The optional in-memory development store is process-local. PostgreSQL is required for persistent deployments.

## Revisit criteria

Move to per-host routing when several organizations require public pages simultaneously. Add a separate publication history table if rollback or retention of earlier editions becomes necessary.
