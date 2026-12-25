import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { InformationRequestView } from "@/lib/information/view";
import { axeViolations } from "@/test/axe";
import { InformationRequests } from "./information-requests";

vi.mock("@/app/(workspace)/review/information-actions", () => ({
  submitInformationAnswer: async () => ({ status: "idle" }),
  dismissInformationRequestAction: async () => ({ status: "idle" }),
}));

const HELD: InformationRequestView = {
  id: "IR-0123456789ab",
  caseId: null,
  signalId: "SIG-9001",
  title: "Navy fabric shipment delayed by a week",
  createdAt: "2026-10-24T08:00:00.000Z",
  phrasedBy: "rules",
  questions: [
    { key: "purchase_order_missing", field: "purchaseOrder", subject: null, text: "Which purchase order does this message refer to?", why: "Needed to match the order." },
    { key: "quantity_missing", field: "quantity", subject: null, text: "What quantity is affected, and in which unit?", why: "Needed for the shortage." },
    { key: "delay_unconfirmed", field: "confirmation", subject: null, text: "Has the supplier confirmed this delay?", why: "Tentative wording." },
  ],
  message: {
    source: { kind: "provider", name: "Gmail", logo: "/integrations/gmail.svg" },
    kind: "Supplier email",
    label: "Navy fabric shipment delayed by a week",
    receivedAt: "2026-10-24T07:59:00.000Z",
    excerpt: "Hi, the navy fabric will be late by about a week.",
  },
  dismissable: true,
  suggestion: null,
};
const CASE: InformationRequestView = {
  ...HELD,
  id: "IR-ba9876543210",
  caseId: "INV-3001",
  signalId: null,
  title: "PO-99999 delayed four days",
  phrasedBy: "openai",
  message: null,
  dismissable: false,
  questions: [{ key: "purchase_order_not_found", field: "purchaseOrder", subject: "PO-99999", text: "We could not find PO-99999. What is the right number?", why: "Not in records." }],
};

describe("InformationRequests", () => {
  it("shows the received message and the questions, with dismissal only for held messages", async () => {
    const { container } = render(<InformationRequests requests={[HELD, CASE]} role="reviewer" persisted />);
    const list = screen.getByRole("list", { name: "Information requests" });
    const items = within(list).getAllByRole("listitem").filter((li) => li.parentElement === list);
    expect(items).toHaveLength(2);
    const held = within(items[0]!);
    expect(held.getByText("Hi, the navy fabric will be late by about a week.")).toBeInTheDocument();
    expect(held.getByText("Gmail")).toBeInTheDocument();
    expect(held.getByRole("button", { name: "Not supply-related" })).toBeInTheDocument();
    expect(held.queryByText(/Worded by/)).toBeNull();
    expect(held.queryByText(/Asked /)).toBeNull();
    const kase = within(items[1]!);
    expect(kase.getByRole("link", { name: "Open investigation" })).toHaveAttribute("href", "/investigations/INV-3001");
    expect(kase.queryByRole("button", { name: "Not supply-related" })).toBeNull();
    expect(kase.queryByText(/Worded by/)).toBeNull();
    expect(items[0]!.querySelector("article")).toHaveAttribute("id", HELD.id);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("asks one field per question in the answer form", () => {
    render(<InformationRequests requests={[HELD]} role="procurement" persisted />);
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));
    const dialog = screen.getByRole("dialog", { name: "Help us understand this message" });
    expect(within(dialog).getByLabelText(/Which purchase order does this message refer to\?/)).toHaveAttribute("name", "purchaseOrder");
    expect(within(dialog).getByLabelText(/What quantity is affected, and in which unit\?/)).toHaveAttribute("type", "number");
    expect(within(dialog).getByRole("group", { name: /Has the supplier confirmed this delay\?/ })).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Supplier name/)).toBeNull();
    expect(within(dialog).getByText(/not as verified fact/)).toBeInTheDocument();
  });

  it("asks what happened in a text box for an email the rules could not place", () => {
    const unclear: InformationRequestView = {
      ...HELD,
      questions: [{ key: "relevance_unclear", field: "note", subject: null, text: "We could not tell what problem this message reports. What happened?", why: "No problem recognized." }],
    };
    render(<InformationRequests requests={[unclear]} role="reviewer" persisted />);
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));
    const dialog = screen.getByRole("dialog", { name: "Help us understand this message" });
    expect(within(dialog).getByLabelText(/What happened\?/).tagName).toBe("TEXTAREA");
    expect(within(dialog).queryByLabelText(/Anything else/)).toBeNull();
  });

  it("offers AI-read details with their quotes and fills them in only when the person chooses to", () => {
    const suggested: InformationRequestView = {
      ...HELD,
      suggestion: {
        by: "OpenAI (gpt-4.1-mini)",
        purchaseOrder: "PO-77410",
        material: null,
        quantity: { value: 1200, unit: "yd" },
        delayDays: 7,
        quotes: [
          { label: "Purchase order", value: "PO-77410", quote: "order PO-77410" },
          { label: "Quantity", value: "1200", quote: "1200 yards" },
        ],
      },
    };
    render(<InformationRequests requests={[suggested]} role="reviewer" persisted />);
    expect(screen.queryByText(/AI read:/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));
    const dialog = screen.getByRole("dialog", { name: "Help us understand this message" });
    expect(within(dialog).getByText(/from “order PO-77410”/)).toBeInTheDocument();
    const po = () => within(dialog).getByLabelText(/Which purchase order/) as HTMLInputElement;
    expect(po().value).toBe("");
    fireEvent.click(within(dialog).getByRole("button", { name: "Fill in these details" }));
    expect(po().value).toBe("PO-77410");
    expect((within(dialog).getByLabelText(/What quantity is affected/) as HTMLInputElement).value).toBe("1200");
    expect((within(dialog).getByRole("combobox", { name: "Unit" }) as HTMLSelectElement).value).toBe("yd");
  });

  it("renders nothing without requests and hides answering for fixture data", () => {
    const { container } = render(<InformationRequests requests={[]} role="manager" persisted />);
    expect(container).toBeEmptyDOMElement();
    render(<InformationRequests requests={[HELD]} role="manager" persisted={false} />);
    expect(screen.queryByRole("button", { name: "Answer" })).toBeNull();
    expect(screen.getByText("Fixture records cannot be answered.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Not supply-related" })).toBeNull();
  });
});
