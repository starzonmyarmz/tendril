import { describe, expect, test } from "vitest";
import { placeCard } from "./placement";

const area = { left: 0, top: 0, width: 1000, height: 800 };
const card = { width: 300, height: 200 };

describe("placeCard", () => {
  test("prefers the bottom-right corner when nothing is in the way", () => {
    expect(placeCard([area], card, 16, [])).toEqual({ left: 684, top: 584, width: 300 });
  });

  test("moves away from a block the step is about", () => {
    const lit = { box: { left: 700, top: 600, width: 100, height: 40 }, weight: 20 };
    expect(placeCard([area], card, 16, [lit])).toEqual({ left: 16, top: 584, width: 300 });
  });

  test("picks the corner that covers the least weighted area", () => {
    const bottom = { box: { left: 0, top: 500, width: 1000, height: 300 }, weight: 8 };
    expect(placeCard([area], card, 16, [bottom])).toEqual({ left: 684, top: 16, width: 300 });
  });

  test("stays where it is unless another corner is clearly better", () => {
    const current = { left: 684, top: 16, width: 300 };
    expect(placeCard([area], card, 16, [], current)).toEqual(current);
  });

  test("narrows to fit a smaller area and skips areas it can't fit", () => {
    const panel = { left: 1100, top: 0, width: 280, height: 800 };
    const tiny = { left: 0, top: 0, width: 280, height: 100 };
    expect(placeCard([tiny, panel], card, 16, [])).toEqual({ left: 1116, top: 542, width: 248 });
  });

  test("narrows a little when that clears the blocks", () => {
    const narrow = { left: 0, top: 0, width: 600, height: 800 };
    const stacks = [
      { box: { left: 20, top: 0, width: 300, height: 400 }, weight: 2 },
      { box: { left: 20, top: 420, width: 300, height: 380 }, weight: 2 },
    ];
    expect(placeCard([narrow], card, 16, stacks)).toEqual({ left: 344, top: 534, width: 240 });
  });

  test("returns null when there's nowhere to put it", () => {
    expect(placeCard([], card, 16, [])).toBeNull();
  });
});
