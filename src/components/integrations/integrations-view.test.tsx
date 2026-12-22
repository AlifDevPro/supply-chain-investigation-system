import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ConnectionView, IntegrationsViewData } from "@/components/integrations/types";
import { PROVIDERS } from "@/lib/integrations/providers/registry";
import { axeViolations } from "@/test/axe";
import { connectBlocker } from "./provider-catalog";
import { IntegrationsView } from "./integrations-view";

vi.mock("@/app/(workspace)/integrations/actions", () => ({
  fetchIntegrationActivity: async () => ({ error: "Sign in required." }),
  syncNow: async () => ({ status: "idle" }),
  disconnectSource: async () => ({ status: "idle" }),
  updateGmailLabel: async () => ({ status: "idle" }),
  saveOAuthApp: async () => ({ status: "idle" }),
  removeOAuthApp: async () => ({ status: "idle" }),
}));

const EMPTY: IntegrationsViewData = {
  canManage: true,
  setup: { encryption: true, platform: { gmail: true, zoho_inventory: false }, ownApps: { gmail: null, zoho_inventory: null } },
  connections: [],
  ingest: { activeKeys: 0, bySystem: [] },
  mcp: { activeKeys: 0, tools: [{ name: "get_purchase_order", description: "Read one purchase order." }], recentCalls: [] },
  notice: null,
};

const GMAIL: ConnectionView = {
  id: "CON-0123456789abcdef",
  provider: "gmail",
  accountLabel: "buyer@example.com",
  status: "active",
  scopes: ["https://www.googleapis.com/auth/gmail.readonly"],
  region: null,
  gmailLabel: "Suppliers",
  organizationName: null,
  connectedBy: "Manager",
  createdAt: "2026-10-24T08:00:00.000Z",
  lastSyncAt: null,
  lastErrorClass: null,
  revokedAt: null,
  credentialSource: "platform",
  runs: [],
};

describe("IntegrationsView", () => {
  it("lists the catalog with only Gmail and Zoho connectable and everything else marked Coming soon", async () => {
    const { container } = render(<IntegrationsView data={EMPTY} />);
    const catalog = screen.getByRole("list", { name: "Providers" });
    const soon = PROVIDERS.filter((p) => p.status !== "available").length;
    expect(within(catalog).getAllByText("Coming soon")).toHaveLength(soon);
    expect(within(catalog).getByText("Gmail")).toBeInTheDocument();
    // Zoho has no platform app, but a manager can still open Connect and add the organization's own app.
    expect(within(catalog).getAllByRole("button", { name: "Connect" }).filter((b) => !b.hasAttribute("disabled"))).toHaveLength(2);
    expect(screen.queryByRole("heading", { name: "Connected sources" })).toBeNull();
    expect(screen.getByText(/1 tools/)).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("filters the catalog by category", () => {
    render(<IntegrationsView data={EMPTY} />);
    fireEvent.click(screen.getByRole("button", { name: "ERP and inventory" }));
    const catalog = screen.getByRole("list", { name: "Providers" });
    expect(within(catalog).queryByText("Gmail")).toBeNull();
    expect(within(catalog).getByText("Zoho Inventory")).toBeInTheDocument();
  });

  it("connects in one click with the platform app and links to the server-side connect route", () => {
    render(<IntegrationsView data={EMPTY} />);
    const catalog = screen.getByRole("list", { name: "Providers" });
    fireEvent.click(within(catalog).getAllByRole("button", { name: "Connect" })[0]!);
    const dialog = screen.getByRole("dialog", { name: "Connect Gmail" });
    expect(within(dialog).getByText("Platform app")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "About What never happens" })).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: /Continue to Google/ })).toHaveAttribute("href", "/api/integrations/gmail/connect");
    expect(within(dialog).queryByLabelText("Client secret")).toBeNull();
  });

  it("asks for the organization's own app when no platform app exists, with the redirect URI and scopes", async () => {
    render(<IntegrationsView data={EMPTY} />);
    fireEvent.click(screen.getByRole("button", { name: "ERP and inventory" }));
    fireEvent.click(within(screen.getByRole("list", { name: "Providers" })).getByRole("button", { name: "Connect" }));
    const dialog = screen.getByRole("dialog", { name: "Connect Zoho Inventory" });
    expect(within(dialog).getByText("Not set up")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Redirect URI")).toHaveTextContent("/api/integrations/zoho_inventory/callback");
    expect(within(dialog).getByText("ZohoInventory.purchaseorders.READ")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Client secret")).toHaveAttribute("type", "password");
    expect(within(dialog).queryByRole("link", { name: /Continue to/ })).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Save an app to continue" })).toBeDisabled();
  });

  it("shows a saved own app by its masked client ID only, and blocks removal while in use", () => {
    const data = { ...EMPTY, setup: { ...EMPTY.setup, ownApps: { gmail: { clientIdHint: "…abc123", updatedAt: "2026-10-24T08:00:00.000Z", inUse: 1 }, zoho_inventory: null } } };
    render(<IntegrationsView data={data} />);
    fireEvent.click(within(screen.getByRole("list", { name: "Providers" })).getAllByRole("button", { name: "Connect" })[0]!);
    const dialog = screen.getByRole("dialog", { name: "Connect Gmail" });
    expect(within(dialog).getByText("Your app …abc123")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Manage your app" }));
    expect(within(dialog).getByRole("button", { name: "Remove app" })).toBeDisabled();
    expect(within(dialog).getByText("In use by 1 connection(s)")).toBeInTheDocument();
  });

  it("shows a connected source with a recorded status, never a health claim", () => {
    render(<IntegrationsView data={{ ...EMPTY, connections: [GMAIL], notice: { kind: "connected", code: GMAIL.id } }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Run a first sync");
    const sources = screen.getByRole("list", { name: "Connected sources" });
    expect(within(sources).getByText("buyer@example.com")).toBeInTheDocument();
    expect(within(sources).getByRole("button", { name: /Sync now/ })).toBeInTheDocument();
    expect(screen.queryByText(/healthy/i)).toBeNull();
  });

  it("hides management controls from non-managers and says why", () => {
    render(<IntegrationsView data={{ ...EMPTY, canManage: false, connections: [GMAIL] }} />);
    expect(screen.queryByRole("button", { name: /Sync now/ })).toBeNull();
    expect(screen.getAllByText(/Managers only|Only a manager/).length).toBeGreaterThan(0);
  });

  it("renders known error notices as alerts", () => {
    render(<IntegrationsView data={{ ...EMPTY, notice: { kind: "error", code: "scope_denied" } }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Read-only access was not fully granted");
  });
});

describe("connectBlocker", () => {
  const gmail = PROVIDERS.find((p) => p.id === "gmail")!;
  const setup = { encryption: true, platform: { gmail: false, zoho_inventory: false }, ownApps: { gmail: null, zoho_inventory: null } };
  it("names the missing server configuration, but not a missing OAuth app", () => {
    expect(connectBlocker(gmail, { canManage: true, setup: { ...setup, encryption: false } })).toMatch(/INTEGRATIONS_ENCRYPTION_KEY/);
    expect(connectBlocker(gmail, { canManage: true, setup })).toBeNull();
    expect(connectBlocker(gmail, { canManage: false, setup })).toBe("Managers only");
  });
});
