import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AskAiLauncher } from "./ask-ai-launcher";

const push = vi.fn();
let pathname = "/overview";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => pathname }));

describe("AskAiLauncher", () => {
  beforeEach(() => {
    push.mockReset();
    pathname = "/overview";
  });

  it("floats an Ask AI button that opens a panel and sends the question to Ask AI", () => {
    render(<AskAiLauncher />);
    fireEvent.click(screen.getByRole("button", { name: "Ask AI" }));
    expect(screen.getByRole("dialog", { name: "Ask AI" })).toBeInTheDocument();
    const input = screen.getByRole("textbox", { name: "Question" });
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    fireEvent.change(input, { target: { value: "Which POs are late?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(push).toHaveBeenCalledWith("/assistant?q=Which%20POs%20are%20late%3F");
  });

  it("asks a quick question in one click", () => {
    render(<AskAiLauncher />);
    fireEvent.click(screen.getByRole("button", { name: "Ask AI" }));
    fireEvent.click(screen.getByRole("button", { name: "Which cases are waiting for review?" }));
    expect(push).toHaveBeenCalledWith(`/assistant?q=${encodeURIComponent("Which cases are waiting for review?")}`);
  });

  it("opens with Cmd+K and is hidden on the Ask AI page itself", () => {
    const { unmount } = render(<AskAiLauncher />);
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(screen.getByRole("dialog", { name: "Ask AI" })).toBeInTheDocument();
    unmount();
    pathname = "/assistant";
    render(<AskAiLauncher />);
    expect(screen.queryByRole("button", { name: "Ask AI" })).toBeNull();
  });
});
