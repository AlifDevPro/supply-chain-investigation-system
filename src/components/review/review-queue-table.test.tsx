import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { cases, signals, SNAPSHOT_AT } from "@/test/fixtures/dataset";
import { signalToRecord } from "@/lib/data/records";
import { buildReviewQueue } from "@/lib/derive";
import { axeViolations } from "@/test/axe";
import { ReviewQueue } from "./review-queue";

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.scrollIntoView ??= () => {};
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent() { return false; },
    onchange: null,
  })) as typeof window.matchMedia;
});

describe("ReviewQueue", () => {
  it("focuses one queue item at a time and keeps review actions available", async () => {
    const items = buildReviewQueue(signals.map(signalToRecord), cases, SNAPSHOT_AT);
    const { container } = render(
      <ReviewQueue items={items} requests={[]} operator={{ enabled: false, reason: "Operator actions are turned off." }} role="reviewer" persisted={false} />,
    );
    expect(screen.getByRole("heading", { name: "Review queue" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Queue" })).toBeInTheDocument();
    expect(screen.getByText(/Now/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /INV-|SIG-|Supplier|Inspection|Label|Live update|Carrier/ }).length).toBeGreaterThan(0);
    expect(await axeViolations(container)).toEqual([]);
    expect(screen.getByRole("button", { name: "Acknowledge" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Request more evidence" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Dismiss" })).toBeDisabled();
    expect(screen.getByText(/Fixture records cannot receive a review decision/)).toBeInTheDocument();
    const queue = screen.getByRole("navigation", { name: "Queue" });
    const choices = within(queue).getAllByRole("button");
    expect(choices.length).toBe(items.length);
    fireEvent.click(choices[1]!);
    expect(choices[1]).toHaveAttribute("aria-current", "true");
    fireEvent.click(screen.getByRole("button", { name: "Next queue item" }));
    expect(choices[2]).toHaveAttribute("aria-current", "true");
  });
});
