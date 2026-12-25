import type { ColumnDef } from "@tanstack/react-table";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DataTable } from "./data-table";

type Row = { id: string; title: string; status: string };

const rows: Row[] = [{ id: "INV-1", title: "Navy fabric delay", status: "Needs review" }];

function columns(onOpen: (id: string) => void): ColumnDef<Row, unknown>[] {
  return [
    {
      id: "title",
      header: "Investigation",
      cell: ({ row }) => (
        <a
          href={`/investigations/${row.original.id}`}
          onClick={(e) => {
            e.preventDefault();
            onOpen(row.original.id);
          }}
        >
          {row.original.title}
        </a>
      ),
    },
    { id: "status", header: "Status", cell: ({ row }) => <span>{row.original.status}</span> },
  ];
}

describe("DataTable clickable rows", () => {
  it("follows the row's link when any cell is clicked", async () => {
    const onOpen = vi.fn();
    render(<DataTable data={rows} columns={columns(onOpen)} caption="Investigations" clickableRows />);
    await userEvent.setup().click(screen.getByText("Needs review"));
    expect(onOpen).toHaveBeenCalledExactlyOnceWith("INV-1");
  });

  it("does not follow the link twice when the link itself is clicked", async () => {
    const onOpen = vi.fn();
    render(<DataTable data={rows} columns={columns(onOpen)} caption="Investigations" clickableRows />);
    await userEvent.setup().click(screen.getByRole("link", { name: "Navy fabric delay" }));
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("leaves rows inert unless enabled", async () => {
    const onOpen = vi.fn();
    render(<DataTable data={rows} columns={columns(onOpen)} caption="Investigations" />);
    await userEvent.setup().click(screen.getByText("Needs review"));
    expect(onOpen).not.toHaveBeenCalled();
  });
});
