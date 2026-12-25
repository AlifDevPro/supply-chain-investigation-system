import type { LiveNotice } from "./protocol";

export type LiveSocket = {
  send(data: string): void;
  close(): void;
};

/** Tenant-scoped fan-out. A socket only receives events for the organization it authenticated as. */
export class LiveHub {
  private readonly rooms = new Map<string, Set<LiveSocket>>();

  add(tenantId: string, socket: LiveSocket): void {
    const room = this.rooms.get(tenantId) ?? new Set<LiveSocket>();
    room.add(socket);
    this.rooms.set(tenantId, room);
  }

  remove(tenantId: string, socket: LiveSocket): void {
    const room = this.rooms.get(tenantId);
    if (!room) return;
    room.delete(socket);
    if (room.size === 0) this.rooms.delete(tenantId);
  }

  tenants(): string[] {
    return [...this.rooms.keys()];
  }

  publish(tenantId: string, events: LiveNotice[]): void {
    if (events.length === 0) return;
    const room = this.rooms.get(tenantId);
    if (!room) return;
    const payload = JSON.stringify({ type: "events", events });
    for (const socket of room) socket.send(payload);
  }
}
