import { beforeAll, describe, expect, test, vi } from "vitest";
import { block, buildWorkspaceJson, EXAMPLE_PROGRAMS } from "../programs";
import { ensureBlocks } from "../registry";
import { Workspace, canConnect, type Block, type BlockState } from "./model";
import { listInput } from "./spec";

beforeAll(() => ensureBlocks());

const withId = (id: string, state: BlockState): BlockState => ({ ...state, id });
const circle = (id: string) => withId(id, block("shape_circle", {}, { X: 0, Y: 0, SIZE: 1 }));
const num = (id: string, n: number) => withId(id, block("math_number", { NUM: n }));

function load(...tops: BlockState[]) {
  const ws = new Workspace();
  for (const t of tops) ws.append(t);
  return ws;
}

const at = (ws: Workspace, id: string): Block => {
  const b = ws.getBlockById(id);
  if (!b) throw new Error(`no block ${id}`);
  return b;
};

const realIds = (ws: Workspace) => ws.getAllBlocks().filter((b) => !b.shadow).map((b) => b.id);

const stackIds = (b: Block | null) => {
  const out: string[] = [];
  for (let c = b; c; c = c.next) out.push(c.id);
  return out;
};

describe("loading over a program", () => {
  test("a block in both stays the same object, with only what the new program says", () => {
    const ws = load({ ...circle("a"), icons: { comment: { text: "hello" } }, next: { block: circle("b") } });
    const a = at(ws, "a");
    ws.load({ blocks: { blocks: [circle("b"), { ...circle("a"), x: 5, y: 6 }] } });
    expect(at(ws, "a")).toBe(a);
    expect(a).toMatchObject({ comment: null, next: null, parent: null, x: 5, y: 6 });
    expect(ws.getTopBlocks().map((b) => b.id)).toEqual(["b", "a"]);
    expect(at(ws, "b").parent).toBeNull();
  });

  test("a block of another type gets a new object, even with the same id", () => {
    const ws = load(circle("a"));
    const a = at(ws, "a");
    ws.load({ blocks: { blocks: [num("a", 3)] } });
    expect(at(ws, "a")).not.toBe(a);
    expect(at(ws, "a").type).toBe("math_number");
  });

  test("branches added to an if block don't outlive a load that lacks them", () => {
    const ws = load(withId("if", block("controls_if")));
    const before = ws.save();
    ws.setExtra(at(ws, "if"), { elseIfCount: 1, hasElse: true });
    ws.load(before);
    expect(ws.save()).toEqual(before);
    expect(at(ws, "if").slots.has("ELSE")).toBe(false);
  });

  test("a program that repeats an id gets a separate block for each", () => {
    const ws = load(circle("a"));
    ws.load({ blocks: { blocks: [circle("a"), circle("a")] } });
    expect(new Set(ws.getTopBlocks()).size).toBe(2);
  });
});

describe("canConnect", () => {
  const make = (type: string) => new Workspace().newBlock(type);

  test("value blocks fit inputs whose check includes their type", () => {
    expect(canConnect(make("math_number"), { kind: "value", check: ["Number"] })).toBe(true);
    expect(canConnect(make("math_number"), { kind: "value", check: ["Number", "String"] })).toBe(true);
    expect(canConnect(make("color_value"), { kind: "value", check: ["Color", "String"] })).toBe(true);
  });

  test("value blocks don't fit inputs that check for another type", () => {
    expect(canConnect(make("logic_boolean"), { kind: "value", check: ["Number"] })).toBe(false);
    expect(canConnect(make("math_number"), { kind: "value", check: ["Color", "String"] })).toBe(false);
  });

  test("a block with an untyped output fits any input, and an untyped input takes any value block", () => {
    expect(canConnect(make("variables_get"), { kind: "value", check: ["Number"] })).toBe(true);
    expect(canConnect(make("math_number"), { kind: "value", check: null })).toBe(true);
  });

  test("statement blocks don't fit value inputs", () => {
    expect(canConnect(make("shape_circle"), { kind: "value", check: null })).toBe(false);
  });

  test("only blocks with a previous connection fit statement inputs and next connections", () => {
    expect(canConnect(make("shape_circle"), { kind: "statement" })).toBe(true);
    expect(canConnect(make("shape_circle"), { kind: "next" })).toBe(true);
    expect(canConnect(make("canvas_draw"), { kind: "statement" })).toBe(false);
    expect(canConnect(make("math_number"), { kind: "next" })).toBe(false);
  });
});

describe("loading and saving", () => {
  test("saving what was loaded gives back the same state", () => {
    const first = new Workspace();
    first.load(EXAMPLE_PROGRAMS["block-dot-grid"]());
    const saved = first.save();
    const second = new Workspace();
    second.load(saved);
    expect(second.save()).toEqual(saved);
  });

  test("keeps block ids, rounded coordinates and comments", () => {
    const ws = new Workspace();
    ws.append({ ...circle("c1"), x: 10.6, y: 3.2, icons: { comment: { text: "hello" } } });
    const [saved] = ws.save().blocks!.blocks!;
    expect(saved).toMatchObject({ type: "shape_circle", id: "c1", x: 11, y: 3, icons: { comment: { text: "hello", pinned: false } } });
    expect(at(ws, "c1").getCommentText()).toBe("hello");
  });

  test("saves a shadow and the block covering it under the same input", () => {
    const ws = load(withId("s1", block("shape_circle", {}, { X: 5, Y: 0, SIZE: 1 })));
    ws.attachInput(at(ws, "s1"), "X", ws.newBlock("math_number", "n1"));
    const x = ws.save().blocks!.blocks![0].inputs!.X;
    expect(x.shadow).toMatchObject({ type: "math_number", fields: { NUM: 5 } });
    expect(x.block).toMatchObject({ type: "math_number", id: "n1" });
  });

  test("saves only the variables some block uses, with ids that load back to the same names", () => {
    const ws = new Workspace();
    ws.load({ blocks: { blocks: [block("variables_set", { VAR: "used" }, { VALUE: 1 })] } });
    ws.ensureVariable("unused");
    const saved = ws.save();
    expect(saved.variables?.map((v) => v.name)).toEqual(["used"]);

    const again = new Workspace();
    again.load(saved);
    expect(again.variables).toEqual(["used"]);
    expect(again.usedVariables()).toEqual(["used"]);
  });

  test("leaves out the variables list when no variable is used", () => {
    expect(load(circle("c")).save()).not.toHaveProperty("variables");
  });

  test("resolves variable fields given by id through the saved variables list", () => {
    const ws = new Workspace();
    ws.load({
      variables: [{ name: "speed", id: "v-1" }],
      blocks: { blocks: [{ type: "variables_set", id: "a", fields: { VAR: { id: "v-1" } } }] },
    });
    expect(at(ws, "a").getFieldValue("VAR")).toBe("speed");
  });

  test("replaces what was there before", () => {
    const ws = load(circle("old"));
    ws.load({ blocks: { blocks: [circle("new")] } });
    expect(ws.getBlockById("old")).toBeNull();
    expect(realIds(ws)).toEqual(["new"]);
  });

  test("validates saved field values and keeps the default for ones a field rejects", () => {
    const ws = load(
      withId("n", block("math_number", { NUM: "1,000" })),
      withId("d", block("math_arithmetic", { OP: "NOPE" })),
      withId("c", block("color_value", { COLOR: "F0A" })),
    );
    expect(at(ws, "n").getFieldValue("NUM")).toBe(1000);
    expect(at(ws, "d").getFieldValue("OP")).toBe("ADD");
    expect(at(ws, "c").getFieldValue("COLOR")).toBe("#ff00aa");
  });

  test("ignores saved fields the block doesn't have", () => {
    const ws = load(withId("n", block("math_number", { BOGUS: 1 })));
    expect(at(ws, "n").fields).toEqual({ NUM: 0 });
  });

  test("gives a block a new id when its saved id is already taken", () => {
    const ws = load(circle("same"), circle("same"));
    const ids = ws.getTopBlocks().map((b) => b.id);
    expect(new Set(ids).size).toBe(2);
    expect(ids).toContain("same");
  });

  test("throws on unknown block types", () => {
    expect(() => new Workspace().append({ type: "no_such_block" })).toThrow('Unknown block type "no_such_block"');
  });

  test("refuses a block that doesn't fit its input and leaves nothing behind", () => {
    const ws = load(circle("keep"));
    const bad = withId("bad", block("math_arithmetic", {}, { A: block("shape_circle") }));
    expect(() => ws.append(bad)).toThrow(/can't go in input "A"/);
    expect(ws.getTopBlocks().map((b) => b.id)).toEqual(["keep"]);
    expect(ws.getBlockById("bad")).toBeNull();
  });

  test("refuses a value block placed after a statement", () => {
    const state: BlockState = { ...circle("c"), next: { block: num("n", 1) } };
    expect(() => new Workspace().append(state)).toThrow(/can't follow/);
  });

  test("restores extraState so inputs of an if block with else-ifs load", () => {
    const state: BlockState = {
      type: "controls_if",
      id: "if",
      extraState: { elseIfCount: 1, hasElse: true },
      inputs: { IF1: { block: { type: "logic_boolean", id: "cond" } }, ELSE: { block: circle("e") } },
    };
    const ws = load(state);
    const iff = at(ws, "if");
    expect(iff.inputParts().map((p) => p.name)).toEqual(["IF0", "DO0", "IF1", "DO1", "ELSE"]);
    expect(iff.getInputTargetBlock("IF1")?.id).toBe("cond");
    expect(iff.getInputTargetBlock("ELSE")?.id).toBe("e");
    expect(ws.save().blocks!.blocks![0].extraState).toEqual({ elseIfCount: 1, hasElse: true });
  });
});

describe("a block whose inputs are a list", () => {
  const pick = (...values: number[]) => withId("p", block("random_pick", {}, Object.fromEntries(values.map((v, i) => [listInput(i), v]))));
  const names = (b: Block) => b.inputParts().map((p) => p.name);
  const values = (b: Block) => names(b).map((n) => b.getInputTargetBlock(n)?.getFieldValue("NUM"));

  test("holds any number of values, and one empty input after them", () => {
    expect(values(at(load(pick()), "p"))).toEqual([undefined]);
    const many = Array.from({ length: 30 }, (_, i) => i);
    const p = at(load(pick(...many)), "p");
    expect(values(p)).toEqual([...many, undefined]);
    expect(names(p).slice(24, 29)).toEqual(["Y", "Z", "AA", "AB", "AC"]);
  });

  test("filling the empty input adds another", () => {
    const ws = load(pick(0, 90), num("n", 45));
    ws.attachInput(at(ws, "p"), "C", at(ws, "n"));
    expect(values(at(ws, "p"))).toEqual([0, 90, 45, undefined]);
  });

  test("taking a value out closes the gap, and undo puts it back", () => {
    const ws = load(pick(0, 45, 90));
    const p = at(ws, "p");
    const taken = p.getInputTargetBlock("B")!;
    expect(taken.movable).toBe(true);
    ws.transact(() => ws.detach(taken));
    expect(values(p)).toEqual([0, 90, undefined]);
    expect(p.getInputTargetBlock("B")).toMatchObject({ parent: p, parentInput: "B" });
    expect(taken).toMatchObject({ shadow: false, parent: null });
    expect(ws.getTopBlocks()).toContain(taken);
    ws.undo();
    expect(values(at(ws, "p"))).toEqual([0, 45, 90, undefined]);
    expect(ws.getTopBlocks()).toHaveLength(1);
  });

  test("a value moved to the empty input of its own list goes last", () => {
    const ws = load(withId("p", block("random_pick", {}, { A: num("a", 1), B: num("b", 2) })));
    ws.attachInput(at(ws, "p"), "C", at(ws, "a"));
    expect(values(at(ws, "p"))).toEqual([2, 1, undefined]);
    expect(ws.getTopBlocks()).toHaveLength(1);
  });

  test("a value moved onto another in its own list replaces that one", () => {
    const ws = load(withId("p", block("random_pick", {}, { A: num("a", 1), B: num("b", 2), C: num("c", 3) })));
    ws.attachInput(at(ws, "p"), "B", at(ws, "a"));
    expect(values(at(ws, "p"))).toEqual([1, 3, undefined]);
    expect(ws.getTopBlocks().map((b) => b.id)).toEqual(["p", "b"]);
  });

  test("a value dropped on a number replaces it, so taking it out closes the gap", () => {
    const ws = load(pick(10, 20), num("n", 45));
    ws.attachInput(at(ws, "p"), "A", at(ws, "n"));
    expect(values(at(ws, "p"))).toEqual([45, 20, undefined]);
    ws.detach(at(ws, "n"));
    expect(values(at(ws, "p"))).toEqual([20, undefined]);
  });

  test("a saved value over a number loads without the number", () => {
    const ws = load({ type: "random_pick", id: "p", inputs: { A: { shadow: num("under", 10), block: num("n", 45) } } });
    ws.detach(at(ws, "n"));
    expect(values(at(ws, "p"))).toEqual([undefined]);
    expect(ws.getBlockById("under")).toBeNull();
  });

  test("a saved list with gaps loads without them", () => {
    const saved = withId("p", block("random_pick", {}, { A: 0, C: 40, D: 90 }));
    expect(values(at(load(saved), "p"))).toEqual([0, 40, 90, undefined]);
  });

  test("saves its values and nothing about its length", () => {
    const ws = load(pick(0, 90));
    const saved = ws.toState(at(ws, "p"));
    expect(Object.keys(saved.inputs!)).toEqual(["A", "B"]);
    expect(saved.extraState).toBeUndefined();
  });
});

describe("value inputs", () => {
  test("a shadow fills an empty input until a block covers it", () => {
    const ws = load(withId("c", block("shape_circle", {}, { X: 5, Y: 0, SIZE: 1 })));
    const c = at(ws, "c");
    const shadow = c.getInputTargetBlock("X")!;
    expect(shadow.shadow).toBe(true);

    const n = ws.newBlock("math_number", "n");
    ws.attachInput(c, "X", n);
    expect(c.getInputTargetBlock("X")).toBe(n);
    expect(n.parent).toBe(c);
    expect(n.parentInput).toBe("X");

    ws.detach(n);
    expect(c.getInputTargetBlock("X")).toBe(shadow);
  });

  test("plugging a block into an input that isn't there leaves it where it was", () => {
    const ws = load(withId("c", block("shape_circle", {}, { X: num("n", 5) })));
    ws.attachInput(at(ws, "c"), "NOPE", at(ws, "n"));
    expect(at(ws, "n")).toMatchObject({ parent: at(ws, "c"), parentInput: "X" });
  });

  test("a shadow can't be moved or deleted", () => {
    const ws = load(circle("c"));
    const size = at(ws, "c").getInputTargetBlock("SIZE")!;
    expect(size.movable).toBe(false);
    ws.deleteBlock(size);
    expect(at(ws, "c").getInputTargetBlock("SIZE")).toBe(size);
  });

  test("plugging in a block replaces the one there and sets it loose beside the root", () => {
    const ws = load({ ...circle("c"), x: 100, y: 200 });
    const c = at(ws, "c");
    const a = ws.newBlock("math_number", "a");
    const b = ws.newBlock("math_number", "b");
    ws.attachInput(c, "SIZE", a);
    ws.attachInput(c, "SIZE", b);
    expect(c.getInputTargetBlock("SIZE")).toBe(b);
    expect(a.parent).toBeNull();
    expect(ws.getTopBlocks()).toContain(a);
    expect([a.x, a.y]).toEqual([120, 160]);
  });

  test("moving a block from one input to another leaves the first input empty", () => {
    const ws = load({ ...circle("c"), x: 0, y: 0 });
    const c = at(ws, "c");
    const n = ws.newBlock("math_number", "n");
    ws.attachInput(c, "X", n);
    ws.attachInput(c, "Y", n);
    expect(c.slots.get("X")!.block).toBeNull();
    expect(c.slots.get("Y")!.block).toBe(n);
    expect(ws.getTopBlocks()).not.toContain(n);
  });

  test("a plugged-in block isn't also listed as a top-level stack", () => {
    const ws = load(circle("c"));
    const n = ws.append(num("n", 1));
    expect(ws.getTopBlocks()).toContain(n);
    ws.attachInput(at(ws, "c"), "X", n);
    expect(ws.getTopBlocks()).not.toContain(n);
  });

  test("ignores inputs the block doesn't have", () => {
    const ws = load(circle("c"));
    const n = ws.append(num("n", 1));
    ws.attachInput(at(ws, "c"), "NOPE", n);
    expect(n.parent).toBeNull();
    expect(ws.getTopBlocks()).toContain(n);
  });
});

describe("statement inputs and next connections", () => {
  const stack = () =>
    load(block("canvas_draw", {}, { DO: [] }), { ...circle("a"), next: { block: { ...circle("b"), next: { block: circle("c") } } } });

  test("loads a stack in order, each block's parent being the one before it", () => {
    const ws = stack();
    expect(stackIds(at(ws, "a"))).toEqual(["a", "b", "c"]);
    expect(at(ws, "b").getPreviousBlock()).toBe(at(ws, "a"));
    expect(at(ws, "c").getRootBlock()).toBe(at(ws, "a"));
  });

  test("plugging a stack into an empty statement input", () => {
    const ws = stack();
    const hat = ws.getTopBlocks().find((b) => b.type === "canvas_draw")!;
    ws.attachInput(hat, "DO", at(ws, "a"));
    expect(hat.getInputTargetBlock("DO")).toBe(at(ws, "a"));
    expect(at(ws, "a").parentInput).toBe("DO");
    expect(at(ws, "a").getPreviousBlock()).toBeNull();
    expect(ws.getTopBlocks()).toEqual([hat]);
  });

  test("plugging a stack into a filled statement input puts the old blocks after it", () => {
    const ws = stack();
    const hat = ws.getTopBlocks().find((b) => b.type === "canvas_draw")!;
    ws.attachInput(hat, "DO", at(ws, "a"));
    const x = ws.append(withId("x", block("shape_circle")));
    ws.attachInput(hat, "DO", x);
    expect(stackIds(hat.getInputTargetBlock("DO"))).toEqual(["x", "a", "b", "c"]);
    expect(ws.getTopBlocks()).toEqual([hat]);
  });

  test("attachNext in the middle of a stack moves the rest to the end of the new stack", () => {
    const ws = stack();
    const x = ws.append(withId("x", block("shape_circle")));
    ws.attachNext(at(ws, "a"), x);
    expect(stackIds(at(ws, "a"))).toEqual(["a", "x", "b", "c"]);
  });

  test("attachNext takes a block out of its old stack, along with what followed it", () => {
    const ws = stack();
    const other = ws.append(withId("o", block("shape_circle")));
    ws.attachNext(other, at(ws, "b"));
    expect(stackIds(at(ws, "a"))).toEqual(["a"]);
    expect(stackIds(other)).toEqual(["o", "b", "c"]);
  });

  test("detach splits a stack and leaves the tail as its own top-level stack", () => {
    const ws = stack();
    ws.detach(at(ws, "b"));
    expect(stackIds(at(ws, "a"))).toEqual(["a"]);
    expect(stackIds(at(ws, "b"))).toEqual(["b", "c"]);
    expect(ws.getTopBlocks()).toContain(at(ws, "b"));
    expect(at(ws, "b").parent).toBeNull();
  });

  test("extract closes the gap and leaves the block alone", () => {
    const ws = stack();
    ws.extract(at(ws, "b"));
    expect(stackIds(at(ws, "a"))).toEqual(["a", "c"]);
    expect(at(ws, "c").parent).toBe(at(ws, "a"));
    expect(at(ws, "b").next).toBeNull();
    expect(ws.getTopBlocks()).toContain(at(ws, "b"));
  });

  test("extracting the first block of a stack makes the second the new top", () => {
    const ws = stack();
    ws.extract(at(ws, "a"));
    expect(ws.getTopBlocks()).toContain(at(ws, "b"));
    expect(stackIds(at(ws, "b"))).toEqual(["b", "c"]);
  });

  test("extracting the first block of a statement input keeps the rest in that input", () => {
    const ws = load(block("canvas_draw", {}, { DO: [block("shape_circle"), block("shape_square")] }));
    const hat = ws.getTopBlocks()[0];
    const first = hat.getInputTargetBlock("DO")!;
    const second = first.next!;
    ws.extract(first);
    expect(hat.getInputTargetBlock("DO")).toBe(second);
    expect(second.parentInput).toBe("DO");
  });

  describe("moveStep", () => {
    const nest = () =>
      load(
        withId(
          "hat",
          block("canvas_draw", {}, {
            DO: [circle("a"), withId("loop", block("transform_saved", {}, { DO: [circle("b")] })), circle("c")],
          }),
        ),
      );
    const outline = (b: Block | null): unknown[] => {
      const out: unknown[] = [];
      for (let c = b; c; c = c.next) out.push(c.type === "transform_saved" ? [c.id, outline(c.getInputTargetBlock("DO"))] : c.id);
      return out;
    };
    const drawn = (ws: Workspace) => outline(at(ws, "hat").getInputTargetBlock("DO"));
    const steps = (ws: Workspace, id: string, direction: "up" | "down") => {
      const seen: unknown[] = [];
      while (seen.length < 10 && ws.moveStep(at(ws, id), direction)) seen.push(drawn(ws));
      return seen;
    };

    test("down goes through every place to the end, in and out of blocks", () => {
      expect(steps(nest(), "a", "down")).toEqual([
        [["loop", ["a", "b"]], "c"],
        [["loop", ["b", "a"]], "c"],
        [["loop", ["b"]], "a", "c"],
        [["loop", ["b"]], "c", "a"],
      ]);
    });

    test("up goes through every place to the start, in and out of blocks", () => {
      expect(steps(nest(), "c", "up")).toEqual([
        ["a", ["loop", ["b", "c"]]],
        ["a", ["loop", ["c", "b"]]],
        ["a", "c", ["loop", ["b"]]],
        ["c", "a", ["loop", ["b"]]],
      ]);
    });

    test("a block takes what's inside it along, but not what follows", () => {
      const ws = nest();
      ws.moveStep(at(ws, "loop"), "down");
      expect(drawn(ws)).toEqual(["a", "c", ["loop", ["b"]]]);
    });

    test("an empty block can be moved into", () => {
      const ws = nest();
      ws.deleteBlock(at(ws, "b"));
      ws.moveStep(at(ws, "c"), "up");
      expect(drawn(ws)).toEqual(["a", ["loop", ["c"]]]);
    });

    test("goes between the branches of an if block", () => {
      const ws = load(withId("if", block("controls_if")));
      ws.setExtra(at(ws, "if"), { elseIfCount: 0, hasElse: true });
      ws.attachInput(at(ws, "if"), "DO0", ws.append(circle("a")));
      ws.moveStep(at(ws, "a"), "down");
      expect(at(ws, "if").getInputTargetBlock("ELSE")).toBe(at(ws, "a"));
      ws.moveStep(at(ws, "a"), "up");
      expect(at(ws, "if").getInputTargetBlock("DO0")).toBe(at(ws, "a"));
    });

    test("a loose stack stays in its place when its first block changes", () => {
      const ws = load({ ...circle("a"), x: 30, y: 50, next: { block: circle("b") } });
      ws.moveStep(at(ws, "b"), "up");
      expect(ws.getTopBlocks().map((b) => [stackIds(b), b.x, b.y])).toEqual([[["b", "a"], 30, 50]]);
      ws.moveStep(at(ws, "b"), "down");
      expect(ws.getTopBlocks().map((b) => [stackIds(b), b.x, b.y])).toEqual([[["a", "b"], 30, 50]]);
    });

    test("hats and values don't move", () => {
      const ws = load(withId("hat", block("canvas_draw", {}, { DO: [circle("a")] })), num("n", 1));
      for (const id of ["hat", "n"]) for (const d of ["up", "down"] as const) expect(ws.moveStep(at(ws, id), d)).toBe(false);
    });
  });

  test("getSurroundParent skips blocks the block merely follows", () => {
    const ws = load(block("canvas_draw", {}, { DO: [block("shape_circle"), block("shape_square")] }));
    const hat = ws.getTopBlocks()[0];
    const second = hat.getInputTargetBlock("DO")!.next!;
    expect(second.getSurroundParent()).toBe(hat);
    expect(hat.getSurroundParent()).toBeNull();
  });
});

describe("deleting blocks", () => {
  test("removes the block and everything plugged into it", () => {
    const ws = load(withId("c", block("shape_circle", {}, { X: block("math_arithmetic", {}, { A: 1, B: 2 }), Y: 0, SIZE: 1 })));
    const ids = ws.getAllBlocks().map((b) => b.id);
    expect(ids.length).toBeGreaterThan(4);
    ws.deleteBlock(at(ws, "c"));
    expect(ws.getTopBlocks()).toEqual([]);
    for (const id of ids) expect(ws.getBlockById(id)).toBeNull();
  });

  test("deleting a value block brings its shadow back", () => {
    const ws = load(withId("c", block("shape_circle", {}, { X: 5, Y: 0, SIZE: 1 })));
    const c = at(ws, "c");
    const n = ws.newBlock("math_number", "n");
    ws.attachInput(c, "X", n);
    ws.deleteBlock(n);
    expect(ws.getBlockById("n")).toBeNull();
    expect(c.getInputTargetBlock("X")?.shadow).toBe(true);
    expect(c.getInputTargetBlock("X")?.getFieldValue("NUM")).toBe(5);
  });

  test("forgets shadows hidden under a deleted block too", () => {
    const state = withId("c", block("shape_circle", {}, { X: 5, Y: 0, SIZE: 1 }));
    state.inputs!.X = { shadow: { ...state.inputs!.X.shadow!, id: "hidden" }, block: num("over", 1) };
    const ws = load(state);
    expect(ws.getBlockById("hidden")).not.toBeNull();
    ws.deleteBlock(at(ws, "c"));
    expect(ws.getBlockById("hidden")).toBeNull();
    expect(ws.getBlockById("over")).toBeNull();
  });

  test("never deletes a shadow block", () => {
    const ws = load(withId("c", block("shape_circle", {}, { X: 5, Y: 0, SIZE: 1 })));
    const shadow = at(ws, "c").getInputTargetBlock("X")!;
    ws.deleteBlock(shadow);
    expect(at(ws, "c").getInputTargetBlock("X")).toBe(shadow);
    expect(ws.getBlockById(shadow.id)).toBe(shadow);
  });

  test("deleting a block from the middle of a stack also deletes the blocks after it", () => {
    const ws = load({ ...circle("a"), next: { block: { ...circle("b"), next: { block: circle("c") } } } });
    ws.deleteBlock(at(ws, "b"));
    expect(realIds(ws)).toEqual(["a"]);
    expect(at(ws, "a").next).toBeNull();
  });

  test("deleting with heal keeps the blocks after it connected to the ones before", () => {
    const ws = load({ ...circle("a"), next: { block: { ...circle("b"), next: { block: circle("c") } } } });
    ws.deleteBlock(at(ws, "b"), true);
    expect(stackIds(at(ws, "a"))).toEqual(["a", "c"]);
    expect(ws.getBlockById("b")).toBeNull();
    expect(ws.getTopBlocks().map((b) => b.id)).toEqual(["a"]);
  });

  test("deleting the first block with heal keeps the rest as a top-level stack", () => {
    const ws = load({ ...circle("a"), x: 7, y: 9, next: { block: circle("b") } });
    ws.deleteBlock(at(ws, "a"), true);
    expect(ws.getTopBlocks().map((b) => b.id)).toEqual(["b"]);
    expect([at(ws, "b").x, at(ws, "b").y]).toEqual([7, 9]);
  });

  test("deleting a block inside a statement input empties the input", () => {
    const ws = load(block("canvas_draw", {}, { DO: [withId("only", block("shape_circle"))] }));
    const hat = ws.getTopBlocks()[0];
    ws.deleteBlock(at(ws, "only"));
    expect(hat.getInputTargetBlock("DO")).toBeNull();
    expect(ws.getTopBlocks()).toEqual([hat]);
  });
});

describe("field values", () => {
  test("setFieldValue validates and stores the normalized value", () => {
    const ws = load(num("n", 1), withId("col", block("color_value")));
    expect(at(ws, "n").setFieldValue("NUM", "2,500")).toBe(true);
    expect(at(ws, "n").getFieldValue("NUM")).toBe(2500);
    expect(at(ws, "col").setFieldValue("COLOR", "ABC")).toBe(true);
    expect(at(ws, "col").getFieldValue("COLOR")).toBe("#aabbcc");
  });

  test("setFieldValue rejects bad values and unknown fields without changing anything", () => {
    const ws = load(num("n", 3), withId("op", block("math_arithmetic")));
    expect(at(ws, "n").setFieldValue("NUM", "abc")).toBe(false);
    expect(at(ws, "n").setFieldValue("NOPE", 1)).toBe(false);
    expect(at(ws, "op").setFieldValue("OP", "SIDEWAYS")).toBe(false);
    expect(at(ws, "n").getFieldValue("NUM")).toBe(3);
    expect(at(ws, "op").getFieldValue("OP")).toBe("ADD");
  });

  test("setFieldValue clamps to the field's range", () => {
    const ws = load(withId("hat", block("canvas_setup", { W: 1080 })));
    at(ws, "hat").setFieldValue("W", 5);
    expect(at(ws, "hat").getFieldValue("W")).toBe(16);
    at(ws, "hat").setFieldValue("W", 99999);
    expect(at(ws, "hat").getFieldValue("W")).toBe(8000);
  });

  test("setting a variable field registers the variable", () => {
    const ws = load(withId("s", block("variables_set", { VAR: "a" })));
    expect(at(ws, "s").setFieldValue("VAR", " b ")).toBe(true);
    expect(at(ws, "s").getFieldValue("VAR")).toBe("b");
    expect(ws.variables).toContain("b");
    expect(at(ws, "s").setFieldValue("VAR", "  ")).toBe(false);
  });

  test("a rejected knob name keeps the old one", () => {
    const ws = load(withId("k", block("knob_number", { NAME: "dot size" })));
    expect(at(ws, "k").getFieldValue("NAME")).toBe("dotSize");
    expect(at(ws, "k").setFieldValue("NAME", "!!!")).toBe(false);
    expect(at(ws, "k").getFieldValue("NAME")).toBe("dotSize");
  });

  test("renameVariable changes every use and the variables list", () => {
    const ws = load(withId("s", block("variables_set", { VAR: "a" })), withId("g", block("variables_get", { VAR: "a" })));
    ws.renameVariable("a", " z ");
    expect(at(ws, "s").getFieldValue("VAR")).toBe("z");
    expect(at(ws, "g").getFieldValue("VAR")).toBe("z");
    expect(ws.variables).toEqual(["z"]);
  });

  test("renameVariable onto an existing name merges the two", () => {
    const ws = load(withId("s", block("variables_set", { VAR: "a" })), withId("t", block("variables_set", { VAR: "b" })));
    ws.renameVariable("a", "b");
    expect(at(ws, "s").getFieldValue("VAR")).toBe("b");
    expect(ws.variables).toEqual(["b"]);
  });

  test("renameVariable ignores blank and unchanged names", () => {
    const ws = load(withId("s", block("variables_set", { VAR: "a" })));
    const spy = vi.fn();
    ws.addChangeListener(spy);
    ws.renameVariable("a", "  ");
    ws.renameVariable("a", "a");
    expect(spy).not.toHaveBeenCalled();
  });

  test("usedVariables lists variables in the order their blocks appear", () => {
    const ws = load(block("variables_set", { VAR: "b" }), block("variables_set", { VAR: "a" }), block("variables_get", { VAR: "b" }));
    expect(ws.usedVariables()).toEqual(["b", "a"]);
  });
});

describe("events", () => {
  test("a change notifies listeners once, and removed listeners stay quiet", () => {
    const ws = load(num("n", 1));
    const spy = vi.fn();
    ws.addChangeListener(spy);
    at(ws, "n").setFieldValue("NUM", 2);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith({ isUiEvent: false });
    ws.removeChangeListener(spy);
    at(ws, "n").setFieldValue("NUM", 3);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test("setting a field to the value it already has is not a change", () => {
    const ws = load(num("n", 1));
    const spy = vi.fn();
    ws.addChangeListener(spy);
    expect(at(ws, "n").setFieldValue("NUM", 1)).toBe(true);
    expect(spy).not.toHaveBeenCalled();
  });

  test("a transaction notifies once at the end however many changes it holds", () => {
    const ws = load(circle("c"));
    const spy = vi.fn();
    ws.addChangeListener(spy);
    const before = ws.version;
    ws.transact(() => {
      ws.append(num("a", 1));
      ws.append(num("b", 2));
      ws.moveTo(at(ws, "c"), 5, 5);
      expect(spy).not.toHaveBeenCalled();
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(ws.version).toBeGreaterThan(before + 2);
  });

  test("a failing transaction still ends the batch", () => {
    const ws = load(circle("c"));
    const spy = vi.fn();
    ws.addChangeListener(spy);
    expect(() => ws.transact(() => ws.append({ type: "no_such_block" }))).toThrow();
    ws.moveTo(at(ws, "c"), 1, 1);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  test("loading emits one event, and appending a block does too", () => {
    const ws = new Workspace();
    const spy = vi.fn();
    ws.addChangeListener(spy);
    ws.load(EXAMPLE_PROGRAMS["block-dot-grid"]());
    expect(spy).toHaveBeenCalledTimes(1);
    ws.append(circle("c"));
    expect(spy).toHaveBeenCalledTimes(2);
  });

  test("UI events reach listeners without changing the version", () => {
    const ws = new Workspace();
    const spy = vi.fn();
    ws.addChangeListener(spy);
    ws.emit({ isUiEvent: true });
    expect(spy).toHaveBeenCalledWith({ isUiEvent: true });
    expect(ws.version).toBe(0);
  });

  test("onRender fires on every change until unsubscribed", () => {
    const ws = new Workspace();
    const spy = vi.fn();
    const off = ws.onRender(spy);
    ws.append(circle("c"));
    expect(spy).toHaveBeenCalledTimes(1);
    off();
    ws.append(circle("d"));
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe("undo", () => {
  test("undo and redo step through changes", () => {
    const ws = load(circle("c"));
    ws.clearUndo();
    expect(ws.canUndo()).toBe(false);
    ws.transact(() => ws.append(num("n", 1)));
    expect(ws.getBlockById("n")).not.toBeNull();
    expect(ws.canUndo()).toBe(true);

    ws.undo();
    expect(ws.getBlockById("n")).toBeNull();
    expect(ws.getBlockById("c")).not.toBeNull();
    expect(ws.canRedo()).toBe(true);

    ws.undo(true);
    expect(ws.getBlockById("n")).not.toBeNull();
    expect(ws.canRedo()).toBe(false);
  });

  test("a transaction that changes nothing leaves no undo step", () => {
    const ws = load(circle("c"));
    ws.clearUndo();
    ws.transact(() => {});
    expect(ws.canUndo()).toBe(false);
  });

  test("quick changes with the same merge key undo together", () => {
    const ws = load(num("n", 1));
    ws.clearUndo();
    ws.transact(() => at(ws, "n").setFieldValue("NUM", 2), "typing");
    ws.transact(() => at(ws, "n").setFieldValue("NUM", 3), "typing");
    ws.undo();
    expect(at(ws, "n").getFieldValue("NUM")).toBe(1);
    expect(ws.canUndo()).toBe(false);
  });

  test("changes without a merge key undo one at a time", () => {
    const ws = load(num("n", 1));
    ws.clearUndo();
    ws.transact(() => at(ws, "n").setFieldValue("NUM", 2));
    ws.transact(() => at(ws, "n").setFieldValue("NUM", 3));
    ws.undo();
    expect(at(ws, "n").getFieldValue("NUM")).toBe(2);
  });

  test("a new change clears the redo history", () => {
    const ws = load(num("n", 1));
    ws.clearUndo();
    ws.transact(() => at(ws, "n").setFieldValue("NUM", 2));
    ws.undo();
    ws.transact(() => at(ws, "n").setFieldValue("NUM", 5));
    expect(ws.canRedo()).toBe(false);
  });

  test("undo restores the code together with the blocks", () => {
    const ws = load(num("n", 1));
    ws.adoptSource("one");
    ws.clearUndo();
    ws.setSource("two", { blocks: { languageVersion: 0, blocks: [num("m", 2)] } });
    ws.setSource("two (");
    expect(ws.getBlockById("m")).not.toBeNull();

    ws.undo();
    expect(ws.source).toBe("two");
    ws.undo();
    expect(ws.source).toBe("one");
    expect(ws.getBlockById("n")).not.toBeNull();
    ws.undo(true);
    expect(ws.source).toBe("two");
    expect(ws.getBlockById("m")).not.toBeNull();
  });

  test("adopting code for the current blocks adds no undo step", () => {
    const ws = load(num("n", 1));
    ws.clearUndo();
    ws.transact(() => at(ws, "n").setFieldValue("NUM", 2));
    ws.adoptSource("NUM is 2");
    ws.undo();
    expect(ws.canUndo()).toBe(false);
    ws.undo(true);
    expect(ws.source).toBe("NUM is 2");
  });

  test("undo does nothing when there is nothing to undo", () => {
    const ws = load(circle("c"));
    ws.clearUndo();
    ws.undo();
    expect(ws.getBlockById("c")).not.toBeNull();
  });
});

describe("if blocks with changing inputs", () => {
  const ifState = (extra: Record<string, unknown>, inputs: BlockState["inputs"]): BlockState => ({
    type: "controls_if",
    id: "if",
    extraState: extra,
    x: 50,
    y: 60,
    inputs,
  });

  test("removing an else-if turns its blocks into loose stacks and drops its inputs", () => {
    const ws = load(ifState({ elseIfCount: 1 }, { IF1: { block: { type: "logic_boolean", id: "cond" } }, DO1: { block: circle("body") } }));
    const iff = at(ws, "if");
    ws.setExtra(iff, { elseIfCount: 0 });
    expect(iff.slots.has("IF1")).toBe(false);
    expect(iff.slots.has("DO1")).toBe(false);
    expect(at(ws, "cond").parent).toBeNull();
    expect(at(ws, "body").parent).toBeNull();
    expect(ws.getTopBlocks().map((b) => b.id)).toEqual(expect.arrayContaining(["if", "cond", "body"]));
    expect(at(ws, "body").x).toBeGreaterThan(iff.x);
  });

  test("adding an else creates an empty statement input", () => {
    const ws = load(ifState({}, {}));
    const iff = at(ws, "if");
    expect(iff.getInput("ELSE")).toBeNull();
    ws.setExtra(iff, { hasElse: true });
    expect(iff.getInput("ELSE")?.kind).toBe("statement");
    expect(iff.getInputTargetBlock("ELSE")).toBeNull();
  });

  test("keeps blocks in inputs that still exist", () => {
    const ws = load(ifState({ elseIfCount: 1 }, { IF0: { block: { type: "logic_boolean", id: "keep" } } }));
    ws.setExtra(at(ws, "if"), { elseIfCount: 2 });
    expect(at(ws, "if").getInputTargetBlock("IF0")).toBe(at(ws, "keep"));
  });
});

describe("tree queries", () => {
  test("getAllBlocks lists a block, what's plugged into it, then the blocks after it", () => {
    const ws = load({ ...circle("a"), next: { block: circle("b") } });
    expect(realIds(ws)).toEqual(["a", "b"]);
    expect(ws.getAllBlocks()).toHaveLength(8);
    expect(ws.getAllBlocks().at(-4)).toBe(at(ws, "b"));
  });

  test("getTopBlocks(true) orders by position, top to bottom", () => {
    const ws = load({ ...circle("low"), y: 300 }, { ...circle("high"), y: 10 }, { ...circle("mid"), y: 100 });
    expect(ws.getTopBlocks(true).map((b) => b.id)).toEqual(["high", "mid", "low"]);
    expect(ws.getTopBlocks().map((b) => b.id)).toEqual(["low", "high", "mid"]);
  });

  test("blocks outside a hat are disabled only when the editor turns orphan disabling on", () => {
    const ws = load(buildWorkspaceJson({ draw: [withId("in", block("shape_circle"))] }).blocks.blocks[1], circle("loose"));
    expect(at(ws, "loose").isEnabled()).toBe(true);
    ws.disableOrphans = true;
    expect(at(ws, "loose").isEnabled()).toBe(false);
    expect(at(ws, "in").isEnabled()).toBe(true);
  });

  test("copyState returns a copy with fresh ids that leaves out the blocks after it", () => {
    const ws = load({ ...circle("a"), next: { block: circle("b") } });
    const copy = ws.copyState(at(ws, "a"));
    expect(copy.id).toBeUndefined();
    expect(copy.next).toBeUndefined();
    expect(copy.x).toBeUndefined();
    expect(copy.inputs?.X.shadow?.id).toBeUndefined();

    const pasted = ws.append(copy);
    expect(pasted.id).not.toBe("a");
    expect(pasted.next).toBeNull();
  });
});
