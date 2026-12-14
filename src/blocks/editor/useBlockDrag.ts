import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { sketchData } from "../../data/store";
import { trackPointer } from "../../ui/trackPointer";
import { addToKnobList, declaredOutput, ensureKnobList, fitsInKnob, KNOB_DECLARATIONS, KNOB_LIST, knobOutput, uniqueKnobName, wouldLoop } from "../defs/knobs";
import { canConnect, type Block, type BlockState, type Workspace } from "../engine/model";
import { fillScaleRange } from "../example";
import { setEditorState } from "../workspace";
import { nearestGap, nearestSlot, type Box, type Gap } from "./dropTargets";
import { SINGLETONS, lastInStack, splitInputKey } from "./shared";
import type { useCanvasView } from "./useCanvasView";

const DRAG_THRESHOLD = 4;
const SNAP_RADIUS = 28;

type GapTarget = Gap & ({ kind: "next" | "above"; block: Block } | { kind: "stmt"; block: Block; name: string });

interface SlotTarget {
  kind: "value";
  block: Block;
  name: string;
  box: Box;
  el: HTMLElement;
}

type Target = GapTarget | SlotTarget;

/** In workspace units, so panning and zooming mid-drag don't throw them off. */
interface Targets {
  gaps: GapTarget[];
  slots: SlotTarget[];
}

interface Drag {
  block: Block;
  el: HTMLElement;
  /** Pointer position within the block, in workspace units. */
  offX: number;
  offY: number;
  clientX: number;
  clientY: number;
  targets: Targets;
  target: Target | null;
  width: number;
  height: number;
  overTrash: boolean;
  /** What a knob was taken from after, to put it back there when only its name is dropped. */
  home: Block | null;
}

/** Puts a knob in the knobs block, and its name in the input it was dropped on. */
function dropKnobName(ws: Workspace, knob: Block, home: Block | null, target: SlotTarget) {
  if (home?.type === KNOB_LIST) ws.attachInput(home, "DO", knob);
  else if (home) ws.attachNext(home, knob);
  else {
    knob.setFieldValue("NAME", uniqueKnobName(ws, String(knob.getFieldValue("NAME"))));
    addToKnobList(ws, knob);
  }
  ws.attachInput(target.block, target.name, ws.append({ type: "knob_get", fields: { NAME: knob.getFieldValue("NAME") } }));
}

/** Knob blocks only go in the knobs block, and only knob blocks and code lines go there. */
function fitsWith(stack: Block, target: Block) {
  const inKnobs = target.getRootBlock().type === KNOB_LIST;
  for (let b: Block | null = stack; b; b = b.next) {
    if (KNOB_DECLARATIONS.has(b.type) ? !inKnobs : inKnobs && b.type !== "code_line") return false;
  }
  return true;
}

/** Dragging blocks around the canvas, out of the flyout, and onto the toolbox or flyout to delete them. */
export function useBlockDrag(ws: Workspace, { canvasRef, worldRef, view, toWorld }: ReturnType<typeof useCanvasView>, stackEl: (id: string) => HTMLElement | null) {
  const toolboxRef = useRef<HTMLElement>(null);
  const flyoutRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overTrash, setOverTrash] = useState(false);

  const collectTargets = useCallback(
    (block: Block, dragged: HTMLElement): Targets => {
      const world = worldRef.current!;
      const gaps: GapTarget[] = [];
      const slots: SlotTarget[] = [];
      const boxOf = (el: Element): Box => {
        const r = el.getBoundingClientRect();
        const { x: left, y: top } = toWorld(r.left, r.top);
        const { x: right, y: bottom } = toWorld(r.right, r.bottom);
        return { left, top, right, bottom };
      };
      const stacks = new Map<Element, Box>();
      const stackBox = (el: Element) => {
        const stack = el.closest("[data-stack]")!;
        if (!stacks.has(stack)) stacks.set(stack, boxOf(stack));
        return stacks.get(stack)!;
      };
      const outside = (el: Element) => !dragged.contains(el);
      const statement = !!block.spec.previous && !block.outputConnection;
      const tail = lastInStack(block);
      const declared = block.next ? null : declaredOutput(block.type);
      if (block.outputConnection || declared) {
        const knob = block.type === "knob_get" ? knobOutput(ws, String(block.getFieldValue("NAME"))) : declared;
        for (const el of world.querySelectorAll<HTMLElement>("[data-value]")) {
          if (!outside(el)) continue;
          const [id, name] = splitInputKey(el.dataset.value!);
          const parent = ws.getBlockById(id);
          const part = parent?.getInput(name);
          if (!parent || part?.kind !== "value") continue;
          if (!declared && !canConnect(block, { kind: "value", check: part.check })) continue;
          if (parent.getRootBlock().type === KNOB_LIST) {
            if (declared) continue;
            const inside = block.getDescendants();
            if (!fitsInKnob(inside.map((b) => b.type))) continue;
            if (inside.some((b) => b.type === "knob_get" && wouldLoop(ws, parent, String(b.getFieldValue("NAME"))))) continue;
          }
          if (knob && part.check && !knob.some((t) => part.check!.includes(t))) continue;
          slots.push({ kind: "value", block: parent, name, box: boxOf(el), el });
        }
      }
      if (!statement) return { gaps, slots };
      for (const el of world.querySelectorAll<HTMLElement>("[data-drag]")) {
        if (!outside(el)) continue;
        const b = ws.getBlockById(el.dataset.drag!);
        if (!b || b.outputConnection) continue;
        const { left, top, bottom } = boxOf(el);
        const stack = stackBox(el);
        if (b.spec.next && fitsWith(block, b)) gaps.push({ kind: "next", block: b, x: left, y: bottom, stack });
        if (!b.parent && b.spec.previous && tail.spec.next) gaps.push({ kind: "above", block: b, x: left, y: top, stack, above: true });
      }
      for (const el of world.querySelectorAll<HTMLElement>("[data-stmt]")) {
        if (!outside(el)) continue;
        const [id, name] = splitInputKey(el.dataset.stmt!);
        const parent = ws.getBlockById(id);
        if (!parent || !fitsWith(block, parent)) continue;
        const { left, top } = boxOf(el);
        gaps.push({ kind: "stmt", block: parent, name, x: left, y: top, stack: stackBox(el) });
      }
      return { gaps, slots };
    },
    [ws, toWorld],
  );

  const showTarget = useCallback((d: Drag, t: Target | null) => {
    if (d.target?.kind === "value") d.target.el.classList.remove("is-drop");
    d.target = t;
    const line = lineRef.current;
    if (!line) return;
    if (!t || t.kind === "value") {
      line.hidden = true;
      if (t?.kind === "value") t.el.classList.add("is-drop");
      return;
    }
    const v = view.current;
    line.hidden = false;
    line.style.translate = `${Math.round(t.x * v.s + v.x)}px ${Math.round(t.y * v.s + v.y)}px`;
  }, []);

  const moveDrag = useCallback(
    (e: { clientX: number; clientY: number }) => {
      const d = drag.current;
      if (!d) return;
      d.clientX = e.clientX;
      d.clientY = e.clientY;
      const p = toWorld(e.clientX, e.clientY);
      const x = p.x - d.offX;
      const y = p.y - d.offY;
      d.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      const trashEdge = (flyoutRef.current ?? toolboxRef.current)?.getBoundingClientRect().right ?? 0;
      const trash = e.clientX < trashEdge;
      if (trash !== d.overTrash) {
        d.overTrash = trash;
        setOverTrash(trash);
      }
      const dragged = { left: x, top: y, right: x + d.width, bottom: y + d.height };
      const reach = SNAP_RADIUS / view.current.s;
      // A knob mostly goes between blocks, so it has to be right over a slot to go there instead.
      const slotReach = KNOB_DECLARATIONS.has(d.block.type) ? 0 : reach;
      showTarget(d, trash ? null : (nearestSlot(d.targets.slots, dragged, p, slotReach) ?? nearestGap(d.targets.gaps, dragged, p, reach)));
    },
    [toWorld, showTarget],
  );

  // Has to run after useCanvasView's own listeners, which move the view this reads.
  useEffect(() => {
    const canvas = canvasRef.current!;
    const follow = () => drag.current && moveDrag(drag.current);
    canvas.addEventListener("wheel", follow, { passive: true });
    canvas.addEventListener("gesturechange", follow);
    return () => {
      canvas.removeEventListener("wheel", follow);
      canvas.removeEventListener("gesturechange", follow);
    };
  }, [moveDrag]);

  const cancelDrag = useCallback(() => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    showTarget(d, null);
    ws.cancel();
    const block = ws.getBlockById(d.block.id);
    // React still has the stack where it started, so it won't undo the move made outside it.
    if (block) d.el.style.transform = `translate(${Math.round(block.x)}px, ${Math.round(block.y)}px)`;
    else setEditorState({ selectedId: null });
    setDraggingId(null);
    setOverTrash(false);
  }, [ws, showTarget]);

  // A layout effect, so the blocks are back in place before BlocksView saves them on its way out.
  useLayoutEffect(() => cancelDrag, [cancelDrag]);

  const endDrag = useCallback(
    (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      drag.current = null;
      // The sketch can be loaded again mid-drag, which can take away the block or its target.
      const isHere = (b: Block) => ws.getBlockById(b.id) === b;
      const t = d.target && isHere(d.target.block) ? d.target : null;
      showTarget(d, null);
      const { block } = d;
      const loose = isHere(block) && !block.parent;
      const p = toWorld(e.clientX, e.clientY);
      if (loose) {
        block.x = Math.round(p.x - d.offX);
        block.y = Math.round(p.y - d.offY);
      }
      if (!loose) ws.changed();
      else if (d.overTrash) ws.deleteBlock(block);
      else if (t?.kind === "next") ws.attachNext(t.block, block);
      else if (t?.kind === "stmt") ws.attachInput(t.block, t.name, block);
      else if (t?.kind === "value" && KNOB_DECLARATIONS.has(block.type)) dropKnobName(ws, block, d.home && isHere(d.home) ? d.home : null, t);
      else if (t?.kind === "value") {
        ws.attachInput(t.block, t.name, block);
        fillScaleRange(block, sketchData());
      } else if (t?.kind === "above") {
        block.x = t.block.x;
        block.y = Math.round(t.block.y - d.height);
        ws.attachNext(lastInStack(block), t.block);
      } else ws.changed();
      ws.end();
      setDraggingId(null);
      setOverTrash(false);
      if (d.overTrash) setEditorState({ selectedId: null });
    },
    [ws, toWorld, showTarget],
  );

  /** Starts dragging `block`, which is already a top-level stack, with the pointer at `off` inside it. */
  const startDrag = useCallback(
    (block: Block, offX: number, offY: number, e: PointerEvent, home: Block | null = null) => {
      flushSync(() => setDraggingId(block.id));
      const el = stackEl(block.id);
      if (!el) {
        ws.end();
        setDraggingId(null);
        return;
      }
      drag.current = {
        block,
        el,
        offX,
        offY,
        clientX: e.clientX,
        clientY: e.clientY,
        targets: collectTargets(block, el),
        target: null,
        width: el.offsetWidth,
        height: el.offsetHeight,
        overTrash: false,
        home,
      };
      moveDrag(e);
    },
    [ws, stackEl, collectTargets, moveDrag],
  );

  /** Follows a press, which becomes a drag once it moves past the threshold. */
  const track = useCallback(
    (down: React.PointerEvent, begin: (e: PointerEvent) => void) => {
      const sx = down.clientX;
      const sy = down.clientY;
      let started = false;
      const move = (e: PointerEvent) => {
        if (!started && Math.hypot(e.clientX - sx, e.clientY - sy) < DRAG_THRESHOLD) return;
        if (!started) {
          if (drag.current || !canvasRef.current) return;
          started = true;
          begin(e);
          return;
        }
        moveDrag(e);
      };
      const end = (e: PointerEvent) => {
        if (started && e.type === "pointercancel") cancelDrag();
        else if (started) endDrag(e);
      };
      trackPointer({ move, end, capture: { element: canvasRef.current!, pointerId: down.pointerId } });
    },
    [moveDrag, endDrag, cancelDrag],
  );

  /** Follows a press on a block of the canvas, drawn as `handle`. Shift takes the blocks after it too, and Option a copy. */
  const pressBlock = (e: React.PointerEvent, block: Block, handle: HTMLElement) => {
    const box = handle.getBoundingClientRect();
    const s = view.current.s;
    const offX = (e.clientX - box.left) / s;
    const offY = (e.clientY - box.top) / s;
    const withRest = e.shiftKey;
    const copying = e.altKey && !SINGLETONS.has(block.type);
    track(e, (ev) => {
      ws.begin();
      const p = toWorld(box.left, box.top);
      if (copying) {
        const copy = ws.append({ ...ws.copyState(block, withRest), ...p });
        for (let b: Block | null = copy; b; b = b.next) {
          if (KNOB_DECLARATIONS.has(b.type)) b.setFieldValue("NAME", uniqueKnobName(ws, String(b.getFieldValue("NAME"))));
        }
        setEditorState({ selectedId: copy.id });
        startDrag(copy, offX, offY, ev);
        return;
      }
      const nested = !!block.parent;
      const home = block.getRootBlock().type === KNOB_LIST ? block.parent : null;
      if (withRest) ws.detach(block);
      else ws.extract(block);
      if (nested) {
        block.x = p.x;
        block.y = p.y;
      }
      startDrag(block, offX, offY, ev, home);
    });
  };

  const pressFlyoutBlock = (e: React.PointerEvent<HTMLElement>, state: BlockState) => {
    const box = e.currentTarget.getBoundingClientRect();
    const s = view.current.s;
    const offX = (e.clientX - box.left) / s;
    const offY = (e.clientY - box.top) / s;
    track(e, (ev) => {
      ws.begin();
      if (KNOB_DECLARATIONS.has(state.type)) ensureKnobList(ws);
      const p = toWorld(ev.clientX, ev.clientY);
      const created = ws.append({ ...state, x: p.x - offX, y: p.y - offY });
      setEditorState({ openCategory: null, selectedId: created.id });
      startDrag(created, offX, offY, ev);
    });
  };

  return { draggingId, overTrash, toolboxRef, flyoutRef, lineRef, pressBlock, pressFlyoutBlock };
}
