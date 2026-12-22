import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { axeViolations } from "@/test/axe";
import { HomePage } from "./home-page";

describe("HomePage", () => {
  it("renders the hero and every section heading", () => {
    render(<HomePage />);
    expect(screen.getByRole("heading", { level: 1, name: /investigate disruptions before they stop the line/i })).toBeInTheDocument();
    for (const name of [
      /connects to the systems your factory already runs/i,
      /the investigation layer on top of your operations/i,
      /let ai prepare the investigation/i,
      /built for operations, trusted by planners/i,
      /secure by default/i,
      /getting started is easy/i,
    ]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
  });

  it("sends workspace CTAs through sign-in to the Overview", () => {
    render(<HomePage />);
    const ctas = screen.getAllByRole("link", { name: "Open workspace" });
    expect(ctas.length).toBeGreaterThan(0);
    for (const cta of ctas) expect(cta).toHaveAttribute("href", "/login?next=/overview");
  });

  it("labels the example as synthetic and keeps the shortage provisional", () => {
    render(<HomePage />);
    expect(screen.getAllByText(/synthetic/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/5,500 m \(provisional\)/)).toBeInTheDocument();
  });

  it("keeps icon-only claim states named for assistive tech", () => {
    const { container } = render(<HomePage />);
    const icons = container.querySelectorAll("[data-claim-state]");
    expect(icons.length).toBeGreaterThan(0);
    for (const icon of icons) {
      expect(icon.getAttribute("title")).toMatch(/^(Verified|Reported|Conflicted|Unknown|Stale):/);
      expect(icon.querySelector(".sr-only")?.textContent).toBeTruthy();
    }
  });

  it("makes no investor, backing or certification claims", () => {
    const { container } = render(<HomePage />);
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/investor|backed by|\bSOC\b|ISO 27001|trusted by \d/i);
  });

  it("exposes primary and footer navigation with in-page anchors", () => {
    render(<HomePage />);
    const primary = screen.getByRole("navigation", { name: "Primary" });
    expect(within(primary).getByRole("link", { name: "How it works" })).toHaveAttribute("href", "#how");
    expect(screen.getByRole("navigation", { name: "Footer" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
  });

  it("has no axe violations", async () => {
    const { container } = render(<HomePage />);
    expect(await axeViolations(container)).toEqual([]);
  });
});
