import { describe, expect, it } from "vitest";
import { cookieValue, originAllowed } from "./cookie";
import { LiveHub } from "./hub";
import { isLiveEvent, parseLiveMessage } from "./protocol";

describe("live socket guards", () => {
  it("reads the session cookie and rejects a foreign origin", () => {
    expect(cookieValue("a=1; sci_session=tok%2Fen; b=2", "sci_session")).toBe("tok/en");
    expect(cookieValue(undefined, "sci_session")).toBeNull();
    expect(originAllowed("http://localhost:3000", "localhost:3000")).toBe(true);
    expect(originAllowed("http://evil.example", "localhost:3000")).toBe(false);
    expect(originAllowed(undefined, "localhost:3000")).toBe(false);
  });

  it("accepts only the documented message shape", () => {
    expect(parseLiveMessage({ type: "hello", sequence: 4 })).toEqual({ type: "hello", sequence: 4 });
    expect(parseLiveMessage({ type: "events", events: [{ id: "e1", sequence: 5, type: "signal.received", occurredAt: "2026-10-24T00:00:00.000Z" }] })?.type).toBe("events");
    expect(parseLiveMessage({ type: "events", events: [{ id: "e1" }] })).toBeNull();
    expect(parseLiveMessage({ type: "events", events: "nope" })).toBeNull();
  });

  it("does not treat private assistant events as live updates", () => {
    expect(isLiveEvent("signal.received")).toBe(true);
    expect(isLiveEvent("assistant.answered")).toBe(false);
    expect(isLiveEvent("connector.poll_started")).toBe(false);
  });
});

describe("LiveHub", () => {
  it("delivers an event only to sockets of the same organization", () => {
    const hub = new LiveHub();
    const a: string[] = [];
    const b: string[] = [];
    hub.add("tenant-a", { send: (data) => a.push(data), close() {} });
    hub.add("tenant-b", { send: (data) => b.push(data), close() {} });
    hub.publish("tenant-a", [{ id: "evt-1", sequence: 2, type: "signal.received", occurredAt: "2026-10-24T00:00:00.000Z" }]);
    expect(a).toHaveLength(1);
    expect(a[0]).toContain("evt-1");
    expect(b).toHaveLength(0);
  });
});
