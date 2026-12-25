import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SettingsData } from "@/lib/data/pages";
import { axeViolations } from "@/test/axe";
import { SettingsView } from "./settings-view";

vi.mock("@/app/(workspace)/settings/actions", () => ({
  createApiKeyAction: vi.fn(async () => ({ status: "idle" })),
  revokeApiKeyAction: vi.fn(async () => ({ status: "idle" })),
  setAiEnabledAction: vi.fn(async () => ({ status: "idle" })),
}));
vi.mock("@/app/(workspace)/settings/team-actions", () => ({
  inviteMemberAction: vi.fn(async () => ({ status: "idle" })),
  revokeInviteAction: vi.fn(async () => ({ status: "idle" })),
  changeRoleAction: vi.fn(async () => ({ status: "idle" })),
  removeMemberAction: vi.fn(async () => ({ status: "idle" })),
}));

const SAMPLE: SettingsData = {
  freshness: { asOf: "2026-10-24T08:00:00.000Z", source: "organization data in Postgres", stale: false, note: null },
  organization: { id: "org-0123456789abcdef", name: "Northwind Apparel", slug: "northwind-apparel", createdAt: "2026-10-01T08:00:00.000Z" },
  members: [
    { id: "USR-ana1", displayName: "Ana Ruiz", email: "ana@northwind.test", role: "manager", signIn: "password", disabled: false },
    { id: "USR-lee1", displayName: "Lee Park", email: "lee@northwind.test", role: "reviewer", signIn: "Google", disabled: false },
  ],
  apiKeys: [
    { id: "key-0000000000000001", kind: "ingest", label: "Scanner bridge", createdAt: "2026-10-02T08:00:00.000Z", revokedAt: null },
    { id: "key-0000000000000002", kind: "mcp", label: "Old MCP", createdAt: "2026-10-02T08:00:00.000Z", revokedAt: "2026-10-03T08:00:00.000Z" },
  ],
  invitations: [{ id: "inv-0000000000000001", role: "procurement", email: "kim@northwind.test", createdAt: "2026-10-20T08:00:00.000Z", expiresAt: "2026-10-27T08:00:00.000Z" }],
  viewerId: "USR-ana1",
  canManage: true,
  dataSource: "database",
  sessionSecret: "set",
  googleSignIn: "not set",
  zohoOAuth: "not set",
  encryptionKey: "set",
  enableOperatorActions: false,
  aiProvider: "none",
  ollamaModel: "not set",
  ollamaBaseUrl: "http://127.0.0.1:11434",
  aiTimeoutMs: 15000,
  aiMaxRetries: 1,
  mcpTimeoutMs: 5000,
  ruleVersions: { triage: "triage.v1", extraction: "signal-extraction.v1" },
  ai: { configured: true, provider: "openai", remote: true, model: "gpt-test", enabled: false, updatedBy: null, updatedAt: null },
};

describe("SettingsView", () => {
  it("shows AI status and lets a manager turn it on, never showing the key", () => {
    render(<SettingsView data={SAMPLE} />);
    expect(screen.getByRole("heading", { name: "AI" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Turn on AI" })).toBeEnabled();
    expect(screen.getByText("gpt-test")).toBeInTheDocument();
    expect(screen.getByText("OpenAI (remote)")).toBeInTheDocument();
    expect(screen.getByText(/will be sent to OpenAI/)).toBeInTheDocument();
    expect(screen.queryByText(/sk-/)).toBeNull();
  });

  it("says data stays on the server when the provider is a local model", () => {
    render(<SettingsView data={{ ...SAMPLE, ai: { ...SAMPLE.ai, provider: "ollama", remote: false, model: "qwen2.5:7b" } }} />);
    expect(screen.getByText("Local model (Ollama, on this server)")).toBeInTheDocument();
    expect(screen.getByText(/processed by the local model on this server/)).toBeInTheDocument();
    expect(screen.queryByText(/sent to OpenAI/)).toBeNull();
  });

  it("hides the AI toggle from non-managers and disables it without a server key", () => {
    const { unmount } = render(<SettingsView data={{ ...SAMPLE, canManage: false }} />);
    expect(screen.queryByRole("button", { name: /Turn (on|off) AI/ })).toBeNull();
    expect(screen.getByText("Only a manager can turn AI on or off.")).toBeInTheDocument();
    unmount();
    render(<SettingsView data={{ ...SAMPLE, ai: { ...SAMPLE.ai, configured: false, model: null } }} />);
    expect(screen.getByRole("button", { name: "Turn on AI" })).toBeDisabled();
  });

  it("opens on the organization summary", async () => {
    const { container } = render(<SettingsView data={SAMPLE} />);
    expect(screen.getByRole("heading", { name: "Northwind Apparel" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Team/ })).toBeInTheDocument();
    expect(screen.queryByText(/postgres(ql)?:\/\//i)).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("lets a manager invite, change roles and remove others, but not themselves", async () => {
    const { container } = render(<SettingsView data={SAMPLE} tab="team" />);
    expect(screen.getByRole("button", { name: "Invite" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Role for Lee Park" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove Lee Park" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove Ana Ruiz" })).toBeNull();
    expect(screen.getByText("kim@northwind.test")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Revoke invite for kim@northwind.test/ })).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("shows team as read-only to non-managers", () => {
    render(<SettingsView data={{ ...SAMPLE, canManage: false }} tab="team" />);
    expect(screen.queryByRole("button", { name: "Invite" })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("button", { name: /Revoke invite/ })).toBeNull();
  });

  it("lists active keys without secret values", async () => {
    const { container } = render(<SettingsView data={SAMPLE} tab="api-keys" />);
    expect(screen.getByText(/Scanner bridge/)).toBeInTheDocument();
    expect(screen.queryByText(/Old MCP/)).toBeNull();
    expect(screen.getByText(/1 revoked/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Revoke key Scanner bridge" })).toBeInTheDocument();
    expect(screen.queryByText(/sci_(ingest|mcp)_/)).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("hides key management from non-managers", () => {
    render(<SettingsView data={{ ...SAMPLE, canManage: false }} tab="api-keys" />);
    expect(screen.queryByRole("button", { name: "Create key" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Revoke key/ })).toBeNull();
    expect(screen.getByText(/Only a manager can create or revoke keys/)).toBeInTheDocument();
  });

  it("shows system configuration as set or not set", () => {
    render(<SettingsView data={SAMPLE} tab="system" />);
    expect(screen.getByRole("list", { name: "Server configuration" })).toBeInTheDocument();
    expect(screen.getAllByText("not set").length).toBeGreaterThan(0);
  });
});
