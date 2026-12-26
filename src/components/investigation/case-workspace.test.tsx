import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it } from "vitest";
import { fixtureDetail } from "@/test/fixture-views";
import type { InvestigationDetail } from "@/lib/domain";
import { axeViolations } from "@/test/axe";
import { CaseWorkspace } from "./case-workspace";

// Radix portals and layout observers expect these browser APIs.
beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.scrollIntoView ??= () => {};
});

let detail2041: InvestigationDetail;
let detail2043: InvestigationDetail;
beforeAll(async () => {
  detail2041 = fixtureDetail("INV-2041");
  detail2043 = fixtureDetail("INV-2043");
});

describe("investigation workspace: INV-2041 (README example)", () => {
  it("shows the shortage as provisional, never as a confirmed figure", async () => {
    const user = userEvent.setup();
    render(<CaseWorkspace detail={detail2041} />);
    await user.click(screen.getByRole("tab", { name: "Impact" }));
    expect(screen.getByTestId("impact-result")).toHaveTextContent("5,500 m");
    // The header figure and the impact card both carry the status in words.
    expect(screen.getAllByText("Provisional").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText("Verified", { selector: "[data-impact-status]" })).toBeNull();
    expect(screen.getByText(/not a confirmed shortage/i)).toBeInTheDocument();
  });

  it("groups findings by verification state in plain words, keeping conflicted and stale ones visible", async () => {
    const user = userEvent.setup();
    render(<CaseWorkspace detail={detail2041} />);
    await user.click(screen.getByRole("tab", { name: "Findings" }));
    const known = screen.getByRole("region", { name: "What we know" });
    for (const heading of [/Confirmed by your records/, /Reported, not yet confirmed/, /Worked out from the records/, /Sources disagree/, /May be out of date/, /Assumed for now/]) {
      expect(within(known).getByRole("heading", { name: heading })).toBeInTheDocument();
    }
    // Each group names its state for screen readers too, never by colour alone.
    expect(within(known).getByRole("heading", { name: /\(Conflicted\)/ })).toBeInTheDocument();
  });

  it("does not show internal ids, rule versions or calculation formulas on the page", () => {
    render(<CaseWorkspace detail={detail2041} />);
    expect(screen.queryByText(/impact\.v\d|delivery-risk\.v\d|Parameter digest/)).toBeNull();
    expect(screen.queryByText(/^EV-2041-\d+$/)).toBeNull();
    expect(screen.queryByText(/^CLM-/)).toBeNull();
  });

  it("exposes what would change the result, and the numbers and assumptions behind it on request", async () => {
    const user = userEvent.setup();
    render(<CaseWorkspace detail={detail2041} />);
    await user.click(screen.getByRole("tab", { name: "Impact" }));
    expect(screen.getByText("What would change this result")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "How we calculated this" }));
    expect(screen.getByText("Reservation records not retrieved")).toBeInTheDocument();
    expect(screen.getByText(/not by AI/)).toBeInTheDocument();
  });

  it("shows both sides of the conflicting arrival dates", async () => {
    const user = userEvent.setup();
    render(<CaseWorkspace detail={detail2041} />);
    await user.click(screen.getByRole("tab", { name: "Findings" }));
    expect(screen.getByText(/about 30 Oct/)).toBeInTheDocument();
    expect(screen.getByText(/Estimated arrival 27 Oct/)).toBeInTheDocument();
  });

  it("labels inferred relationships as inferred, in words", () => {
    render(<CaseWorkspace detail={detail2041} />);
    expect(screen.getByText("Inferred link")).toBeInTheDocument();
    expect(screen.getAllByText("Verified link").length).toBeGreaterThan(0);
  });

  it("presents proposed actions as unapproved with disabled approval controls and a stated reason", () => {
    render(<CaseWorkspace detail={detail2041} />);
    expect(screen.getByText("AI-suggested")).toBeInTheDocument();
    expect(screen.getAllByText("Not approved")).toHaveLength(2);
    const approve = screen.getAllByRole("button", { name: "Approve" });
    const reject = screen.getAllByRole("button", { name: "Reject" });
    expect(approve).toHaveLength(2);
    for (const b of [...approve, ...reject]) {
      expect(b).toBeDisabled();
      expect(b).toHaveAccessibleDescription(/cannot be approved/i);
    }
  });

  it("explains that an executed supplier draft was simulated and did not send email", () => {
    const actions = detail2041.actions.map((action, index) => index === 0
      ? {
          ...action,
          origin: "rule_suggested" as const,
          status: "executed" as const,
          parameters: [...action.parameters, { label: "Supplier request draft", value: "Please confirm the revised ship date." }],
        }
      : action);
    render(<CaseWorkspace detail={{ ...detail2041, actions }} />);
    expect(screen.getByText("Simulated execution recorded")).toBeInTheDocument();
    expect(screen.getByText(/No supplier email was sent and the purchase order was not changed/)).toBeInTheDocument();
    expect(screen.queryByText("Rule-suggested, not approved")).toBeNull();
  });

  it("opens a source excerpt drawer with provenance when evidence is selected", async () => {
    const user = userEvent.setup();
    render(<CaseWorkspace detail={detail2041} />);
    await user.click(screen.getAllByRole("button", { name: "Open source: Inventory balance, Plant 2 warehouse W2" })[0]!);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("heading", { name: "Inventory balance, Plant 2 warehouse W2" })).toBeInTheDocument();
    expect(within(dialog).getByText("BAL-9012")).toBeInTheDocument();
    expect(within(dialog).getByText("Excerpt")).toBeInTheDocument();
    expect(within(dialog).queryByText("Record version")).toBeNull();
  });

  it("switches the center tabs between timeline and audit", async () => {
    const user = userEvent.setup();
    render(<CaseWorkspace detail={detail2041} />);
    await user.click(screen.getByRole("tab", { name: "History" }));
    expect(await screen.findByRole("list", { name: "Audit history" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Timeline" }));
    expect(await screen.findByRole("list", { name: "Recorded events" })).toBeInTheDocument();
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = render(<CaseWorkspace detail={detail2041} />);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("investigation workspace: case without evidence-level detail", () => {
  it("says the detail is absent from the dataset instead of inventing evidence or claiming none exists", () => {
    render(<CaseWorkspace detail={detail2043} />);
    expect(screen.getByText("No evidence-level detail in this demo")).toBeInTheDocument();
    expect(screen.getByText(/Nothing is inferred from its absence/)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "What we know" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.getByText(/No evidence items are recorded/)).toBeInTheDocument();
  });

  it("does not point to 'below' for unverified inputs that this demo does not contain", () => {
    render(<CaseWorkspace detail={detail2043} />);
    expect(screen.getByText(/Its inputs are not included in this demo/)).toBeInTheDocument();
    expect(screen.queryByText(/still unverified below/)).toBeNull();
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = render(<CaseWorkspace detail={detail2043} />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
