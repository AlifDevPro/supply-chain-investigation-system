import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { events } from "@/test/fixtures/dataset";
import { auditTrail } from "@/lib/derive";
import { axeViolations } from "@/test/axe";
import { AuditView } from "./audit-view";

beforeAll(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
});

describe("AuditView", () => {
  it("summarises row-level security as a chip and keeps per-table detail in its popover", () => {
    const inspection = {
      migrations: [],
      tables: [
        { table: "signals", rowLevelSecurity: true, mutationGuard: "append_only" },
        { table: "invitations", rowLevelSecurity: true, mutationGuard: "none" },
      ],
    };
    render(<AuditView rows={[]} inspection={inspection} storeMode="database" />);
    expect(screen.getByText("RLS 2/2 tables")).toBeInTheDocument();
    expect(screen.getByText("1 guarded tables")).toBeInTheDocument();
    expect(screen.queryByText("invitations")).toBeNull();
  });

  it("shows the trail, the posture panel, and a disabled export", async () => {
    const { container } = render(<AuditView rows={auditTrail(events)} inspection={null} storeMode="fixtures" />);
    expect(screen.getByRole("heading", { name: "Security posture" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Audit trail from append-only events" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export" })).toBeDisabled();
    expect(screen.getByText("Org-scoped sessions")).toBeInTheDocument();
    expect(screen.getByText("Catalog not read")).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });
});
