import { describe, expect, test } from "vitest";
import { nearestGap, nearestSlot, type Box, type Gap } from "./dropTargets";

const REACH = 28;

const box = (left: number, top: number, width: number, height: number): Box => ({ left, top, right: left + width, bottom: top + height });
const at = (b: Box) => ({ x: b.left + 5, y: b.top + 5 });

describe("nearestGap", () => {
  const stack = box(0, 0, 200, 260);
  const gaps: (Gap & { name: string })[] = [
    { name: "top", x: 0, y: 0, stack, above: true },
    { name: "after first", x: 0, y: 40, stack },
    { name: "inside repeat", x: 20, y: 80, stack },
    { name: "end of repeat", x: 20, y: 240, stack },
    { name: "after repeat", x: 0, y: 260, stack },
  ];
  const gapAt = (dragged: Box, pointer = at(dragged)) => nearestGap(gaps, dragged, pointer, REACH)?.name ?? null;

  test("picks the gap nearest the dragged block's top edge", () => {
    expect(gapAt(box(10, 44, 100, 34))).toBe("after first");
    expect(gapAt(box(10, 77, 100, 34))).toBe("inside repeat");
  });

  test("anywhere over the stack has a gap, however far off its left edge or between gaps", () => {
    expect(gapAt(box(180, 44, 100, 34))).toBe("after first");
    expect(gapAt(box(10, 150, 100, 34))).toBe("inside repeat");
    expect(gapAt(box(10, 190, 100, 34))).toBe("end of repeat");
  });

  test("a block held by its right side counts as over the stack the pointer is on", () => {
    const dragged = box(-150, 44, 200, 34);
    expect(gapAt(dragged, { x: 20, y: 55 })).toBe("after first");
    expect(gapAt(dragged, { x: -140, y: 55 })).toBeNull();
  });

  test("further right goes inside, further left goes after", () => {
    expect(gapAt(box(60, 249, 100, 34))).toBe("end of repeat");
    expect(gapAt(box(0, 249, 100, 34))).toBe("after repeat");
  });

  test("a block's bottom edge can meet the top of a stack", () => {
    expect(gapAt(box(0, -110, 100, 100))).toBe("top");
    expect(gapAt(box(0, 270, 100, 34))).toBe("after repeat");
  });

  test("nothing is near a block away from the stack", () => {
    expect(gapAt(box(0, 300, 100, 34))).toBeNull();
    expect(gapAt(box(240, 44, 100, 34))).toBeNull();
    expect(nearestGap([], box(0, 0, 10, 10), { x: 0, y: 0 }, REACH)).toBeNull();
  });
});

describe("nearestSlot", () => {
  const slots = [
    { name: "outer", box: box(0, 0, 200, 40) },
    { name: "inner", box: box(60, 5, 40, 30) },
    { name: "other", box: box(220, 0, 40, 40) },
  ];
  const slotAt = (dragged: Box, pointer = at(dragged)) => nearestSlot(slots, dragged, pointer, REACH)?.name ?? null;

  test("picks the innermost input under the pointer", () => {
    expect(slotAt(box(-20, 0, 120, 34), { x: 80, y: 20 })).toBe("inner");
    expect(slotAt(box(-20, 0, 120, 34), { x: 20, y: 20 })).toBe("outer");
  });

  test("the pointer wins over the block's corner", () => {
    expect(slotAt(box(150, 5, 100, 34), { x: 240, y: 20 })).toBe("other");
  });

  test("without one under the pointer, the input near the block's corner takes it", () => {
    expect(slotAt(box(65, 10, 100, 80), { x: 90, y: 80 })).toBe("inner");
    expect(slotAt(box(270, 10, 100, 34), { x: 320, y: 20 })).toBe("other");
  });

  test("nothing is near a block away from every input", () => {
    expect(slotAt(box(300, 100, 100, 34))).toBeNull();
  });
});
