import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it } from "vitest";
import { evidence2041 } from "@/test/fixtures/investigation-2041";
import { axeViolations } from "@/test/axe";
import { EvidenceExplorer } from "./evidence-explorer";

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.hasPointerCapture ??= () => false;
});

describe("EvidenceExplorer", () => {
  it("groups sources by investigation and opens a source with its record details folded away", async () => {
    const first = evidence2041[0]!;
    const { container } = render(<EvidenceExplorer evidence={evidence2041} caseTitles={{ [first.caseId]: "Navy fabric delay" }} />);
    expect(screen.getByRole("heading", { name: "Navy fabric delay" })).toBeInTheDocument();
    expect(screen.queryByText(first.id)).toBeNull();
    await userEvent.click(screen.getAllByRole("button", { name: `Open source: ${first.title}` })[0]!);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(first.sourceSystem);
    expect(within(dialog).getByRole("button", { name: "Record details" })).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("filters by verification status with plain labels", async () => {
    render(<EvidenceExplorer evidence={evidence2041} />);
    const reported = evidence2041.filter((e) => e.verificationStatus === "reported").length;
    await userEvent.click(screen.getByRole("button", { name: new RegExp(`^Reported: ${reported} sources?$`) }));
    const rows = screen.getAllByRole("button", { name: /^Open source:/ });
    expect(rows).toHaveLength(reported);
  });
});
