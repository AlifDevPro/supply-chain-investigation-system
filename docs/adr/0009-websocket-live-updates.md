# ADR 0009: WebSocket for live operational updates

- Status: Accepted (requested by the project owner)
- Date: 2026-12-26

## Context

Notifications, Live Activity, and integration activity were refreshed by polling. The owner asked for
WebSocket updates everywhere a screen needs to change when a recorded event arrives. `AGENTS.md` prefers
Server-Sent Events for one-way browser updates. Next.js 16.5 does not ship a stable WebSocket route
handler, so the app needs its own Node server.

## Options

1. **Keep polling.** Simple, already working, but updates arrive only on the poll interval.
2. **Server-Sent Events.** Enough for one-way updates and simpler than WebSockets, but not what was asked.
3. **WebSocket on a custom Next server.** One authenticated socket per signed-in tab. The server reads
   newly persisted events and pushes id, sequence, type, and time. The browser then re-reads the store.

## Decision

Option 3. `npm run dev` and `npm start` run `server.ts`. The socket authenticates the session cookie,
checks the Origin, and scopes every message to the member's organization. Polling remains only while the
socket is disconnected.

## Consequences

- A custom server is required. `next dev` alone does not open `/api/live`.
- `npm run dev` and `npm start` bundle `server.ts` and run it with Node. `tsx` cannot start this Next custom server.
- The server bundle treats `server-only` as a no-op. Client bundles still reject those imports.
- Events written by another process are visible after the server's one-second store check.
- Ask AI events are not broadcast, because that history is private to the member.

## Revisit criteria

Replace the custom server if Next.js ships a stable authenticated WebSocket route handler.
