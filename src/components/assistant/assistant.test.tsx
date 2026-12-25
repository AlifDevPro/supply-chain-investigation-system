import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AssistantQueryView } from "@/lib/assistant/types";
import type { AiStatus } from "@/lib/assistant/types";
import { axeViolations } from "@/test/axe";
import { AnswerCard } from "./answer-card";
import { AnswerChart } from "./answer-chart";
import { AssistantWorkspace } from "./assistant-workspace";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

function ndjson(lines: object[]): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const line of lines) controller.enqueue(new TextEncoder().encode(`${JSON.stringify(line)}\n`));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "Content-Type": "application/x-ndjson" } });
}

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

const READY: AiStatus = { configured: true, provider: "openai", remote: true, model: "gpt-test", enabled: true, updatedBy: "Ana", updatedAt: "2026-10-20T08:00:00.000Z" };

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

  it("shows an earlier question as a chat turn when picked from history, and New chat clears it", () => {
    render(<AssistantWorkspace status={READY} canManage={false} history={[VIEW]} initialQuestion={null} />);
    expect(screen.getByRole("heading", { name: "What can I help with?" })).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("complementary", { name: "Chat history" })).getByRole("button", { name: /How many cases by severity/ }));
    const conversation = screen.getByRole("list", { name: "Conversation" });
    expect(within(conversation).getByText("Most open cases are high severity.")).toBeInTheDocument();
    expect(within(conversation).getByRole("link", { name: /INV-1/ })).toHaveAttribute("href", "/investigations/INV-1");
    expect(within(conversation).queryByText("AI-written")).toBeNull();
    expect(within(conversation).queryByText("gpt-test")).toBeNull();
    expect(within(conversation).queryByText(/Looked up/)).toBeNull();
    expect(within(conversation).getByRole("button", { name: "Copy answer" })).toBeInTheDocument();
    expect(within(conversation).getByRole("button", { name: /Which high cases need review/ })).toHaveAttribute("type", "button");
    expect(screen.queryByText(/OpenAI/)).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "New chat" })[0]!);
    expect(screen.queryByRole("list", { name: "Conversation" })).toBeNull();
  });

  it("shows the question at once, streams real lookup steps, then the answer with source links", async () => {
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => (finish = resolve));
    const fetchMock = vi.fn(async () => {
      const body = new ReadableStream<Uint8Array>({
        async start(controller) {
          const enc = new TextEncoder();
          controller.enqueue(enc.encode(`${JSON.stringify({ type: "step", tool: "investigations_by_severity" })}\n`));
          await gate;
          controller.enqueue(enc.encode(`${JSON.stringify({ type: "done", view: VIEW })}\n`));
          controller.close();
        },
      });
      return new Response(body, { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<AssistantWorkspace status={READY} canManage={false} history={[]} initialQuestion={null} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), { target: { value: "How many cases by severity?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    const conversation = await screen.findByRole("list", { name: "Conversation" });
    expect(within(conversation).getByText("How many cases by severity?")).toBeInTheDocument();
    expect(await screen.findByText("Checking cases by severity…")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Question" })).toHaveValue("");
    expect(fetchMock).toHaveBeenCalledWith("/api/assistant/ask", expect.objectContaining({ method: "POST", body: JSON.stringify({ question: "How many cases by severity?" }) }));

    finish();
    expect(await screen.findByRole("link", { name: /INV-1/ }, { timeout: 3000 })).toHaveAttribute("href", "/investigations/INV-1");
    expect(screen.getByText("Most open cases are high severity.")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("puts the question back and says why when the server refuses", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ndjson([{ type: "failed", failure: "rate_limited" }])));
    render(<AssistantWorkspace status={READY} canManage={false} history={[]} initialQuestion={null} />);
    fireEvent.click(screen.getByRole("button", { name: /Which cases are waiting for review/ }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Question" })).toHaveValue("Which cases are waiting for review?");
    vi.unstubAllGlobals();
  });

  it("says when the server has no AI configuration, without a settings link for members", () => {
    render(<AssistantWorkspace status={{ ...READY, configured: false, model: null }} canManage={false} history={[]} initialQuestion={null} />);
    expect(screen.getByText("AI isn't configured on this server")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Open AI settings/ })).toBeNull();
  });
});
