import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { Stage } from "../app/Stage";
import { actions, getState, toast, useStore } from "../state/store";
import { useRunner } from "../tutorials/runner";
import { Button } from "../ui/controls";
import { Divider, useSplit } from "../ui/Divider";
import { compileWorkspace, ensureBlocks } from "./registry";
import { blocksFile, workspaceFor } from "./sync";
import { codeError, decompile } from "./decompile";
import { remapLines, rewriteLines } from "./lines";
import { keepBlocks } from "./keepBlocks";
import { keepPositions } from "./positions";
import { getEditorView, revealBlock, setActiveWorkspace, setBlocksUi, setEditorState, useBlocksUi, useEditorState } from "./workspace";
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

export function BlocksView() {
  const sketchId = useStore((s) => s.current?.id);
  const blocksJson = useStore((s) => s.current?.files["blocks.json"]);
  const sketchJs = useStore((s) => s.current?.files["sketch.js"]);
  const runner = useRunner();
  const inLesson = !!runner.tutorial && runner.sketchId === sketchId;
  const showCode = useBlocksUi((u) => u.showCode);
  const showInfo = useBlocksUi((u) => u.showInfo);
  const [viewSplit, setViewSplit] = useSplit("tendril.blocks.viewSplit", DEFAULT_VIEW_SPLIT);
  const [canvasSplit, setCanvasSplit] = useSplit("tendril.blocks.canvasSplit", DEFAULT_CANVAS_SPLIT);
  const [ws] = useState(() => {
    ensureBlocks();
    return new Workspace();
  });
  const lastJson = useRef<string | null>(null);
  const lastCode = useRef<string | null>(null);
  const loadedId = useRef<string | null>(null);
  /** What the blocks compiled to, and the code as written that went with it, when last saved. */
  const synced = useRef({ compiled: "", source: "" });
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [result, setResult] = useState<CompileResult | null>(null);
  const [revealError, setRevealError] = useState(false);
  const errorRevealed = useCallback(() => setRevealError(false), []);
  const selectedId = useEditorState((s) => s.selectedId);
  const selected = selectedId ? ws.getBlockById(selectedId) : null;
  const [hoverId, setHoverId] = useState<string | null>(null);
  const code = sketchJs ?? "";
  const error = useMemo(() => codeError(code), [code]);

  const save = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const cur = getState().current;
    if (!cur) return;
    if (codeError(ws.source)) {
      if (ws.source === cur.files["sketch.js"]) return;
      lastCode.current = ws.source;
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
    if (text === synced.current.source && res.code !== synced.current.compiled) {
      text = rewriteLines(text, synced.current.compiled, res.code);
      ws.adoptSource(text);
    }
    synced.current = { compiled: res.code, source: text };
    setResult(res);
    const json = blocksFile(ws.save(), text);
    const codeChanged = text !== cur.files["sketch.js"];
    if (json === cur.files["blocks.json"] && !codeChanged) return;
    lastJson.current = json;
    lastCode.current = text;
    void actions.updateFiles({ "sketch.js": text, "blocks.json": json }, { reload: codeChanged });
  }, [ws]);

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
    if (!cur || (blocksJson === lastJson.current && sketchJs === lastCode.current)) return;
    if (cur.id === loadedId.current && sketchJs !== lastCode.current && blocksJson === lastJson.current) {
      lastCode.current = sketchJs ?? null;
      takeCode(sketchJs ?? "");
      return;
    }
    loadedId.current = cur.id;
    const { state, source } = workspaceFor(cur.files, cur.meta);
    loading.current = true;
    try {
      ws.load(state as WorkspaceState);
    } catch (e) {
      console.error(e);
      toast("Couldn’t show this sketch as blocks.", "error");
    } finally {
      loading.current = false;
    }
    ws.adoptSource(sketchJs ?? "");
    ws.clearUndo();
    getEditorView()?.afterLoad(source === "code");
    setEditorState({ selectedId: null });
    lastJson.current = blocksJson ?? null;
    lastCode.current = sketchJs ?? null;
    let res: CompileResult | null = null;
    try {
      res = compileWorkspace(ws);
    } catch (e) {
      console.error(e);
    }
    setResult(res);
    synced.current = { compiled: res?.code ?? "", source: ws.source };
    if (source === "legacy" && res && res.code !== sketchJs) {
      ws.adoptSource(res.code);
      synced.current.source = res.code;
      save();
    }
  }, [ws, sketchId, blocksJson, sketchJs, save, takeCode]);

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
                setBlocksUi({ showCode: true });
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
            style={showCode ? { flex: `0 0 ${canvasSplit}%` } : undefined}
            onPointerOver={onPointerOver}
            onPointerLeave={() => setHoverId(null)}
          >
            <Editor ws={ws} />
            {showInfo && selected && !selected.shadow && !error && <BlockInfo type={selected.type} onHide={hideInfo} />}
          </div>
          {showCode && (
            <Divider
              orientation="horizontal"
              label="Resize code panel"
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
            open={showCode}
            onToggle={() => setBlocksUi({ showCode: !showCode })}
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
