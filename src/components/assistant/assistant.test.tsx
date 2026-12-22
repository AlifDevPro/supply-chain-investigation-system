import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AssistantQueryView } from "@/lib/assistant/types";
import type { AiStatus } from "@/lib/assistant/types";
import { axeViolations } from "@/test/axe";
import { AnswerCard } from "./answer-card";
import { AnswerChart } from "./answer-chart";
import { AssistantWorkspace } from "./assistant-workspace";

vi.mock("@/app/(workspace)/assistant/actions", () => ({ askAction: vi.fn(async () => ({ status: "idle" })) }));

const VIEW: AssistantQueryView = {
  id: "AIQ-000000000001",
  question: "How many cases by severity?",
  status: "answered",
  failure: null,
  result: {
    answer: "Most open cases are high severity.",
    citations: [
      { kind: "case", id: "INV-1", label: "INV-1 · Navy twill delay", href: "/investigations/INV-1" },
      { kind: "aggregate", id: "d1", label: "Cases by severity", href: null },
    ],
    chart: { type: "bar", datasetId: "d1", x: "severity", y: "count" },
    tableId: "d1",
    datasets: [
      {
        id: "d1",
        tool: "investigations_by_severity",
        title: "Cases by severity",
        columns: [
          { key: "severity", label: "Severity", kind: "status" },
          { key: "count", label: "Cases", kind: "number" },
        ],
        rows: [
          { severity: "high", count: 3 },
          { severity: "low", count: 1 },
          { severity: "medium", count: null },
        ],
        truncated: false,
        sources: [],
      },
    ],
    followUps: ["Which high cases need review?"],
    notes: [],
  },
  toolNames: ["investigations_by_severity"],
  model: "gpt-test",
  durationMs: 1840,
  inputTokens: 100,
  outputTokens: 40,
  createdAt: "2026-10-24T08:00:00.000Z",
};

const READY: AiStatus = { configured: true, model: "gpt-test", enabled: true, updatedBy: "Ana", updatedAt: "2026-10-20T08:00:00.000Z" };

describe("AnswerCard", () => {
  it("labels AI prose, shows record figures, links sources and writes missing values out", async () => {
    const { container } = render(<AnswerCard view={VIEW} followUpForm="f" />);
    expect(screen.getByText("AI-written")).toBeInTheDocument();
    expect(screen.getByText("Figures from records")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /INV-1/ })).toHaveAttribute("href", "/investigations/INV-1");
    const table = screen.getByRole("table");
    expect(within(table).getByText("missing")).toBeInTheDocument();
    expect(screen.getByText(/Bar chart of Cases by Severity: High 3; Low 1/)).toBeInTheDocument();
    expect(screen.getByText(/1 row has no cases value/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Which high cases need review/ })).toHaveAttribute("form", "f");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("shows a failure without any answer content", () => {
    render(<AnswerCard view={{ ...VIEW, status: "failed", failure: "invalid_output", result: null }} />);
    expect(screen.getByText(/failed validation and was discarded/)).toBeInTheDocument();
    expect(screen.queryByText("AI-written")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });
});

describe("AnswerChart", () => {
  it("draws a line chart with an accessible value list", () => {
    const dataset = {
      ...VIEW.result!.datasets[0]!,
      columns: [
        { key: "day", label: "Day", kind: "date" as const },
        { key: "count", label: "Signals", kind: "number" as const },
      ],
      rows: [
        { day: "2026-10-20", count: 2 },
        { day: "2026-10-21", count: 5 },
      ],
    };
    const { container } = render(<AnswerChart dataset={dataset} spec={{ type: "line", datasetId: "d1", x: "day", y: "count" }} />);
    expect(container.querySelector("polyline")).not.toBeNull();
    expect(screen.getByText(/Line chart of Signals by Day/)).toBeInTheDocument();
  });
});

describe("AssistantWorkspace", () => {
  it("offers the prompt and suggestions when AI is ready", async () => {
    const { container } = render(<AssistantWorkspace status={READY} canManage={false} history={[VIEW]} initialQuestion={null} />);
    expect(screen.getByRole("textbox", { name: "Question" })).toBeEnabled();
    expect(screen.getByRole("list", { name: "Suggested questions" })).toBeInTheDocument();
    expect(screen.getAllByText("How many cases by severity?").length).toBeGreaterThan(0);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("disables asking and points managers to Settings when the organization has not opted in", () => {
    render(<AssistantWorkspace status={{ ...READY, enabled: false }} canManage history={[]} initialQuestion={null} />);
    expect(screen.getByRole("textbox", { name: "Question" })).toBeDisabled();
    expect(screen.getByRole("link", { name: /Open AI settings/ })).toHaveAttribute("href", "/settings?tab=organization");
    expect(screen.queryByRole("list", { name: "Suggested questions" })).toBeNull();
  });

  it("says when the server has no AI configuration, without a settings link for members", () => {
    render(<AssistantWorkspace status={{ ...READY, configured: false, model: null }} canManage={false} history={[]} initialQuestion={null} />);
    expect(screen.getByText("AI isn't configured on this server")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Open AI settings/ })).toBeNull();
  });
});
