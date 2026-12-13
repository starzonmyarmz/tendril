import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { Stage } from "../app/Stage";
import { actions, getState, toast, useStore } from "../state/store";
import { useSketchData } from "../data/store";
import { useRunner } from "../tutorials/runner";
import { Button } from "../ui/controls";
import { Divider, useSplit } from "../ui/Divider";
import { compileWorkspace, ensureBlocks } from "./registry";
import { blocksFile, workspaceFor } from "./sync";
import { codeError, decompile } from "./decompile";
import { remapLines, rewriteLines } from "./lines";
import { keepBlocks } from "./keepBlocks";
import { keepPositions } from "./positions";
import { cleanUpBlocks, getEditorView, revealBlock, setActiveWorkspace, setBlocksUi, setEditorState, useBlocksUi, useEditorState } from "./workspace";
import { BlockInfo } from "./BlockInfo";
import { Editor } from "./editor/Editor";
import { Workspace, type Block, type WorkspaceState } from "./engine/model";
import { CodePanel } from "./CodePanel";
import type { CompileResult } from "./generator";
import "./blocks.css";

const SAVE_DELAY = 400;
const DEFAULT_VIEW_SPLIT = 55;
const DEFAULT_CANVAS_SPLIT = 60;
const MIN_VIEW = 360;
const MIN_STAGE = 280;
const MIN_CANVAS = 160;
const MIN_CODE = 120;
const NO_LINES: CompileResult["lines"] = {};

function hideInfo() {
  setBlocksUi({ showInfo: false });
  toast("Block info is off. You can turn it back on in Settings.", "info", { label: "Undo", run: () => setBlocksUi({ showInfo: true }) });
}

function codeBlockIds(ws: Workspace) {
  const ids = new Set<string>();
  for (const b of ws.getAllBlocks()) {
    if (!b.type.startsWith("code_")) continue;
    let s: Block | null = b;
    while (s?.outputConnection) s = s.getParent();
    if (s) ids.add(s.id);
  }
  return ids;
}

/** A sketch's workspace, and what it last loaded or saved. */
interface Session {
  ws: Workspace;
  id: string | null;
  json?: string;
  code?: string;
  /** What the blocks compiled to, and the code as written that went with it, when last saved. */
  synced: { compiled: string; source: string };
  result: CompileResult | null;
}

/** The last session, kept while the view is closed so undo still works after a trip to Play. */
let kept: Session | null = null;

function openSession(): Session {
  ensureBlocks();
  if (kept && kept.id === getState().current?.id) return kept;
  return { ws: new Workspace(), id: null, synced: { compiled: "", source: "" }, result: null };
}

export function BlocksView() {
  const sketchId = useStore((s) => s.current?.id);
  const blocksJson = useStore((s) => s.current?.files["blocks.json"]);
  const sketchJs = useStore((s) => s.current?.files["sketch.js"]);
  const runner = useRunner();
  const inLesson = !!runner.tutorial && runner.sketchId === sketchId;
  const data = useSketchData();
  const wanted = useBlocksUi((u) => u.openPanel);
  const openPanel = wanted === "data" && !data ? null : wanted;
  const showCode = openPanel === "code";
  const showInfo = useBlocksUi((u) => u.showInfo);
  const [viewSplit, setViewSplit] = useSplit("tendril.blocks.viewSplit", DEFAULT_VIEW_SPLIT);
  const [canvasSplit, setCanvasSplit] = useSplit("tendril.blocks.canvasSplit", DEFAULT_CANVAS_SPLIT);
  const session = useRef<Session>(null!);
  session.current ??= openSession();
  const { ws } = session.current;
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [result, setResult] = useState(session.current.result);
  const [revealError, setRevealError] = useState(false);
  const errorRevealed = useCallback(() => setRevealError(false), []);
  const selectedId = useEditorState((s) => s.selectedId);
  const selected = selectedId ? ws.getBlockById(selectedId) : null;
  const [hoverId, setHoverId] = useState<string | null>(null);
  const code = sketchJs ?? "";
  const error = useMemo(() => codeError(code), [code]);

  const showResult = useCallback((res: CompileResult | null) => {
    session.current.result = res;
    setResult(res);
  }, []);

  const save = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const cur = getState().current;
    if (!cur) return;
    if (codeError(ws.source)) {
      if (ws.source === cur.files["sketch.js"]) return;
      session.current.code = ws.source;
      void actions.updateFiles({ "sketch.js": ws.source }, { reload: false });
      return;
    }
    let res: CompileResult;
    try {
      res = compileWorkspace(ws);
    } catch (e) {
      console.error(e);
      return;
    }
    let text = ws.source;
    const { synced } = session.current;
    if (text === synced.source && res.code !== synced.compiled) {
      text = rewriteLines(text, synced.compiled, res.code);
      ws.adoptSource(text);
    }
    session.current.synced = { compiled: res.code, source: text };
    showResult(res);
    const json = blocksFile(ws.save(), text);
    const codeChanged = text !== cur.files["sketch.js"];
    if (json === cur.files["blocks.json"] && !codeChanged) return;
    session.current.json = json;
    session.current.code = text;
    void actions.updateFiles({ "sketch.js": text, "blocks.json": json }, { reload: codeChanged });
  }, [ws, showResult]);

  const loading = useRef(false);

  useEffect(() => {
    const listener = (e: { isUiEvent: boolean }) => {
      if (e.isUiEvent || loading.current) return;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(save, SAVE_DELAY);
    };
    ws.addChangeListener(listener);
    setActiveWorkspace(ws);
    return () => {
      ws.removeChangeListener(listener);
      if (saveTimer.current) save();
      kept = session.current.id === getState().current?.id ? session.current : null;
      setActiveWorkspace(null);
      setEditorState({ selectedId: null, openCategory: null });
    };
  }, [ws, save]);

  /** Code typed in the code panel, or changed on disk: one undo step, with the blocks read from it when it parses. */
  const takeCode = useCallback(
    (text: string) => {
      if (text === ws.source) return;
      if (codeError(text)) ws.setSource(text);
      else {
        const { state, unplaced } = keepPositions(keepBlocks(decompile(text) as WorkspaceState, ws), ws);
        ws.setSource(text, state);
        const tops = ws.getTopBlocks();
        getEditorView()?.afterRebuild(unplaced.map((i) => tops[i].id));
      }
      save();
    },
    [ws, save],
  );

  useLayoutEffect(() => {
    const cur = getState().current;
    if (!cur) return;
    const last = session.current;
    if (cur.id === last.id && blocksJson === last.json) {
      if (sketchJs === last.code) return;
      last.code = sketchJs;
      takeCode(sketchJs ?? "");
      return;
    }
    const sameSketch = cur.id === last.id;
    last.id = cur.id;
    const { state, source } = workspaceFor(cur.files, cur.meta);
    const undoable = sameSketch && source === "blocks";
    loading.current = true;
    try {
      if (undoable) ws.setSource(sketchJs ?? "", state as WorkspaceState);
      else ws.load(state as WorkspaceState);
    } catch (e) {
      console.error(e);
      toast("Couldn’t show this sketch as blocks.", "error");
    } finally {
      loading.current = false;
    }
    if (!undoable) {
      ws.adoptSource(sketchJs ?? "");
      ws.clearUndo();
      getEditorView()?.afterLoad(source === "code");
      setEditorState({ selectedId: null });
    }
    last.json = blocksJson;
    last.code = sketchJs;
    let res: CompileResult | null = null;
    try {
      res = compileWorkspace(ws);
    } catch (e) {
      console.error(e);
    }
    showResult(res);
    last.synced = { compiled: res?.code ?? "", source: ws.source };
    if (source === "legacy" && res && res.code !== sketchJs) {
      ws.adoptSource(res.code);
      last.synced.source = res.code;
      save();
    }
  }, [ws, sketchId, blocksJson, sketchJs, save, showResult, takeCode]);

  const lineMap = useMemo(() => (result && !error ? remapLines(result.lines, result.code, code) : NO_LINES), [result, error, code]);
  const codeIds = useMemo(() => (result ? codeBlockIds(ws) : new Set<string>()), [ws, result]);

  const litIds = useMemo(() => {
    const id = hoverId ?? selectedId;
    if (!id) return [];
    const out: string[] = [];
    let b: Block | null = ws.getBlockById(id);
    if (b && lineMap[b.id]) out.push(b.id);
    while (b && (!lineMap[b.id] || b.outputConnection)) {
      b = b.getParent();
      if (b && lineMap[b.id]) {
        out.push(b.id);
        break;
      }
    }
    return out;
  }, [ws, hoverId, selectedId, lineMap]);

  const pickBlock = useCallback(
    (id: string) => {
      if (ws.getBlockById(id)) revealBlock(id);
    },
    [ws],
  );

  const undo = useCallback(
    (redo: boolean) => {
      ws.undo(redo);
      save();
    },
    [ws, save],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !(e.metaKey || e.ctrlKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      const cleaning = key === "l" && !e.shiftKey;
      if (key !== "z" && key !== "y" && !cleaning) return;
      const { dialog, paletteOpen, welcomeOpen } = getState();
      if (dialog || paletteOpen || welcomeOpen) return;
      const target = e.target as Element;
      if (target.closest?.("[role=dialog]")) return;
      if (cleaning) {
        e.preventDefault();
        cleanUpBlocks();
        return;
      }
      if (target.closest?.("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      undo(key === "y" || e.shiftKey);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo]);

  function onPointerOver(e: React.PointerEvent) {
    if (!showCode) return;
    const el = (e.target as Element).closest?.("[data-id]");
    const id = el?.getAttribute("data-id") ?? null;
    setHoverId(id && ws.getBlockById(id) ? id : null);
  }

  return (
    <div className="split">
      <div className="blocks-view" style={{ flex: `0 0 ${viewSplit}%` }}>
        {error && (
          <div className="blocks-paused" role="status">
            <span>Line {error.line} of the code has an error, so the blocks are paused.</span>
            <Button
              variant="ghost"
              onClick={() => {
                setBlocksUi({ openPanel: "code" });
                setRevealError(true);
              }}
            >
              Show error
            </Button>
          </div>
        )}
        <div className="blocks-main">
          <div
            className={clsx("blocks-canvas", error && "is-paused")}
            inert={!!error}
            style={openPanel ? { flex: `0 0 ${canvasSplit}%` } : undefined}
            onPointerOver={onPointerOver}
            onPointerLeave={() => setHoverId(null)}
          >
            <Editor ws={ws} />
            {showInfo && selected && !selected.shadow && !error && <BlockInfo type={selected.type} onHide={hideInfo} />}
          </div>
          {openPanel && (
            <Divider
              orientation="horizontal"
              label="Resize panel"
              value={canvasSplit}
              defaultValue={DEFAULT_CANVAS_SPLIT}
              minBefore={MIN_CANVAS}
              minAfter={MIN_CODE}
              onChange={setCanvasSplit}
            />
          )}
          <CodePanel
            code={code}
            lineMap={lineMap}
            codeBlockIds={codeIds}
            error={error}
            revealError={revealError}
            onErrorRevealed={errorRevealed}
            readOnly={inLesson}
            litIds={litIds}
            onPickBlock={pickBlock}
            onCommit={takeCode}
            onUndo={undo}
            data={data}
            openPanel={openPanel}
            onOpenPanel={(panel) => setBlocksUi({ openPanel: panel })}
          />
        </div>
      </div>
      <Divider
        orientation="vertical"
        label="Resize canvas"
        value={viewSplit}
        defaultValue={DEFAULT_VIEW_SPLIT}
        minBefore={MIN_VIEW}
        minAfter={MIN_STAGE}
        onChange={setViewSplit}
      />
      <Stage compact />
    </div>
  );
}
