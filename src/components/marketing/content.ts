import {
  Boxes,
  Calculator,
  ClipboardCheck,
  Database,
  Factory,
  FileSearch,
  FileWarning,
  Inbox,
  ListFilter,
  Mail,
  PackageSearch,
  ScrollText,
  ShieldCheck,
  Truck,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { ClaimState } from "@/lib/domain";

export const NAV_LINKS = [
  { label: "Solution", href: "#solution" },
  { label: "How it works", href: "#how" },
  { label: "AI", href: "#ai" },
  { label: "Security", href: "#security" },
] as const;

export const WORKSPACE_HREF = "/login?next=/overview";

export const HERO = {
  titleLines: ["Investigate disruptions", "before they stop the line"],
  subtitle:
    "Evidence-backed impact, visible uncertainty, human-approved next steps.",
  cta: "Open workspace",
  prompt: "Is PO-77120's delay a real shortage for PRD-5530?",
};

export type Node = { label: string; Icon: LucideIcon };

export const HERO_INPUTS: Node[] = [
  { label: "Supplier email", Icon: Mail },
  { label: "ERP purchase order", Icon: Database },
  { label: "Inventory", Icon: Boxes },
  { label: "Carrier", Icon: Truck },
  { label: "Quality", Icon: FileWarning },
];

export const HERO_OUTPUTS: Node[] = [
  { label: "Review queue", Icon: ClipboardCheck },
  { label: "Planner", Icon: Factory },
  { label: "Procurement", Icon: Users },
  { label: "Audit trail", Icon: ScrollText },
];

/** Two rows, like the reference card: the primary findings, then the still-open questions (faded). */
export const HERO_CLAIMS: Array<{ label: string; state: ClaimState; open?: boolean }> = [
  { label: "PO-77120", state: "verified" },
  { label: "4 days late", state: "reported" },
  { label: "Arrival ETA", state: "conflicted" },
  { label: "Reservations", state: "unknown", open: true },
  { label: "Due Friday", state: "stale", open: true },
];

export const SOURCES = {
  title: "Connects to the systems your factory already runs",
  items: [
    { label: "ERP", Icon: Database },
    { label: "WMS / Inventory", Icon: Boxes },
    { label: "Mailbox", Icon: Mail },
    { label: "Carrier / TMS", Icon: Truck },
    { label: "MES / Production", Icon: Factory },
    { label: "QMS / Quality", Icon: PackageSearch },
  ] satisfies Node[],
};

export const HOW = {
  eyebrow: "How it works",
  title: "The investigation layer on top of your operations",
  steps: [
    {
      n: 1,
      title: "Connect",
      body: "Bring every signal into one place",
      tags: ["Supplier mail", "ERP orders", "Inventory", "Shipments"],
    },
    {
      n: 2,
      title: "Investigate",
      body: "Retrieve evidence and calculate impact deterministically",
      tags: [],
    },
    {
      n: 3,
      title: "Decide and verify",
      body: "Route to the right approver, then verify the outcome",
      tags: ["Review queue", "Approvals", "Outcome check"],
    },
  ],
};

export const AI = {
  eyebrow: "Investigation AI",
  title: "Let AI prepare the investigation",
  body: "AI extracts claims. Code does the arithmetic. People decide.",
  prompt: "Supplier says 8,000 m of navy twill ships four days late. Are we short for PRD-5530?",
  status: "Example investigation",
  claims: [
    { claim: "Supplier reports a 4-day delay", state: "reported" as ClaimState },
    { claim: "PO-77120 covers 8,000 m NV-4471", state: "verified" as ClaimState },
    { claim: "PRD-5530 needs 6,000 m by Fri", state: "stale" as ClaimState },
    { claim: "500 m on hand is usable", state: "unknown" as ClaimState },
    { claim: "Carrier ETA vs supplier date", state: "conflicted" as ClaimState },
  ],
  calc: [
    "rule      shortage.v1",
    "required  6,000 m",
    "on hand     500 m",
    "usable    unknown",
    "deficit   5,500 m (provisional)",
  ],
  chartTitle: "Coverage for PRD-5530 (m)",
  chart: [
    { label: "Required", value: 6000 },
    { label: "On hand", value: 500 },
    { label: "Inbound", value: 8000 },
    { label: "Deficit", value: 5500 },
  ],
  footnote: "Synthetic example. The deficit comes from deterministic rules, never the model.",
};

export const BENTO = {
  eyebrow: "Built for operations",
  title: ["Built for operations,", "trusted by planners"],
  subtitle: "Every finding traces back to a source record.",
  cards: {
    stack: {
      title: "Connects to your operational stack",
      body: "Mail, ERP and carrier signals arrive with provenance.",
    },
    evidence: {
      title: "Evidence with provenance",
      body: "Each claim links to its record, field and timestamp.",
    },
    uncertainty: {
      title: "Uncertainty you can see",
      body: "Verified, reported, conflicted and unknown stay separate. Shortages stay provisional until verified.",
    },
    events: {
      title: "Live, real events",
      body: "The actual pipeline, step by step. No simulated progress.",
    },
  },
  evidenceRecords: [
    { system: "ERP", record: "PO-77120", field: "promised_date" },
    { system: "Carrier", record: "SHP-30871", field: "eta" },
    { system: "WMS", record: "BAL-1006", field: "on_hand" },
  ],
  stageIcons: [
    { label: "Received", Icon: Inbox },
    { label: "Triaged", Icon: ListFilter },
    { label: "Evidence", Icon: FileSearch },
    { label: "Impact", Icon: Calculator },
    { label: "Review", Icon: UserCheck },
  ] satisfies Node[],
};

export const SECURITY = {
  title: "Secure by default",
  body: "Isolated tenants, server-enforced approvals, audited read-only tools. Instructions inside an email never become commands.",
  points: ["Tenant isolation", "Role-based approvals", "Read-only MCP tools", "Full audit trail", "Prompt-injection aware"],
  seal: { line1: "Human", line2: "approved", caption: "Tenant-isolated · Audited" },
  SealIcon: ShieldCheck,
};

export const GETTING_STARTED = {
  title: "Getting started is easy",
  subtitle: "Connect, triage, review.",
  steps: [
    { n: 1, title: "Connect sources", body: "Gmail and Zoho in a few clicks." },
    { n: 2, title: "Triage signals", body: "Rules sort the noise." },
    { n: 3, title: "Review cases", body: "Approve with evidence in view." },
  ],
  primary: "Open workspace",
  secondary: { label: "Read how it works", href: "#how" },
};

export const FOOTER = {
  tagline: "Evidence-driven supply-chain investigation for garment manufacturing.",
  note: "Illustrations use synthetic data.",
  links: [
    { label: "Solution", href: "#solution" },
    { label: "How it works", href: "#how" },
    { label: "Security", href: "#security" },
    { label: "Sign in", href: "/login" },
  ],
};
