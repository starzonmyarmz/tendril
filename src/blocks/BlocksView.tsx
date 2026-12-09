import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Stage } from "../app/Stage";
import { actions, getState, toast, useStore } from "../state/store";
import { Button } from "../ui/controls";
import { Divider, useSplit } from "../ui/Divider";
import { compileWorkspace, ensureBlocks } from "./registry";
import { blocksFile, workspaceFor } from "./sync";
import { getEditorView, revealBlock, setActiveWorkspace, setBlocksUi, setEditorState, useBlocksUi, useEditorState } from "./workspace";
import { BlockInfo } from "./BlockInfo";
import { Editor } from "./editor/Editor";
import { Workspace, type Block, type WorkspaceState } from "./engine/model";
import { CodePanel } from "./CodePanel";
import type { CompileResult } from "./generator";
import "./blocks.css";

const SAVE_DELAY = 400;
const DEFAULT_VIEW_SPLIT = 64.29;
const DEFAULT_CANVAS_SPLIT = 60;
const MIN_VIEW = 360;
const MIN_STAGE = 280;
const MIN_CANVAS = 160;
const MIN_CODE = 120;

export function BlocksView() {
  const sketchId = useStore((s) => s.current?.id);
  const blocksJson = useStore((s) => s.current?.files["blocks.json"]);
  const sketchJs = useStore((s) => s.current?.files["sketch.js"]);
  const showCode = useBlocksUi((u) => u.showCode);
  const [viewSplit, setViewSplit] = useSplit("tendril.blocks.viewSplit", DEFAULT_VIEW_SPLIT);
  const [canvasSplit, setCanvasSplit] = useSplit("tendril.blocks.canvasSplit", DEFAULT_CANVAS_SPLIT);
  const [ws] = useState(() => {
    ensureBlocks();
    return new Workspace();
  });
  const lastJson = useRef<string | null>(null);
  const lastCode = useRef<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [result, setResult] = useState<CompileResult | null>(null);
  const [fromCode, setFromCode] = useState(false);
  const selectedId = useEditorState((s) => s.selectedId);
  const selected = selectedId ? ws.getBlockById(selectedId) : null;
  const [hoverId, setHoverId] = useState<string | null>(null);

  const save = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const cur = getState().current;
    if (!cur) return;
    let res: CompileResult;
    try {
      res = compileWorkspace(ws);
    } catch (e) {
      console.error(e);
      return;
    }
    setResult(res);
    const json = blocksFile(ws.save(), res.code);
    const codeChanged = res.code !== cur.files["sketch.js"];
    if (json === cur.files["blocks.json"] && !codeChanged) return;
    lastJson.current = json;
    lastCode.current = res.code;
    setFromCode(false);
    void actions.updateFiles({ "sketch.js": res.code, "blocks.json": json }, { reload: codeChanged });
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

  useLayoutEffect(() => {
    const cur = getState().current;
    if (!cur || (blocksJson === lastJson.current && sketchJs === lastCode.current)) return;
    const { state, source } = workspaceFor(cur.files, cur.meta);
    loading.current = true;
    try {
      ws.load(state as WorkspaceState);
    } catch (e) {
      console.error(e);
      toast("Couldn't show this sketch as blocks.", "error");
    } finally {
      loading.current = false;
    }
    ws.clearUndo();
    getEditorView()?.afterLoad(source === "code");
    setEditorState({ selectedId: null });
    setFromCode(source === "code");
    lastJson.current = blocksJson ?? null;
    lastCode.current = sketchJs ?? null;
    let res: CompileResult | null = null;
    try {
      res = compileWorkspace(ws);
    } catch (e) {
      console.error(e);
    }
    setResult(res);
    if (source === "blocks" && res && res.code !== sketchJs) save();
  }, [ws, sketchId, blocksJson, sketchJs, save]);

  const litIds = useMemo(() => {
    const id = hoverId ?? selectedId;
    if (!id || !result) return [];
    const out: string[] = [];
    let b: Block | null = ws.getBlockById(id);
    if (b && result.lines[b.id]) out.push(b.id);
    while (b && (!result.lines[b.id] || b.outputConnection)) {
      b = b.getParent();
      if (b && result.lines[b.id]) {
        out.push(b.id);
        break;
      }
    }
    return out;
  }, [ws, hoverId, selectedId, result]);

  const pickBlock = useCallback((id: string) => {
    if (ws.getBlockById(id)) revealBlock(id);
  }, [ws]);

  function onPointerOver(e: React.PointerEvent) {
    if (!showCode) return;
    const el = (e.target as Element).closest?.("[data-id]");
    const id = el?.getAttribute("data-id") ?? null;
    setHoverId(id && ws.getBlockById(id) ? id : null);
  }

  return (
    <div className="split">
      <div className="blocks-view" style={{ flex: `0 0 ${viewSplit}%` }}>
        <header className="blocks-bar">
          <Button variant="ghost" icon="code" aria-pressed={showCode} onClick={() => setBlocksUi({ showCode: !showCode })}>
            {showCode ? "Hide code" : "Show code"}
          </Button>
          <span className="blocks-bar-spacer" />
          {fromCode && <span className="dim blocks-bar-note">Read from sketch.js. Changing a block rewrites the file.</span>}
        </header>
        <div className="blocks-main">
          <div
            className="blocks-canvas"
            style={showCode && result ? { flex: `0 0 ${canvasSplit}%` } : undefined}
            onPointerOver={onPointerOver}
            onPointerLeave={() => setHoverId(null)}
          >
            <Editor ws={ws} />
            {selected && !selected.shadow && <BlockInfo type={selected.type} onClose={() => setEditorState({ selectedId: null })} />}
          </div>
          {showCode && result && (
            <>
              <Divider
                orientation="horizontal"
                label="Resize code panel"
                value={canvasSplit}
                defaultValue={DEFAULT_CANVAS_SPLIT}
                minBefore={MIN_CANVAS}
                minAfter={MIN_CODE}
                onChange={setCanvasSplit}
              />
              <CodePanel result={result} litIds={litIds} onPickBlock={pickBlock} />
            </>
          )}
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
