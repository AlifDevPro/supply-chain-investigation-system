import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ConnectionView, IntegrationsViewData } from "@/components/integrations/types";
import { PROVIDERS } from "@/lib/integrations/providers/registry";
import { axeViolations } from "@/test/axe";
import { connectBlocker } from "./provider-catalog";
import { IntegrationsView } from "./integrations-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

vi.mock("@/app/(workspace)/integrations/actions", () => ({
  fetchIntegrationActivity: async () => ({ error: "Sign in required." }),
  syncNow: async () => ({ status: "idle" }),
  disconnectSource: async () => ({ status: "idle" }),
  updateGmailLabel: async () => ({ status: "idle" }),
}));

const EMPTY: IntegrationsViewData = {
  canManage: true,
  setup: { encryption: true, platform: { gmail: true, zoho_inventory: false }, ownApps: { gmail: null, zoho_inventory: null } },
  autoSyncSeconds: 60,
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
  credentialSource: "organization",
  runs: [],
};
const ZOHO_OLD_GRANT: ConnectionView = {
  ...GMAIL,
  id: "CON-abcdef0123456789",
  provider: "zoho_inventory",
  accountLabel: "Dhaka Knits (60001)",
  scopes: ["ZohoInventory.purchaseorders.READ", "ZohoInventory.items.READ", "ZohoInventory.contacts.READ", "ZohoInventory.settings.READ"],
  region: "eu",
  gmailLabel: null,
  organizationName: "Dhaka Knits",
};

describe("IntegrationsView", () => {
  it("shows connectable sources as cards and every other provider under Coming soon", async () => {
    const { container } = render(<IntegrationsView data={EMPTY} />);
    const catalog = screen.getByRole("list", { name: "Providers" });
    expect(within(catalog).getByText("Gmail")).toBeInTheDocument();
    expect(within(catalog).getByText("Zoho Inventory")).toBeInTheDocument();
    const soon = screen.getByRole("list", { name: "Coming soon" });
    expect(within(soon).getAllByRole("listitem")).toHaveLength(PROVIDERS.filter((p) => p.status !== "available").length);
    expect(screen.queryByRole("group", { name: "Filter by category" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Connected sources" })).toBeNull();
    expect(screen.getByText(/1 tools/)).toBeInTheDocument();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("blocks a provider whose OAuth app is not configured on the server, naming the variables", () => {
    render(<IntegrationsView data={EMPTY} />);
    const catalog = screen.getByRole("list", { name: "Providers" });
    const enabled = within(catalog)
      .getAllByRole("button", { name: "Connect" })
      .filter((b) => !b.hasAttribute("disabled"));
    expect(enabled).toHaveLength(1);
    expect(within(catalog).getByText("Server needs ZOHO_CLIENT_ID and ZOHO_CLIENT_SECRET")).toBeInTheDocument();
  });

  it("connects in one click and links to the server-side connect route, with no own-app fields", () => {
    render(<IntegrationsView data={EMPTY} />);
    const catalog = screen.getByRole("list", { name: "Providers" });
    fireEvent.click(within(catalog).getAllByRole("button", { name: "Connect" })[0]!);
    const dialog = screen.getByRole("dialog", { name: "Connect Gmail" });
    expect(within(dialog).getByText("What we read")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: /Continue to Google/ })).toHaveAttribute("href", "/api/integrations/gmail/connect");
    expect(within(dialog).queryByText(/your own app/i)).toBeNull();
    expect(within(dialog).queryByLabelText("Client secret")).toBeNull();
  });

  it("warns that Zoho syncs the provider's default organization", () => {
    render(<IntegrationsView data={{ ...EMPTY, setup: { ...EMPTY.setup, platform: { gmail: true, zoho_inventory: true } } }} />);
    const catalog = screen.getByRole("list", { name: "Providers" });
    const zoho = within(catalog).getByText("Zoho Inventory").closest("li")!;
    fireEvent.click(within(zoho).getByRole("button", { name: "Connect" }));
    expect(screen.getByRole("dialog", { name: "Connect Zoho Inventory" })).toHaveTextContent("uses the default Zoho Inventory organization");
  });

  it("shows a connected source with a recorded status, never a health claim or credential origin", () => {
    render(<IntegrationsView data={{ ...EMPTY, connections: [GMAIL], notice: { kind: "connected", code: GMAIL.id } }} />);
    expect(screen.getByRole("status")).toHaveTextContent("checked automatically");
    const sources = screen.getByRole("list", { name: "Connected sources" });
    expect(within(sources).getByText("buyer@example.com")).toBeInTheDocument();
    expect(within(sources).queryByRole("button", { name: /Check now|Sync/ })).toBeNull();
    expect(within(sources).queryByText(/Checks automatically|Last checked/)).toBeNull();
    expect(within(sources).getByRole("button", { name: /Details/ })).toBeInTheDocument();
    expect(within(sources).queryByText("Own app")).toBeNull();
    expect(screen.getByText("1 connected")).toBeInTheDocument();
    expect(screen.queryByText(/healthy/i)).toBeNull();
  });

  it("explains that an older Zoho grant still syncs orders but needs reconnect for receipt details", () => {
    render(<IntegrationsView data={{ ...EMPTY, connections: [ZOHO_OLD_GRANT] }} />);
    const sources = screen.getByRole("list", { name: "Connected sources" });
    expect(within(sources).getByText("Reconnect to enable inbound receipt details.")).toBeInTheDocument();
    fireEvent.click(within(sources).getByRole("button", { name: /Details/ }));
    expect(screen.getByText(/Purchase orders and stock can sync with the current grant/)).toBeInTheDocument();
  });

  it("explains when an older Zoho grant cannot match Gmail senders to vendors", () => {
    const old = { ...ZOHO_OLD_GRANT, scopes: ZOHO_OLD_GRANT.scopes.filter((scope) => scope !== "ZohoInventory.contacts.READ") };
    render(<IntegrationsView data={{ ...EMPTY, connections: [old] }} />);
    expect(screen.getByText("Reconnect to match supplier addresses from Gmail.")).toBeInTheDocument();
  });

  it("hides management controls from non-managers and says why", () => {
    render(<IntegrationsView data={{ ...EMPTY, canManage: false, connections: [GMAIL] }} />);
    expect(screen.queryByRole("button", { name: /Disconnect/ })).toBeNull();
    expect(screen.getAllByText(/Managers only|Only a manager/).length).toBeGreaterThan(0);
  });

  it("renders known error notices as alerts", () => {
    render(<IntegrationsView data={{ ...EMPTY, notice: { kind: "error", code: "scope_denied" } }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Read-only access was not fully granted");
  });
});

describe("connectBlocker", () => {
  const gmail = PROVIDERS.find((p) => p.id === "gmail")!;
  const setup = { encryption: true, platform: { gmail: true, zoho_inventory: false }, ownApps: { gmail: null, zoho_inventory: null } };
  it("names the missing server configuration and the manager requirement", () => {
    expect(connectBlocker(gmail, { canManage: true, setup: { ...setup, encryption: false } })).toMatch(/INTEGRATIONS_ENCRYPTION_KEY/);
    expect(connectBlocker(gmail, { canManage: true, setup })).toBeNull();
    expect(connectBlocker(gmail, { canManage: false, setup })).toBe("Managers only");
    expect(connectBlocker(gmail, { canManage: true, setup: { ...setup, platform: { gmail: false, zoho_inventory: false } } })).toBe(
      "Server needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET",
    );
  });

  it("still allows a previously saved organization app", () => {
    const ownApps = { gmail: { clientIdHint: "…abc123", updatedAt: "2026-10-24T08:00:00.000Z", inUse: 1 }, zoho_inventory: null };
    expect(connectBlocker(gmail, { canManage: true, setup: { ...setup, platform: { gmail: false, zoho_inventory: false }, ownApps } })).toBeNull();
  });
});
