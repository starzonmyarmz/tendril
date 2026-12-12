import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import clsx from "clsx";
import { Button, Dialog } from "../../ui/controls";
import { Menu, MenuItem } from "../../ui/Menu";
import { trackPointer } from "../../ui/trackPointer";
import { Workspace, canConnect, type Block, type BlockState } from "../engine/model";
import { getSpec } from "../engine/spec";
import { toolboxCategories, type ToolboxCategory } from "../registry";
import type { ToolboxBlock } from "../defs/shared";
import { addToKnobList, ensureKnobList, KNOB_DECLARATIONS, KNOB_LIST, fitsInKnob, knobList, knobName, knobNames, knobOutput, numberKnob, uniqueKnobName, wouldLoop } from "../defs/knobs";
import { addBlockOfType, getEditorState, revealBlock, setEditorState, setEditorView, useEditorState } from "../workspace";
import { openLink } from "../BlockInfo";
import { LEARN, type LearnSource } from "../learn";
import { isMac, modKey } from "../../app/commands";
import { BlockCtx, BlockView, StackView, blockLabel, type BlockContext } from "./BlockView";
import { nearestGap, nearestSlot, type Box, type Gap } from "./dropTargets";

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2;
const START_ZOOM = 1;
const DRAG_THRESHOLD = 4;
const SNAP_RADIUS = 28;
const MARGIN = 24;
const STACK_GAP = 32;
const PASTE_OFFSET = 24;
const WHEEL_ZOOM_SPEED = 0.01;
const SINGLETONS = new Set(["canvas_setup", "canvas_draw", KNOB_LIST]);

type ToolboxItem = ToolboxCategory["items"][number];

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
}

interface PromptState {
  title: string;
  initial: string;
  multiline: boolean;
  resolve: (v: string | null) => void;
}

interface MenuState {
  x: number;
  y: number;
  block: Block | null;
}

let clipboard: BlockState | null = null;

function isInteractive(el: Element | null) {
  return !!el?.closest("input, select, textarea, button, [contenteditable]");
}

function lastInStack(b: Block) {
  let last = b;
  while (last.next) last = last.next;
  return last;
}

function variableItems(ws: Workspace): ToolboxItem[] {
  const vars = [...ws.variables].sort((a, b) => a.localeCompare(b));
  if (!vars.length) return [];
  const num = (v: number) => ({ shadow: { type: "math_number", fields: { NUM: v } } });
  return [
    { kind: "block", type: "variables_set", fields: { VAR: vars[0] }, inputs: { VALUE: num(0) } },
    { kind: "block", type: "math_change", fields: { VAR: vars[0] }, inputs: { DELTA: num(1) } },
    { kind: "sep" },
    ...vars.map((v): ToolboxBlock => ({ kind: "block", type: "variables_get", fields: { VAR: v } })),
  ];
}

/** The knob blocks, named so they don't clash with the sketch's knobs, then a block for each knob. */
function knobItems(ws: Workspace, items: ToolboxItem[]): ToolboxItem[] {
  const names = knobNames(ws);
  const declarations = items.map((item) => {
    if (item.kind !== "block" || !KNOB_DECLARATIONS.has(item.type)) return item;
    return { ...item, fields: { ...item.fields, NAME: uniqueKnobName(ws, String(item.fields?.NAME)) } };
  });
  if (!names.length) return declarations;
  return [...declarations, { kind: "sep" }, ...names.map((name): ToolboxBlock => ({ kind: "block", type: "knob_get", fields: { NAME: name } }))];
}

/** Knob blocks only go in the knobs block, and only knob blocks and code lines go there. */
function fitsWith(stack: Block, target: Block) {
  const inKnobs = target.getRootBlock().type === KNOB_LIST;
  for (let b: Block | null = stack; b; b = b.next) {
    if (KNOB_DECLARATIONS.has(b.type) ? !inKnobs : inKnobs && b.type !== "code_line") return false;
  }
  return true;
}

interface EditorProps {
  ws: Workspace;
}

/** The block editor: toolbox, flyout and a pannable, zoomable canvas of block stacks. */
export const Editor = memo(function Editor({ ws }: EditorProps) {
  const version = useSyncExternalStore(ws.onRender, () => ws.version);
  const highlightedCategory = useEditorState((s) => s.highlightedCategory);
  const openCategory = useEditorState((s) => s.openCategory);
  const [toolboxOpened, setToolboxOpened] = useState(() => localStorage.getItem("tendril.toolboxOpened") === "1");
  useEffect(() => {
    if (!openCategory || toolboxOpened) return;
    localStorage.setItem("tendril.toolboxOpened", "1");
    setToolboxOpened(true);
  }, [openCategory, toolboxOpened]);
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const toolboxRef = useRef<HTMLElement>(null);
  const flyoutRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const view = useRef({ x: MARGIN, y: MARGIN, s: START_ZOOM });
  const drag = useRef<Drag | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overTrash, setOverTrash] = useState(false);
  const [prompt, setPrompt] = useState<PromptState | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [zoom, setZoom] = useState(START_ZOOM);

  const applyView = useCallback(() => {
    const { x, y, s } = view.current;
    const world = worldRef.current;
    const canvas = canvasRef.current;
    if (world) world.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) scale(${s.toFixed(3)})`;
    if (canvas) {
      canvas.style.setProperty("--grid-x", `${Math.round(x)}px`);
      canvas.style.setProperty("--grid-y", `${Math.round(y)}px`);
      canvas.style.setProperty("--zoom", s.toFixed(2));
    }
  }, []);

  const toWorld = useCallback((clientX: number, clientY: number) => {
    const r = canvasRef.current!.getBoundingClientRect();
    const { x, y, s } = view.current;
    return { x: (clientX - r.left - x) / s, y: (clientY - r.top - y) / s };
  }, []);

  const zoomAt = useCallback(
    (clientX: number, clientY: number, next: number) => {
      const r = canvasRef.current!.getBoundingClientRect();
      const v = view.current;
      const s = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
      const px = clientX - r.left;
      const py = clientY - r.top;
      v.x = px - ((px - v.x) * s) / v.s;
      v.y = py - ((py - v.y) * s) / v.s;
      v.s = s;
      applyView();
      setZoom(s);
    },
    [applyView],
  );

  const stackEl = useCallback((id: string) => worldRef.current?.querySelector<HTMLElement>(`[data-stack="${CSS.escape(id)}"]`) ?? null, []);

  const scrollToContent = useCallback(() => {
    const tops = ws.getTopBlocks();
    const v = view.current;
    const minX = tops.length ? Math.min(...tops.map((b) => b.x)) : 0;
    const minY = tops.length ? Math.min(...tops.map((b) => b.y)) : 0;
    v.x = MARGIN - minX * v.s;
    v.y = MARGIN - minY * v.s;
    applyView();
  }, [ws, applyView]);

  /** Stacks the top-level blocks in one column, in reading order. */
  const cleanUp = useCallback(
    (asStep: boolean) => {
      const run = () => {
        let y = 0;
        for (const b of ws.getTopBlocks(true)) {
          const h = stackEl(b.id)?.offsetHeight ?? 0;
          b.x = 0;
          b.y = y;
          y += h + STACK_GAP;
        }
      };
      if (asStep) ws.transact(() => {
        run();
        ws.changed();
      });
      else {
        run();
        ws.touch();
        ws.clearUndo();
      }
    },
    [ws, stackEl],
  );

  /** Places `unplaced` stacks below the others, then moves each stack down past any stack above it that it overlaps. */
  const settle = useCallback(
    (unplaced: string[]) => {
      const box = (b: Block) => {
        const el = stackEl(b.id);
        return { left: b.x, right: b.x + (el?.offsetWidth ?? 0), height: el?.offsetHeight ?? 0 };
      };
      const fresh = new Set(unplaced);
      const placed = ws.getTopBlocks(true).filter((b) => !fresh.has(b.id));
      let y = placed.length ? Math.max(...placed.map((b) => b.y + box(b).height)) + STACK_GAP : 0;
      const x = placed.length ? Math.min(...placed.map((b) => b.x)) : 0;
      for (const id of unplaced) {
        const b = ws.getBlockById(id);
        if (!b) continue;
        b.x = x;
        b.y = y;
        y += box(b).height + STACK_GAP;
      }
      const stacks = [...ws.getTopBlocks()].sort((a, b) => a.y - b.y);
      for (let i = 0; i < stacks.length; i++) {
        const b = stacks[i];
        const me = box(b);
        for (const above of stacks.slice(0, i)) {
          const it = box(above);
          if (it.right <= me.left || me.right <= it.left) continue;
          b.y = Math.max(b.y, above.y + it.height + STACK_GAP);
        }
      }
      ws.touch();
      ws.rememberLayout();
    },
    [ws, stackEl],
  );

  const pendingLoad = useRef<{ cleanUp: boolean } | { unplaced: string[] } | null>(null);

  useLayoutEffect(() => {
    const p = pendingLoad.current;
    if (!p) return;
    pendingLoad.current = null;
    if ("unplaced" in p) return settle(p.unplaced);
    if (p.cleanUp) cleanUp(false);
    scrollToContent();
  }, [version, cleanUp, scrollToContent, settle]);

  useLayoutEffect(() => {
    ws.disableOrphans = true;
    scrollToContent();
    const reveal = (id: string) => {
      const el = worldRef.current?.querySelector(`[data-id="${CSS.escape(id)}"]`);
      const canvas = canvasRef.current;
      if (!el || !canvas) return;
      const r = el.getBoundingClientRect();
      const c = canvas.getBoundingClientRect();
      const v = view.current;
      const inView = r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom;
      if (inView) return;
      v.x += c.left + c.width / 2 - (r.left + r.width / 2);
      v.y += c.top + c.height / 3 - r.top;
      applyView();
    };
    const freeSpot = () => {
      const c = canvasRef.current!.getBoundingClientRect();
      const p = toWorld(c.left + MARGIN * 2, c.top + MARGIN * 2);
      return { x: Math.round(p.x), y: Math.round(p.y) };
    };
    const afterLoad = (c: boolean) => {
      pendingLoad.current = { cleanUp: c };
    };
    const afterRebuild = (unplaced: string[]) => {
      pendingLoad.current = { unplaced };
    };
    setEditorView({ reveal, freeSpot, afterLoad, afterRebuild });
    return () => setEditorView(null);
  }, [ws, applyView, toWorld, cleanUp, scrollToContent]);

  // ---------- wheel, pinch ----------

  useEffect(() => {
    const canvas = canvasRef.current!;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as Element).closest(".flyout")) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        zoomAt(e.clientX, e.clientY, view.current.s * Math.exp(-e.deltaY * WHEEL_ZOOM_SPEED));
        return;
      }
      view.current.x -= e.deltaX;
      view.current.y -= e.deltaY;
      applyView();
    };
    let gestureStart = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureStart = view.current.s;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const g = e as Event & { scale: number; clientX: number; clientY: number };
      zoomAt(g.clientX, g.clientY, gestureStart * g.scale);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("gesturestart", onGestureStart);
    canvas.addEventListener("gesturechange", onGestureChange);
    return () => {
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("gesturestart", onGestureStart);
      canvas.removeEventListener("gesturechange", onGestureChange);
    };
  }, [zoomAt, applyView]);

  // ---------- dragging ----------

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
      if (block.outputConnection) {
        const knob = block.type === "knob_get" ? knobOutput(ws, String(block.getFieldValue("NAME"))) : null;
        for (const el of world.querySelectorAll<HTMLElement>("[data-value]")) {
          if (!outside(el)) continue;
          const [id, name] = splitInputKey(el.dataset.value!);
          const parent = ws.getBlockById(id);
          const part = parent?.getInput(name);
          if (!parent || part?.kind !== "value" || !canConnect(block, { kind: "value", check: part.check })) continue;
          if (parent.getRootBlock().type === KNOB_LIST) {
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
      showTarget(d, trash ? null : (nearestSlot(d.targets.slots, dragged, p, reach) ?? nearestGap(d.targets.gaps, dragged, p, reach)));
    },
    [toWorld, showTarget],
  );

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
      const t = d.target;
      showTarget(d, null);
      const { block } = d;
      const p = toWorld(e.clientX, e.clientY);
      block.x = Math.round(p.x - d.offX);
      block.y = Math.round(p.y - d.offY);
      if (d.overTrash) ws.deleteBlock(block);
      else if (t?.kind === "next") ws.attachNext(t.block, block);
      else if (t?.kind === "stmt" || t?.kind === "value") ws.attachInput(t.block, t.name, block);
      else if (t?.kind === "above") {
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
    (block: Block, offX: number, offY: number, e: PointerEvent) => {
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
      };
      moveDrag(e);
    },
    [ws, stackEl, collectTargets, moveDrag],
  );

  /** Follows a press: a click selects, moving past the threshold drags. */
  const track = useCallback(
    (down: React.PointerEvent, begin: (e: PointerEvent) => void, click?: () => void) => {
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
        else click?.();
      };
      trackPointer({ move, end, capture: { element: canvasRef.current!, pointerId: down.pointerId } });
    },
    [moveDrag, endDrag, cancelDrag],
  );

  const onCanvasPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    setMenu(null);
    const target = e.target as Element;
    if (isInteractive(target)) return;
    rootRef.current?.focus({ preventScroll: true });
    const handle = target.closest<HTMLElement>("[data-drag]");
    const block = handle ? ws.getBlockById(handle.dataset.drag!) : null;
    if (!block) {
      setEditorState({ selectedId: null, openCategory: null });
      const sx = e.clientX - view.current.x;
      const sy = e.clientY - view.current.y;
      const move = (ev: PointerEvent) => {
        view.current.x = ev.clientX - sx;
        view.current.y = ev.clientY - sy;
        applyView();
      };
      const end = () => canvasRef.current?.classList.remove("is-panning");
      canvasRef.current?.classList.add("is-panning");
      trackPointer({ move, end, capture: { element: canvasRef.current!, pointerId: e.pointerId } });
      return;
    }
    e.preventDefault();
    setEditorState({ selectedId: block.id, openCategory: null });
    const box = handle!.getBoundingClientRect();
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
      if (withRest) ws.detach(block);
      else ws.extract(block);
      if (nested) {
        block.x = p.x;
        block.y = p.y;
      }
      startDrag(block, offX, offY, ev);
    });
  };

  const onFlyoutKeyDown = (e: React.KeyboardEvent, state: BlockState) => {
    if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    const created = addBlockOfType(ws, state.type, state);
    flushSync(() => setEditorState({ openCategory: null }));
    const el = rootRef.current?.querySelector<HTMLElement>(`[data-drag="${CSS.escape(created.id)}"]`);
    (el ?? rootRef.current)?.focus({ preventScroll: true });
  };

  const onFlyoutPointerDown = (e: React.PointerEvent, state: BlockState, disabled: boolean) => {
    if (e.button !== 0 || disabled) return;
    e.preventDefault();
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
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

  // ---------- commands ----------

  const paste = useCallback(
    (state: BlockState, near: Block | null) => {
      if (SINGLETONS.has(state.type) && ws.getAllBlocks().some((b) => b.type === state.type)) return;
      const root = near?.getRootBlock();
      const at = root ? { x: root.x + PASTE_OFFSET, y: root.y + PASTE_OFFSET } : toWorld(canvasRef.current!.getBoundingClientRect().left + MARGIN * 2, canvasRef.current!.getBoundingClientRect().top + MARGIN * 2);
      const created = ws.transact(() => ws.append({ ...state, x: Math.round(at.x), y: Math.round(at.y) }));
      setEditorState({ selectedId: created.id });
    },
    [ws, toWorld],
  );

  const deleteBlock = useCallback(
    (b: Block) => {
      if (b.shadow) return;
      ws.transact(() => ws.deleteBlock(b, true));
      setEditorState({ selectedId: null });
      rootRef.current?.focus({ preventScroll: true });
    },
    [ws],
  );

  const askText = useCallback(
    (title: string, initial: string, multiline = false) => new Promise<string | null>((resolve) => setPrompt({ title, initial, multiline, resolve })),
    [],
  );

  const moveBlock = (b: Block, direction: "up" | "down") => {
    if (!flushSync(() => ws.moveStep(b, direction))) return;
    rootRef.current?.querySelector<HTMLElement>(`[data-drag="${CSS.escape(b.id)}"]`)?.focus({ preventScroll: true });
    revealBlock(b.id);
  };

  const editComment = useCallback(
    async (b: Block) => {
      const text = await askText(b.comment ? "Edit comment" : "Add comment", b.comment ?? "", true);
      if (text === null) return;
      ws.transact(() => {
        b.comment = text.trim() || null;
        ws.changed();
      });
    },
    [ws, askText],
  );

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (isInteractive(e.target as Element)) return;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();
    const { selectedId } = getEditorState();
    const selected = selectedId ? ws.getBlockById(selectedId) : null;
    if ((e.key === "Delete" || e.key === "Backspace") && selected) {
      e.preventDefault();
      deleteBlock(selected);
    } else if (mod && key === "z") {
      e.preventDefault();
      ws.undo(e.shiftKey);
    } else if (mod && key === "y") {
      e.preventDefault();
      ws.undo(true);
    } else if (mod && key === "c" && selected && !selected.shadow) {
      e.preventDefault();
      clipboard = ws.copyState(selected);
    } else if (mod && key === "x" && selected && !selected.shadow) {
      e.preventDefault();
      clipboard = ws.copyState(selected);
      deleteBlock(selected);
    } else if (mod && key === "v" && clipboard) {
      e.preventDefault();
      paste(clipboard, selected);
    } else if (mod && key === "d" && selected && !selected.shadow) {
      e.preventDefault();
      paste(ws.copyState(selected), selected);
    } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && selected?.spec.previous && !mod && !e.altKey && !e.shiftKey) {
      if ((e.target as Element).closest(".flyout")) return;
      e.preventDefault();
      moveBlock(selected, e.key === "ArrowUp" ? "up" : "down");
    } else if (e.key === "Escape") {
      setEditorState({ selectedId: null, openCategory: null });
    }
  };

  const onContextMenu = (e: React.MouseEvent) => {
    if (isInteractive(e.target as Element)) return;
    e.preventDefault();
    const handle = (e.target as Element).closest<HTMLElement>("[data-drag]");
    const block = handle ? ws.getBlockById(handle.dataset.drag!) : null;
    if (block) setEditorState({ selectedId: block.id });
    setMenu({ x: e.clientX, y: e.clientY, block });
  };

  // ---------- flyout ----------

  const categories = useMemo(() => toolboxCategories(), []);
  const category = categories.find((c) => c.key === openCategory) ?? null;
  const flyout = useMemo(() => {
    if (!category) return null;
    const fws = new Workspace();
    const items = category.variables ? variableItems(ws) : category.knobs ? knobItems(ws, category.items) : category.items;
    const present = new Set(ws.getAllBlocks().map((b) => b.type));
    return items.map((item, i) => {
      if (item.kind !== "block") return { key: i, item, block: null, state: null, disabled: false };
      const state: BlockState = { type: item.type, fields: item.fields, inputs: item.inputs };
      let block: Block | null = null;
      try {
        if (getSpec(item.type)) block = fws.append(state);
      } catch (err) {
        console.error(err);
      }
      return { key: i, item, block, state, disabled: SINGLETONS.has(item.type) && present.has(item.type) };
    });
  }, [category, ws, version]);

  const newVariable = async () => {
    const name = await askText("New variable", "");
    if (!name?.trim()) return;
    ws.ensureVariable(name.trim());
    ws.changed();
  };

  const newKnob = async () => {
    const raw = await askText("New knob", "");
    const name = raw ? knobName(raw) : null;
    if (!name) return;
    if (knobNames(ws).includes(name)) {
      revealBlock(knobList(ws)!.id);
      return;
    }
    const created = ws.transact(() => {
      const knob = ws.append(numberKnob(name));
      addToKnobList(ws, knob);
      return knob;
    });
    revealBlock(created.id);
  };

  // ---------- render ----------

  const ctx = useMemo<BlockContext>(() => ({ ws, readOnly: false, promptName: askText, editComment }), [ws, askText, editComment]);
  const flyoutCtx = useMemo<BlockContext>(() => ({ ...ctx, readOnly: true }), [ctx]);
  const tops = ws.getTopBlocks();
  const ordered = draggingId ? [...tops.filter((b) => b.id !== draggingId), ...tops.filter((b) => b.id === draggingId)] : tops;

  return (
    <div ref={rootRef} className={clsx("blocks-editor", { "is-dragging": !!draggingId, "is-over-trash": overTrash })} tabIndex={-1} onKeyDown={onKeyDown}>
      <nav ref={toolboxRef} className="tb" aria-label="Blocks">
        {categories.map((c) => (
          <button
            key={c.key}
            type="button"
            className={clsx("tb-item", { "is-open": openCategory === c.key, "is-highlighted": highlightedCategory === c.key })}
            aria-pressed={openCategory === c.key}
            onClick={() => setEditorState({ openCategory: openCategory === c.key ? null : c.key })}
          >
            <span className={`tb-dot tb-dot-${c.dot}`} />
            {c.name}
          </button>
        ))}
        {!toolboxOpened && <p className="tb-hint">Click a category to see its blocks.</p>}
      </nav>
      <div ref={canvasRef} className="blocks-canvas-area" role="region" aria-label="Block workspace" onPointerDown={onCanvasPointerDown} onContextMenu={onContextMenu}>
        <BlockCtx.Provider value={ctx}>
          <div ref={worldRef} className="blocks-world">
            {ordered.map((b) => (
              <div
                key={b.id}
                className={clsx("blk-stack", { "is-dragging": draggingId === b.id, "is-disabled": !b.isEnabled() })}
                data-stack={b.id}
                style={{ transform: `translate(${Math.round(b.x)}px, ${Math.round(b.y)}px)` }}
              >
                <StackView first={b} />
              </div>
            ))}
          </div>
        </BlockCtx.Provider>
        <div ref={lineRef} className="drop-line" hidden style={{ width: `${Math.round(64 * zoom)}px` }} />
        {flyout && category && (
          <div ref={flyoutRef} className="flyout" onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
            <div className="flyout-inner" style={{ zoom }}>
              <BlockCtx.Provider value={flyoutCtx}>
                {category.variables && (
                  <Button className="flyout-button" onClick={() => void newVariable()}>
                    New variable…
                  </Button>
                )}
                {category.knobs && (
                  <Button className="flyout-button" onClick={() => void newKnob()}>
                    New knob…
                  </Button>
                )}
                {flyout.map(({ key, item, block, state, disabled }) => {
                  if (item.kind === "label") return <div key={key} className="flyout-label">{item.text}</div>;
                  if (item.kind === "sep") return <div key={key} className="flyout-sep" />;
                  if (!block || !state) return null;
                  return (
                    <div
                      key={key}
                      className={clsx("flyout-item", { "is-unavailable": disabled })}
                      title={disabled ? "There can only be one of these." : block.spec.tooltip}
                      role="button"
                      tabIndex={0}
                      aria-disabled={disabled || undefined}
                      aria-label={blockLabel(block) || undefined}
                      onPointerDown={(e) => onFlyoutPointerDown(e, state, disabled)}
                      onKeyDown={(e) => !disabled && onFlyoutKeyDown(e, state)}
                    >
                      <div inert>
                        <BlockView block={block} />
                      </div>
                    </div>
                  );
                })}
              </BlockCtx.Provider>
            </div>
          </div>
        )}
      </div>
      {menu && (
        <ContextMenu
          menu={menu}
          ws={ws}
          onClose={() => setMenu(null)}
          onDuplicate={(b) => paste(ws.copyState(b), b)}
          onDelete={deleteBlock}
          onComment={(b) => void editComment(b)}
          onCleanUp={() => cleanUp(true)}
        />
      )}
      {prompt && (
        <TextPrompt
          prompt={prompt}
          onDone={(v) => {
            prompt.resolve(v);
            setPrompt(null);
            rootRef.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </div>
  );
});

// ---------- menus and prompts ----------

interface ContextMenuProps {
  menu: MenuState;
  ws: Workspace;
  onClose: () => void;
  onDuplicate: (b: Block) => void;
  onDelete: (b: Block) => void;
  onComment: (b: Block) => void;
  onCleanUp: () => void;
}

const LINK_LABELS: Record<LearnSource, string> = {
  "p5.js reference": "Open the p5.js reference",
  "The Coding Train": "Watch on The Coding Train",
  "The Nature of Code": "Read in The Nature of Code",
};

function ContextMenu({ menu, ws, onClose, onDuplicate, onDelete, onComment, onCleanUp }: ContextMenuProps) {
  const b = menu.block;
  const items: Array<{ label: string; run: () => void; disabled?: boolean; shortcut?: string }> = [];
  if (b) {
    const count = countInside(b);
    items.push({ label: "Duplicate", run: () => onDuplicate(b), disabled: SINGLETONS.has(b.type), shortcut: `${modKey}D` });
    items.push({ label: b.comment ? "Edit comment" : "Add comment", run: () => onComment(b) });
    if (b.comment)
      items.push({
        label: "Remove comment",
        run: () =>
          ws.transact(() => {
            b.comment = null;
            ws.changed();
          }),
      });
    items.push({ label: count > 1 ? `Delete ${count} blocks` : "Delete block", run: () => onDelete(b), shortcut: isMac ? "⌫" : "Delete" });
    const link = LEARN[b.type]?.links[0];
    if (link) items.push({ label: LINK_LABELS[link.source], run: () => openLink(link.url) });
  } else {
    items.push({ label: "Undo", run: () => ws.undo(), disabled: !ws.canUndo(), shortcut: `${modKey}Z` });
    items.push({ label: "Redo", run: () => ws.undo(true), disabled: !ws.canRedo(), shortcut: isMac ? "⇧⌘Z" : "Ctrl+Y" });
    items.push({ label: "Clean up blocks", run: onCleanUp, disabled: ws.getTopBlocks().length < 2 });
  }
  return (
    <Menu label={b ? "Block" : "Workspace"} at={menu} onClose={onClose}>
      {items.map((it) => (
        <MenuItem key={it.label} disabled={it.disabled} shortcut={it.shortcut} onSelect={it.run}>
          {it.label}
        </MenuItem>
      ))}
    </Menu>
  );
}

/** Splits a `data-value`/`data-stmt` key. Block ids can contain `:`, input names can't. */
function splitInputKey(key: string): [id: string, name: string] {
  const i = key.lastIndexOf(":");
  return [key.slice(0, i), key.slice(i + 1)];
}

/** `b` and the blocks inside it, which go when it's deleted (the blocks after it stay). */
function countInside(b: Block): number {
  let n = 1;
  for (const slot of b.slots.values()) for (let c = slot.block; c; c = c.next) n += countInside(c);
  return n;
}

function TextPrompt({ prompt, onDone }: { prompt: PromptState; onDone: (v: string | null) => void }) {
  const [value, setValue] = useState(prompt.initial);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    onDone(value);
  };
  return (
    <Dialog title={prompt.title} onClose={() => onDone(null)} width={360}>
      <form className="prompt-form" onSubmit={submit}>
        {prompt.multiline ? (
          <textarea
            className="text-input"
            aria-label={prompt.title}
            rows={4}
            value={value}
            autoFocus
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(e);
            }}
          />
        ) : (
          <input className="text-input" aria-label={prompt.title} value={value} autoFocus spellCheck={false} onChange={(e) => setValue(e.target.value)} />
        )}
        <div className="prompt-actions">
          <Button variant="ghost" type="button" onClick={() => onDone(null)}>
            Cancel
          </Button>
          <Button variant="primary" type="submit">
            OK
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
