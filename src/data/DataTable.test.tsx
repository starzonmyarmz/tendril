import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";
import { DataTable } from "./DataTable";
import { describeRows } from "./schema";

const show = (rows: object[]) => render(<DataTable data={describeRows("rows.json", rows)!} />);
const cells = (row: HTMLElement) => within(row).getAllByRole("cell").map((c) => c.textContent);

describe("DataTable", () => {
  test("heads each column with its name, kind and range", () => {
    show([{ high: -0.4, sky: "clear" }, { high: 35, sky: "rain" }, { high: 4, sky: "rain" }]);
    const high = screen.getByRole("columnheader", { name: /^high/ });
    expect(high).toHaveTextContent("number");
    expect(high).toHaveTextContent("-0.4 to 35");
    const sky = screen.getByRole("columnheader", { name: /^sky/ });
    expect(sky).toHaveTextContent("category");
    expect(sky).toHaveTextContent("rain (2), clear (1)");
  });

  test("numbers the rows from 0 and shows values as they are", () => {
    show([{ n: 1234.56789, tags: ["a", "b"], none: null }, { n: 2, tags: [], none: null }]);
    expect(cells(screen.getByRole("row", { name: /^0 / }))).toEqual(["1234.56789", '["a","b"]', ""]);
    expect(screen.getByRole("rowheader", { name: "1" })).toBeInTheDocument();
  });

  test("draws the rest of a long file as it's scrolled", () => {
    show(Array.from({ length: 450 }, (_, i) => ({ i })));
    const rows = () => screen.getAllByRole("rowheader").length;
    expect(rows()).toBe(200);
    const region = screen.getByRole("region", { name: "Data" });
    fireEvent.scroll(region);
    expect(rows()).toBe(400);
    fireEvent.scroll(region);
    fireEvent.scroll(region);
    expect(rows()).toBe(450);
  });

  test("starts on the first row, and picks another by clicking it or with the arrow keys", async () => {
    show([{ n: 5 }, { n: 6 }, { n: 7 }]);
    const picked = () => screen.getByRole("button", { pressed: true });
    expect(picked()).toHaveTextContent("0");
    await userEvent.click(screen.getByRole("cell", { name: "6" }));
    expect(picked()).toHaveTextContent("1");
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(picked()).toHaveTextContent("2");
    expect(picked()).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}");
    expect(picked()).toHaveTextContent("1");
  });

  test("only the picked row is a tab stop", () => {
    show([{ n: 5 }, { n: 6 }]);
    expect(screen.getAllByRole("button").map((b) => b.tabIndex)).toEqual([0, -1]);
  });
});
