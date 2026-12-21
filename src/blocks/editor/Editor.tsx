import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import clsx from "clsx";
import type { Block, BlockState, Workspace } from "../engine/model";
import { extractToVariable, nameInUse } from "../extract";
import { toolboxCategories } from "../registry";
import { addBlockOfType, getEditorState, revealBlock, setEditorState, setEditorView, useEditorState } from "../workspace";
import { flag, saved } from "../../lib/saved";
import { BlockCtx, type BlockContext } from "./BlockCtx";
import { StackView } from "./BlockView";
import { ContextMenu, type MenuState } from "./ContextMenu";
import { Flyout } from "./Flyout";
import { SINGLETONS } from "./shared";
import { TextPrompt, type PromptState } from "./TextPrompt";
import { useBlockDrag } from "./useBlockDrag";
import { useCanvasView } from "./useCanvasView";

const STACK_GAP = 32;
const PASTE_OFFSET = 24;

const toolboxOpenedOnce = saved("tendril.toolboxOpened", false, flag);

let clipboard: BlockState | null = null;

function isInteractive(el: Element | null) {
  return !!el?.closest("input, select, textarea, button, [contenteditable]");
}

interface EditorProps {
  ws: Workspace;
}

/** The block editor: toolbox, flyout and a pannable, zoomable canvas of block stacks. */
export const Editor = memo(function Editor({ ws }: EditorProps) {
  const version = useSyncExternalStore(ws.onRender, () => ws.version);
  const highlightedCategory = useEditorState((s) => s.highlightedCategory);
  const openCategory = useEditorState((s) => s.openCategory);
  const [toolboxOpened, setToolboxOpened] = useState(toolboxOpenedOnce.get);
  useEffect(() => {
    if (!openCategory || toolboxOpened) return;
    toolboxOpenedOnce.set(true);
    setToolboxOpened(true);
  }, [openCategory, toolboxOpened]);
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasView = useCanvasView(ws);
  const { canvasRef, worldRef, freeSpot, scrollToContent, reveal, startPan } = canvasView;
  const stackEl = useCallback((id: string) => worldRef.current?.querySelector<HTMLElement>(`[data-stack="${CSS.escape(id)}"]`) ?? null, []);
  const { draggingId, overTrash, toolboxRef, flyoutRef, lineRef, pressBlock, pressFlyoutBlock } = useBlockDrag(ws, canvasView, stackEl);
  const [prompt, setPrompt] = useState<PromptState | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);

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

  const cleanUp = useCallback(
    () =>
      ws.transact(() => {
        arrangeInColumn();
        ws.changed();
      }),
    [ws, arrangeInColumn],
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
    // StrictMode runs this again before the loaded stacks are drawn, when they have no height yet.
    if (!p || !ws.getTopBlocks().every((b) => stackEl(b.id))) return;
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
  }, [ws, version, arrangeInColumn, scrollToContent, settle, stackEl]);

  useLayoutEffect(() => {
    ws.disableOrphans = true;
    scrollToContent();
    const afterLoad = (c: boolean) => {
      pendingLoad.current = { cleanUp: c };
    };
    const afterRebuild = (unplaced: string[]) => {
      pendingLoad.current = { unplaced };
    };
    setEditorView({ reveal, freeSpot, afterLoad, afterRebuild, cleanUp });
    return () => setEditorView(null);
  }, [ws, reveal, freeSpot, scrollToContent, cleanUp]);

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
    pressBlock(e, block, handle!);
  };

  const closeFlyout = () => {
    toolboxRef.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus({ preventScroll: true });
    setEditorState({ openCategory: null });
  };

  const addFromFlyout = (state: BlockState) => {
    const created = addBlockOfType(ws, state.type, state);
    flushSync(() => setEditorState({ openCategory: null }));
    const el = rootRef.current?.querySelector<HTMLElement>(`[data-drag="${CSS.escape(created.id)}"]`);
    (el ?? rootRef.current)?.focus({ preventScroll: true });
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
      if (!b.movable) return;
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

  const extract = async (b: Block) => {
    let title = "New variable";
    for (;;) {
      const name = (await askText(title, ""))?.trim();
      if (!name) return;
      if (!nameInUse(ws, name)) return extractToVariable(ws, b, name);
      title = `“${name}” is already used. New variable`;
    }
  };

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
    } else if (mod && key === "c" && target?.movable) {
      e.preventDefault();
      clipboard = ws.copyState(target);
    } else if (mod && key === "x" && target?.movable) {
      e.preventDefault();
      clipboard = ws.copyState(target);
      deleteBlock(target);
    } else if (mod && key === "v" && clipboard) {
      e.preventDefault();
      paste(clipboard, selected);
    } else if (mod && key === "d" && target?.movable) {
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
          {category && <Flyout ref={flyoutRef} category={category} onPress={pressFlyoutBlock} onAdd={addFromFlyout} onClose={closeFlyout} />}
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
          onExtract={(b) => void extract(b)}
          onCleanUp={cleanUp}
        />
      )}
      {prompt && (
        <TextPrompt
          prompt={prompt}
          onDone={(v) => {
            prompt.resolve(v);
            // The editor is inert, and can’t take focus, until the prompt is gone.
            flushSync(() => setPrompt(null));
            rootRef.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </div>
  );
});
