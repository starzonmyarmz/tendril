import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Blockly from "blockly/core";
import { Stage } from "../app/Stage";
import { actions, getState, toast, useStore } from "../state/store";
import { Button } from "../ui/controls";
import { Divider, useSplit } from "../ui/Divider";
import { buildTheme, gridColour } from "./theme";
import { compileWorkspace, ensureBlocks, toolboxJson } from "./registry";
import { blocksFile, workspaceFor } from "./sync";
import { setActiveWorkspace, setBlocksUi, useBlocksUi } from "./workspace";
import { BlockInfo, openLink } from "./BlockInfo";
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

let helpPatched = false;
function patchHelpMenu() {
  if (helpPatched) return;
  helpPatched = true;
  const help = Blockly.ContextMenuRegistry.registry.getItem("blockHelp");
  if (help && "callback" in help) {
    help.callback = (scope) => {
      const b = scope.block as (Blockly.BlockSvg & { helpUrl?: string | (() => string) }) | undefined;
      const url = typeof b?.helpUrl === "function" ? b.helpUrl() : b?.helpUrl;
      if (url) openLink(url);
    };
  }
}

export function BlocksView() {
  const sketchId = useStore((s) => s.current?.id);
  const blocksJson = useStore((s) => s.current?.files["blocks.json"]);
  const sketchJs = useStore((s) => s.current?.files["sketch.js"]);
  const showCode = useBlocksUi((u) => u.showCode);
  const [viewSplit, setViewSplit] = useSplit("tendril.blocks.viewSplit", DEFAULT_VIEW_SPLIT);
  const [canvasSplit, setCanvasSplit] = useSplit("tendril.blocks.canvasSplit", DEFAULT_CANVAS_SPLIT);
  const hostRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const lastJson = useRef<string | null>(null);
  const lastCode = useRef<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [ready, setReady] = useState(false);
  const [result, setResult] = useState<CompileResult | null>(null);
  const [fromCode, setFromCode] = useState(false);
  const [selected, setSelected] = useState<{ id: string; type: string } | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);

  const save = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const ws = wsRef.current;
    const cur = getState().current;
    if (!ws || !cur) return;
    let res: CompileResult;
    try {
      res = compileWorkspace(ws);
    } catch (e) {
      console.error(e);
      return;
    }
    setResult(res);
    const json = blocksFile(Blockly.serialization.workspaces.save(ws), res.code);
    const codeChanged = res.code !== cur.files["sketch.js"];
    if (json === cur.files["blocks.json"] && !codeChanged) return;
    lastJson.current = json;
    lastCode.current = res.code;
    setFromCode(false);
    void actions.updateFiles({ "sketch.js": res.code, "blocks.json": json }, { reload: codeChanged });
  }, []);

  useEffect(() => {
    ensureBlocks();
    patchHelpMenu();
    let disposed = false;
    let ws: Blockly.WorkspaceSvg | null = null;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onScheme = () => ws?.setTheme(buildTheme());
    const ro = new ResizeObserver(() => ws && Blockly.svgResize(ws));

    Promise.allSettled([document.fonts.load('500 12px "Instrument Sans"'), document.fonts.load('500 12px "DM Mono"')]).then(() => {
      const host = hostRef.current;
      if (disposed || !host) return;
      ws = Blockly.inject(host, {
        toolbox: toolboxJson(),
        renderer: "tendril",
        theme: buildTheme(),
        grid: { spacing: 24, length: 1.5, colour: gridColour(), snap: false },
        zoom: { controls: false, wheel: true, startScale: 0.8, maxScale: 2, minScale: 0.35, scaleSpeed: 1.15, pinch: true },
        move: { scrollbars: true, drag: true, wheel: true },
        trashcan: false,
        sounds: false,
        media: "vendor/blockly/",
        maxInstances: { canvas_setup: 1, canvas_draw: 1 },
      });
      wsRef.current = ws;
      ws.addChangeListener(Blockly.Events.disableOrphans);
      ws.addChangeListener((e) => {
        if (e.type === Blockly.Events.SELECTED) {
          const id = (e as Blockly.Events.Selected).newElementId;
          const b = id ? ws!.getBlockById(id) : null;
          setSelected(b ? { id: b.id, type: b.type } : null);
          return;
        }
        if (e.isUiEvent) return;
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(save, SAVE_DELAY);
      });
      const toolboxWidth = ws.getToolbox()?.getWidth() ?? 0;
      host.style.setProperty("--toolbox-w", `${Math.round(toolboxWidth)}px`);
      ro.observe(host);
      mq.addEventListener("change", onScheme);
      setReady(true);
    });

    return () => {
      disposed = true;
      if (saveTimer.current) save();
      ro.disconnect();
      mq.removeEventListener("change", onScheme);
      setActiveWorkspace(null);
      ws?.dispose();
      wsRef.current = null;
    };
  }, [save]);

  useEffect(() => {
    const ws = wsRef.current;
    if (!ready || !ws) return;
    const cur = getState().current;
    if (!cur || (blocksJson === lastJson.current && sketchJs === lastCode.current)) return;
    const { state, source } = workspaceFor(cur.files, cur.meta);
    Blockly.Events.disable();
    try {
      ws.clear();
      Blockly.serialization.workspaces.load(state, ws);
      if (source === "code") {
        Blockly.renderManagement.triggerQueuedRenders(ws);
        ws.cleanUp();
      }
    } catch (e) {
      console.error(e);
      toast("Couldn't show this sketch as blocks.", "error");
    } finally {
      Blockly.Events.enable();
    }
    ws.clearUndo();
    ws.scroll(24, 24);
    setSelected(null);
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
    setActiveWorkspace(ws);
  }, [ready, sketchId, blocksJson, sketchJs, save]);

  const litIds = useMemo(() => {
    const ws = wsRef.current;
    const id = hoverId ?? selected?.id;
    if (!ws || !id || !result) return [];
    const out: string[] = [];
    let b: Blockly.Block | null = ws.getBlockById(id);
    if (b && result.lines[b.id]) out.push(b.id);
    while (b && (!result.lines[b.id] || b.outputConnection)) {
      b = b.getParent();
      if (b && result.lines[b.id]) {
        out.push(b.id);
        break;
      }
    }
    return out;
  }, [hoverId, selected, result]);

  const pickBlock = useCallback((id: string) => {
    const ws = wsRef.current;
    const b = ws?.getBlockById(id);
    if (!ws || !b) return;
    Blockly.common.setSelected(b);
    ws.centerOnBlock(id);
  }, []);

  function onPointerOver(e: React.PointerEvent) {
    if (!showCode) return;
    const el = (e.target as Element).closest?.("[data-id]");
    const id = el?.getAttribute("data-id") ?? null;
    setHoverId(id && wsRef.current?.getBlockById(id) ? id : null);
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
            <div ref={hostRef} className="blocks-host" />
            {selected && <BlockInfo type={selected.type} onClose={() => setSelected(null)} />}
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
