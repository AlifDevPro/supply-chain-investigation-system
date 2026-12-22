/**
 * Catalog of source providers. Client-safe: no secrets, no server imports. Only `available` providers have
 * a working connect flow; `coming_soon` entries are listed so organizations can see what is planned, and the
 * server refuses to start a connection for them.
 */
export type ProviderId =
  | "gmail"
  | "zoho_inventory"
  | "outlook"
  | "imap"
  | "sap"
  | "odoo"
  | "netsuite"
  | "dynamics"
  | "dhl"
  | "fedex"
  | "maersk";

export type ConnectableProviderId = "gmail" | "zoho_inventory";

export type ProviderCategory = "mailbox" | "erp" | "logistics";

export interface ProviderDefinition {
  id: ProviderId;
  name: string;
  vendor: string;
  category: ProviderCategory;
  logo: string;
  status: "available" | "coming_soon";
  summary: string;
  /** What the platform reads. Shown before consent. */
  reads: string[];
  /** Plain-language statement of what the platform never does with this source. */
  never: string;
}

export const ZOHO_REGIONS = [
  { id: "com", label: "United States (zoho.com)" },
  { id: "eu", label: "Europe (zoho.eu)" },
  { id: "in", label: "India (zoho.in)" },
  { id: "com.au", label: "Australia (zoho.com.au)" },
  { id: "jp", label: "Japan (zoho.jp)" },
  { id: "ca", label: "Canada (zohocloud.ca)" },
  { id: "sa", label: "Saudi Arabia (zoho.sa)" },
  { id: "uk", label: "United Kingdom (zoho.uk)" },
] as const;
export type ZohoRegion = (typeof ZOHO_REGIONS)[number]["id"];

export function isZohoRegion(value: string): value is ZohoRegion {
  return ZOHO_REGIONS.some((r) => r.id === value);
}

export const PROVIDERS: readonly ProviderDefinition[] = [
  {
    id: "gmail",
    name: "Gmail",
    vendor: "Google Workspace",
    category: "mailbox",
    logo: "/brands/gmail.svg",
    status: "available",
    summary: "Supplier emails become delay, shortage and quality signals.",
    reads: ["One label you choose", "Subject and date", "Short text excerpt", "PO numbers as reported claims"],
    never: "Never sends, deletes, labels or modifies mail. Read-only Gmail scope.",
  },
  {
    id: "zoho_inventory",
    name: "Zoho Inventory",
    vendor: "Zoho",
    category: "erp",
    logo: "/brands/zoho.svg",
    status: "available",
    summary: "Purchase orders, vendors, items and stock. Date changes become signals.",
    reads: ["Purchase orders", "Vendors", "Items", "Stock on hand"],
    never: "Never creates, edits or approves records in Zoho. Read-only scopes.",
  },
  {
    id: "outlook",
    name: "Outlook",
    vendor: "Microsoft 365",
    category: "mailbox",
    logo: "/brands/outlook.svg",
    status: "coming_soon",
    summary: "Supplier mail from an Exchange Online or Outlook.com folder.",
    reads: ["Messages in one folder"],
    never: "Read-only Mail.Read scope.",
  },
  {
    id: "imap",
    name: "IMAP mailbox",
    vendor: "Any mail server",
    category: "mailbox",
    logo: "/brands/imap.svg",
    status: "coming_soon",
    summary: "Any mailbox that supports IMAP over TLS.",
    reads: ["Messages in one folder"],
    never: "Read-only access; no messages are moved or flagged.",
  },
  {
    id: "sap",
    name: "SAP S/4HANA",
    vendor: "SAP",
    category: "erp",
    logo: "/brands/sap.svg",
    status: "coming_soon",
    summary: "Purchase orders, stock and production orders through OData APIs.",
    reads: ["Purchase orders", "Material stock", "Production orders"],
    never: "Read-only service user.",
  },
  {
    id: "odoo",
    name: "Odoo",
    vendor: "Odoo",
    category: "erp",
    logo: "/brands/odoo.svg",
    status: "coming_soon",
    summary: "Purchase, inventory and manufacturing modules.",
    reads: ["Purchase orders", "Stock quants", "Manufacturing orders"],
    never: "Read-only API user.",
  },
  {
    id: "netsuite",
    name: "NetSuite",
    vendor: "Oracle",
    category: "erp",
    logo: "/brands/netsuite.svg",
    status: "coming_soon",
    summary: "Purchase orders and inventory through SuiteTalk REST.",
    reads: ["Purchase orders", "Inventory items"],
    never: "Read-only role.",
  },
  {
    id: "dynamics",
    name: "Dynamics 365",
    vendor: "Microsoft",
    category: "erp",
    logo: "/brands/dynamics.svg",
    status: "coming_soon",
    summary: "Supply Chain Management purchase and inventory entities.",
    reads: ["Purchase orders", "On-hand inventory"],
    never: "Read-only application user.",
  },
  {
    id: "dhl",
    name: "DHL",
    vendor: "DHL Group",
    category: "logistics",
    logo: "/brands/dhl.svg",
    status: "coming_soon",
    summary: "Shipment tracking events for inbound material.",
    reads: ["Tracking events"],
    never: "Tracking only; no bookings.",
  },
  {
    id: "fedex",
    name: "FedEx",
    vendor: "FedEx",
    category: "logistics",
    logo: "/brands/fedex.svg",
    status: "coming_soon",
    summary: "Shipment tracking events for inbound material.",
    reads: ["Tracking events"],
    never: "Tracking only; no bookings.",
  },
  {
    id: "maersk",
    name: "Maersk",
    vendor: "A.P. Moller - Maersk",
    category: "logistics",
    logo: "/brands/maersk.svg",
    status: "coming_soon",
    summary: "Ocean container milestones and ETAs.",
    reads: ["Container events", "Vessel ETAs"],
    never: "Tracking only; no bookings.",
  },
];

export const CATEGORY_LABEL: Record<ProviderCategory, string> = {
  mailbox: "Mailbox",
  erp: "ERP and inventory",
  logistics: "Logistics",
};

export function providerById(id: string): ProviderDefinition | null {
  return PROVIDERS.find((p) => p.id === id) ?? null;
}

export function isConnectableProvider(id: string): id is ConnectableProviderId {
  return id === "gmail" || id === "zoho_inventory";
}
