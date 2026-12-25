import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AccountMenu, initials } from "./account-menu";

vi.mock("@/app/login/actions", () => ({ logout: vi.fn() }));
vi.mock("next-themes", () => ({ useTheme: () => ({ theme: "light", setTheme: vi.fn() }) }));

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

const IDENTITY = { displayName: "Rina Das", email: "rina@example.com", roleLabel: "Manager", organizationName: "Delta Garments" };

function open() {
  render(
    <SidebarProvider>
      <AccountMenu identity={IDENTITY} />
    </SidebarProvider>,
  );
  const trigger = screen.getByRole("button", { name: "Account menu" });
  fireEvent.keyDown(trigger, { key: "ArrowDown" });
}

describe("AccountMenu", () => {
  it("shows who is signed in on the sidebar card", () => {
    render(
      <SidebarProvider>
        <AccountMenu identity={IDENTITY} />
      </SidebarProvider>,
    );
    expect(screen.getByRole("button", { name: "Account menu" })).toHaveTextContent("Rina Das");
    expect(screen.getByRole("button", { name: "Account menu" })).toHaveTextContent("Delta Garments");
  });

  it("opens the organization, settings, theme and sign-out menu", async () => {
    open();
    const menu = await screen.findByRole("menu");
    expect(menu).toHaveTextContent("rina@example.com");
    expect(screen.getByRole("menuitem", { name: /Delta Garments.*Manager/ })).toHaveAttribute("href", "/settings");
    expect(screen.getByRole("menuitem", { name: "Team members" })).toHaveAttribute("href", "/settings#team");
    expect(screen.getByRole("menuitem", { name: "API keys" })).toHaveAttribute("href", "/settings#api-keys");
    expect(screen.getByRole("menuitem", { name: /Theme/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it("makes initials from one or more names", () => {
    expect(initials("Rina Das")).toBe("RD");
    expect(initials("rina")).toBe("RI");
  });
});
