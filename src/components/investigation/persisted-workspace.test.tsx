import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it } from "vitest";
import { toInvestigationDetail } from "@/lib/data/cases";
import type { InvestigationDetail } from "@/lib/domain";
import { seedSyntheticSignals } from "@/test/seed-signals";
import { axeViolations } from "@/test/axe";
import { depsOf, memoryRuntime } from "@/test/memory-runtime";
import { CaseWorkspace } from "./case-workspace";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.scrollIntoView ??= () => {};
});

let navy: InvestigationDetail;
beforeAll(async () => {
  const rt = await memoryRuntime("tenant-demo");
  await seedSyntheticSignals("tenant-demo", { repo: rt.repo, caseIndex: rt.caseIndex, investigation: depsOf(rt) });
  const item = (await rt.investigations.listCases("tenant-demo", { limit: 20 })).find((c) => c.case.title.includes("NV-4410"))!;
  const record = (await rt.investigations.getCase("tenant-demo", item.case.id))!;
  const signals = (await Promise.all(record.links.map((l) => rt.repo.getSignal("tenant-demo", l.signalId)))).filter((s) => s !== null);
  const events = await rt.repo.listEvents("tenant-demo", { limit: 200, correlationId: signals[0]!.correlationId });
  navy = toInvestigationDetail(record, signals, events);
});

describe("investigation workspace: persisted case", () => {
  it("states plainly when the connected records show no order impact", () => {
    const noImpact: InvestigationDetail = {
      ...navy,
      case: { ...navy.case, impactStatus: "none", shortage: null, impactLabel: "Impact not calculated" },
      impact: null,
      deliveryRisk: null,
      unknowns: [],
      conflicts: [],
    };
    render(<CaseWorkspace detail={noImpact} />);
    expect(screen.getByRole("region", { name: "Investigation outcome and next action" })).toHaveTextContent(
      "No order impact identified in the connected records checked.",
    );
  });

  it("shows the provisional shortage, the delivery risk and the run history", async () => {
    const user = userEvent.setup();
    render(<CaseWorkspace detail={navy} operator={{ enabled: false, reason: "Operator actions are turned off." }} />);
    const outcome = screen.getByRole("region", { name: "Investigation outcome and next action" });
    expect(outcome).toHaveTextContent("Potential material shortfall: 5,700 m.");
    expect(outcome).toHaveTextContent(/split delivery of 5,700 m/);
    expect(screen.getByText(/No action has been submitted/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /re-run investigation/i })).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Impact" }));
    expect(screen.getByTestId("impact-result")).toHaveTextContent("5,700 m");
    expect(screen.getByText(/not a confirmed shortage/i)).toBeInTheDocument();
    expect(screen.getByTestId("delivery-risk-result")).toHaveTextContent("1 day short");
    expect(screen.getAllByText("PRD-5106").length).toBeGreaterThan(0);
    expect(screen.queryByRole("table", { name: /investigation runs/i })).toBeNull();
  });

  it("offers Re-run only when the server enables operator actions", () => {
    render(<CaseWorkspace detail={navy} operator={{ enabled: true, reason: null }} />);
    expect(screen.getByRole("button", { name: /re-run investigation/i })).toBeInTheDocument();
    expect(screen.getByText(/Recorded as the signed-in user/i)).toBeInTheDocument();
  });

  it("opens evidence provenance including the source table", async () => {
    render(<CaseWorkspace detail={navy} />);
    const lineEvidence = navy.evidence.find((e) => e.sourceTable === "purchase_order_lines")!;
    await userEvent.click(screen.getAllByRole("button", { name: `Open source: ${lineEvidence.title}` })[0]!);
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).getByText("PO-77410/1")).toBeInTheDocument();
    expect(within(drawer).queryByText("purchase_order_lines")).toBeNull();
  });

  it("shows the open question for the case at the top", async () => {
    const request = {
      id: "IR-0123456789ab", caseId: navy.case.id, signalId: null, title: navy.case.title, createdAt: navy.case.updatedAt, phrasedBy: "rules" as const,
      questions: [{ key: "quantity_missing" as const, field: "quantity" as const, subject: null, text: "What quantity is affected, and in which unit?", why: "Needed." }],
      message: null, dismissable: false, suggestion: null,
    };
    render(<CaseWorkspace detail={navy} request={request} role="reviewer" />);
    const question = screen.getByRole("region", { name: "Question for your team" });
    expect(within(question).getByText("What quantity is affected, and in which unit?")).toBeInTheDocument();
    expect(within(question).getByRole("button", { name: "Answer" })).toBeInTheDocument();
    expect(within(question).queryByRole("link", { name: "Open investigation" })).toBeNull();
    await userEvent.click(within(question).getByRole("button", { name: "Answer" }));
    expect(within(question).getByText("Help us understand this message")).toBeInTheDocument();
    expect(within(question).getByLabelText(/What quantity is affected/)).toBeInTheDocument();
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = render(<CaseWorkspace detail={navy} operator={{ enabled: true, reason: null }} />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
