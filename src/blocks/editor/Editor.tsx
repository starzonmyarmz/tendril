import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import clsx from "clsx";
import { trackPointer } from "../../ui/trackPointer";
import { canConnect, type Block, type BlockState, type Workspace } from "../engine/model";
import { toolboxCategories } from "../registry";
import { ensureKnobList, KNOB_DECLARATIONS, KNOB_LIST, fitsInKnob, knobOutput, uniqueKnobName, wouldLoop } from "../defs/knobs";
import { addBlockOfType, getEditorState, revealBlock, setEditorState, setEditorView, useEditorState } from "../workspace";
import { BlockCtx, type BlockContext } from "./BlockCtx";
import { StackView } from "./BlockView";
import { ContextMenu, type MenuState } from "./ContextMenu";
import { nearestGap, nearestSlot, type Box, type Gap } from "./dropTargets";
import { Flyout } from "./Flyout";
import { SINGLETONS, lastInStack, splitInputKey } from "./shared";
import { TextPrompt, type PromptState } from "./TextPrompt";
import { useCanvasView } from "./useCanvasView";

const DRAG_THRESHOLD = 4;
const SNAP_RADIUS = 28;
const STACK_GAP = 32;
const PASTE_OFFSET = 24;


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

let clipboard: BlockState | null = null;

function isInteractive(el: Element | null) {
  return !!el?.closest("input, select, textarea, button, [contenteditable]");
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
  const { canvasRef, worldRef, view, toWorld, freeSpot, scrollToContent, reveal, startPan } = useCanvasView(ws);
  const toolboxRef = useRef<HTMLElement>(null);
  const flyoutRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overTrash, setOverTrash] = useState(false);
  const [prompt, setPrompt] = useState<PromptState | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);

  const stackEl = useCallback((id: string) => worldRef.current?.querySelector<HTMLElement>(`[data-stack="${CSS.escape(id)}"]`) ?? null, []);

  /** Stacks the top-level blocks in one column, in reading order. */
  const arrangeInColumn = useCallback(() => {
    let y = 0;
    for (const b of ws.getTopBlocks(true)) {
      const h = stackEl(b.id)?.offsetHeight ?? 0;
      b.x = 0;
      b.y = y;
      y += h + STACK_GAP;
    }
  }, [ws, stackEl]);

  const cleanUp = () =>
    ws.transact(() => {
      arrangeInColumn();
      ws.changed();
    });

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
    if ("unplaced" in p) {
      settle(p.unplaced);
      return;
    }
    if (p.cleanUp) {
      arrangeInColumn();
      ws.touch();
      ws.clearUndo();
    }
    scrollToContent();
  }, [ws, version, arrangeInColumn, scrollToContent, settle]);

  useLayoutEffect(() => {
    ws.disableOrphans = true;
    scrollToContent();
    const afterLoad = (c: boolean) => {
      pendingLoad.current = { cleanUp: c };
    };
    const afterRebuild = (unplaced: string[]) => {
      pendingLoad.current = { unplaced };
    };
    setEditorView({ reveal, freeSpot, afterLoad, afterRebuild });
    return () => setEditorView(null);
  }, [ws, reveal, freeSpot, scrollToContent]);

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
      startPan(e);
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

  const addFromFlyout = (state: BlockState) => {
    const created = addBlockOfType(ws, state.type, state);
    flushSync(() => setEditorState({ openCategory: null }));
    const el = rootRef.current?.querySelector<HTMLElement>(`[data-drag="${CSS.escape(created.id)}"]`);
    (el ?? rootRef.current)?.focus({ preventScroll: true });
  };

  const onFlyoutPress = (e: React.PointerEvent<HTMLElement>, state: BlockState) => {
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

  // ---------- commands ----------

  const paste = useCallback(
    (state: BlockState, near: Block | null) => {
      if (SINGLETONS.has(state.type) && ws.getAllBlocks().some((b) => b.type === state.type)) return;
      const root = near?.getRootBlock();
      const at = root ? { x: root.x + PASTE_OFFSET, y: root.y + PASTE_OFFSET } : freeSpot();
      const created = ws.transact(() => ws.append({ ...state, x: Math.round(at.x), y: Math.round(at.y) }));
      setEditorState({ selectedId: created.id });
    },
    [ws, freeSpot],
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
    const target = (e.target as Element).closest(".flyout") ? null : selected;
    if ((e.key === "Delete" || e.key === "Backspace") && target) {
      e.preventDefault();
      deleteBlock(target);
    } else if (mod && key === "z") {
      e.preventDefault();
      ws.undo(e.shiftKey);
    } else if (mod && key === "y") {
      e.preventDefault();
      ws.undo(true);
    } else if (mod && key === "c" && target && !target.shadow) {
      e.preventDefault();
      clipboard = ws.copyState(target);
    } else if (mod && key === "x" && target && !target.shadow) {
      e.preventDefault();
      clipboard = ws.copyState(target);
      deleteBlock(target);
    } else if (mod && key === "v" && clipboard) {
      e.preventDefault();
      paste(clipboard, selected);
    } else if (mod && key === "d" && target && !target.shadow) {
      e.preventDefault();
      paste(ws.copyState(target), target);
    } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && target?.spec.previous && !mod && !e.altKey && !e.shiftKey) {
      e.preventDefault();
      moveBlock(target, e.key === "ArrowUp" ? "up" : "down");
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

  const categories = useMemo(() => toolboxCategories(), []);
  const category = categories.find((c) => c.key === openCategory) ?? null;
  // ---------- render ----------

  const ctx = useMemo<BlockContext>(() => ({ ws, readOnly: false, promptName: askText, editComment }), [ws, askText, editComment]);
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
            <span className={clsx("tb-dot", `tb-dot-${c.dot}`)} />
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
          <div ref={lineRef} className="drop-line" hidden />
          {category && <Flyout ref={flyoutRef} category={category} onPress={onFlyoutPress} onAdd={addFromFlyout} />}
        </BlockCtx.Provider>
      </div>
      {menu && (
        <ContextMenu
          menu={menu}
          ws={ws}
          onClose={() => setMenu(null)}
          onDuplicate={(b) => paste(ws.copyState(b), b)}
          onDelete={deleteBlock}
          onComment={(b) => void editComment(b)}
          onCleanUp={cleanUp}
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
