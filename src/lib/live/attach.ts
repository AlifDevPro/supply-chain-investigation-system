import "server-only";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, type WebSocket } from "ws";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/session-crypto";
import { getEnv } from "@/lib/env";
import { logEvent } from "@/lib/log";
import { getRuntime } from "@/lib/runtime-base";
import { cookieValue, originAllowed } from "./cookie";
import { LiveHub, type LiveSocket } from "./hub";
import { isLiveEvent, type LiveNotice } from "./protocol";

const WATCH_MS = 1_000;
const PING_MS = 30_000;
const MAX_EVENTS = 100;
const MAX_PAYLOAD_BYTES = 4_096;

type AuthedSocket = WebSocket & {
  tenantId?: string;
  userId?: string;
  expiresAt?: number;
  alive?: boolean;
};

type Member = { tenantId: string; userId: string; expiresAt: number };

function reject(socket: Duplex, status: number, text: string) {
  socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}

function tokenExpiryMs(token: string): number | null {
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  try {
    const payload = JSON.parse(Buffer.from(token.slice(0, dot), "base64url").toString("utf8")) as { exp?: unknown };
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

async function memberFromCookie(cookieHeader: string | undefined): Promise<Member | null> {
  const token = cookieValue(cookieHeader, SESSION_COOKIE);
  if (!token) return null;
  const secret = getEnv().SESSION_SECRET;
  if (!secret || secret.length < 32) return null;
  const session = verifySessionToken(token, secret);
  const expiresAt = tokenExpiryMs(token);
  if (!session || expiresAt === null) return null;
  const runtime = await getRuntime();
  const stored = await runtime.governance.getUserById(session.tenantId, session.userId);
  if (!stored || stored.disabledAt) return null;
  return { tenantId: session.tenantId, userId: session.userId, expiresAt };
}

async function noticesAfter(tenantId: string, after: number): Promise<{ notices: LiveNotice[]; sequence: number }> {
  const runtime = await getRuntime();
  const events = await runtime.repo.listEventsAfterSequence(tenantId, after, MAX_EVENTS);
  const last = events[events.length - 1];
  return {
    sequence: last?.sequence ?? after,
    notices: events
      .filter((event) => isLiveEvent(event.type))
      .map((event) => ({ id: event.id, sequence: event.sequence, type: event.type, occurredAt: event.occurredAt })),
  };
}

/**
 * Accepts `/api/live` upgrades on the Next HTTP server. The tenant comes from the session cookie only.
 * New persisted events are noticed by reading the store; nothing is pushed that was not recorded.
 */
export function attachLiveSocket(server: { on(event: "upgrade", listener: (req: IncomingMessage, socket: Duplex, head: Buffer) => void): void }, upgradeNext: (req: IncomingMessage, socket: Duplex, head: Buffer) => void) {
  const hub = new LiveHub();
  const cursors = new Map<string, number>();
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD_BYTES });
  let watching = false;

  const closeIfInactive = async (client: AuthedSocket) => {
    if (!client.tenantId || !client.userId || !client.expiresAt) {
      client.close();
      return false;
    }
    if (client.expiresAt <= Date.now()) {
      client.close();
      return false;
    }
    const runtime = await getRuntime();
    const stored = await runtime.governance.getUserById(client.tenantId, client.userId);
    if (!stored || stored.disabledAt) {
      client.close();
      return false;
    }
    return true;
  };

  const watch = async () => {
    if (watching) return;
    watching = true;
    try {
      for (const tenantId of hub.tenants()) {
        const after = cursors.get(tenantId) ?? 0;
        const { notices, sequence } = await noticesAfter(tenantId, after);
        if (sequence === after) continue;
        cursors.set(tenantId, sequence);
        if (notices.length > 0) hub.publish(tenantId, notices);
      }
    } catch (error) {
      logEvent("warn", "live.watch_failed", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
    } finally {
      watching = false;
    }
  };

  const timer = setInterval(() => void watch(), WATCH_MS);
  timer.unref();
  const ping = setInterval(() => {
    for (const client of wss.clients) {
      const socket = client as AuthedSocket;
      if (socket.alive === false) {
        socket.terminate();
        continue;
      }
      socket.alive = false;
      socket.ping();
      void closeIfInactive(socket);
    }
  }, PING_MS);
  ping.unref();

  server.on("upgrade", (req, socket, head) => {
    const path = req.url?.split("?")[0];
    if (path !== "/api/live") {
      upgradeNext(req, socket, head);
      return;
    }
    if (!originAllowed(req.headers.origin, req.headers.host)) {
      reject(socket, 403, "Forbidden");
      return;
    }
    void memberFromCookie(req.headers.cookie)
      .then(async (member) => {
        if (!member) {
          reject(socket, 401, "Unauthorized");
          return;
        }
        const runtime = await getRuntime();
        const sequence = await runtime.repo.latestEventSequence(member.tenantId);
        if (!cursors.has(member.tenantId)) cursors.set(member.tenantId, sequence);
        wss.handleUpgrade(req, socket, head, (ws) => {
          const client = ws as AuthedSocket;
          client.tenantId = member.tenantId;
          client.userId = member.userId;
          client.expiresAt = member.expiresAt;
          client.alive = true;
          const live: LiveSocket = {
            send: (data) => {
              if (client.readyState === client.OPEN) client.send(data);
            },
            close: () => client.close(),
          };
          hub.add(member.tenantId, live);
          client.send(JSON.stringify({ type: "hello", sequence }));
          client.on("pong", () => {
            client.alive = true;
          });
          client.on("message", () => {
            // The browser never sends commands. Ignore frames so a client cannot drive the server.
          });
          client.on("close", () => hub.remove(member.tenantId, live));
          client.on("error", () => hub.remove(member.tenantId, live));
        });
      })
      .catch((error) => {
        logEvent("warn", "live.upgrade_failed", { errorClass: error instanceof Error ? error.constructor.name : "unknown" });
        reject(socket, 503, "Service Unavailable");
      });
  });
}
