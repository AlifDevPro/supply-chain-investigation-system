import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axeViolations } from "@/test/axe";
import { LifecycleFlow } from "./lifecycle-flow";

describe("LifecycleFlow", () => {
  it("shows a count and label for every workflow step, from the distribution", async () => {
    const { container } = render(
      <LifecycleFlow
        source="synthetic fixture"
        rows={[
          { state: "investigating", count: 2 },
          { state: "needs_review", count: 3 },
          { state: "blocked", count: 1 },
        ]}
      />,
    );
    const list = screen.getByRole("list", { name: "Cases by workflow step" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(6);
    expect(within(list).getByText("Human review").parentElement).toHaveTextContent("3");
    expect(screen.getByText("1 blocked")).toBeInTheDocument();
    expect(screen.getByText(/6/).closest("p")).toHaveTextContent("6 cases · synthetic fixture");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("omits the blocked branch when nothing is blocked", () => {
    render(<LifecycleFlow source="x" rows={[{ state: "resolved", count: 1 }]} />);
    expect(screen.queryByText(/blocked/)).toBeNull();
  });
});
