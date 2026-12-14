import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import clsx from "clsx";
import { openDataPicker, useSketchData } from "../../data/store";
import { Button } from "../../ui/controls";
import { withColumns } from "../columns";
import { addToKnobList, freeKnob, KNOB_DECLARATIONS, knobList, knobName, knobNames, numberKnob } from "../defs/knobs";
import type { ToolboxBlock } from "../defs/shared";
import { Workspace, type Block, type BlockState } from "../engine/model";
import { getSpec } from "../engine/spec";
import type { ToolboxCategory } from "../registry";
import { matchesPick, revealBlock, useEditorState, type BlockPick } from "../workspace";
import { BlockCtx, useBlockCtx, type BlockContext } from "./BlockCtx";
import { BlockView, blockLabel } from "./BlockView";
import { SINGLETONS } from "./shared";

type ToolboxItem = ToolboxCategory["items"][number];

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
  const declarations = items.map((item) => (item.kind === "block" && KNOB_DECLARATIONS.has(item.type) ? freeKnob(ws, item) : item));
  if (!names.length) return declarations;
  return [...declarations, { kind: "sep" }, ...names.map((name): ToolboxBlock => ({ kind: "block", type: "knob_get", fields: { NAME: name } }))];
}

function itemsFor(ws: Workspace, category: ToolboxCategory): ToolboxItem[] {
  if (category.variables) return variableItems(ws);
  if (category.knobs) return knobItems(ws, category.items);
  return category.items;
}

function isPicked(state: BlockState, pick: BlockPick | null) {
  return !!pick && matchesPick(pick, state.type, (name) => state.fields?.[name]);
}

interface FlyoutProps {
  ref: React.Ref<HTMLDivElement>;
  category: ToolboxCategory;
  /** A press on a block, which can become a drag. */
  onPress: (e: React.PointerEvent<HTMLElement>, state: BlockState) => void;
  /** A block picked with the keyboard. */
  onAdd: (state: BlockState) => void;
  /** Escape, from anywhere in the flyout. */
  onClose: () => void;
}

/** The blocks of the open toolbox category, over the canvas. */
export function Flyout({ ref, category, onPress, onAdd, onClose }: FlyoutProps) {
  const ctx = useBlockCtx();
  const { ws } = ctx;
  const version = useSyncExternalStore(ws.onRender, () => ws.version);
  const data = useSketchData();
  const flyoutCtx = useMemo<BlockContext>(() => ({ ...ctx, readOnly: true }), [ctx]);
  const entries = useMemo(() => {
    const fws = new Workspace();
    const items = itemsFor(ws, category);
    const present = new Set(ws.getAllBlocks().map((b) => b.type));
    return items.map((item, i) => {
      if (item.kind !== "block") return { key: i, item, block: null, state: null, disabled: false };
      const state = withColumns<BlockState>({ type: item.type, fields: item.fields, inputs: item.inputs }, data?.schema.fields ?? []);
      let block: Block | null = null;
      try {
        if (getSpec(item.type)) block = fws.append(state);
      } catch (err) {
        console.error(err);
      }
      return { key: i, item, block, state, disabled: SINGLETONS.has(item.type) && present.has(item.type) };
    });
  }, [category, ws, version, data]);

  const pick = useEditorState((s) => s.highlightedPick);
  const needsKnob = pick?.type === "knob_get" && !entries.some((e) => e.state && isPicked(e.state, pick));
  const innerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    innerRef.current?.querySelector(".is-highlighted")?.scrollIntoView({ block: "nearest" });
  }, [category, pick, needsKnob]);

  const newVariable = async () => {
    const name = await ctx.promptName("New variable", "");
    if (!name?.trim()) return;
    ws.ensureVariable(name.trim());
    ws.changed();
  };

  const newKnob = async () => {
    const raw = await ctx.promptName("New knob", "");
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

  return (
    <div
      ref={ref}
      className="flyout"
      role="group"
      aria-label={category.name}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div ref={innerRef} className="flyout-inner">
        <BlockCtx.Provider value={flyoutCtx}>
          {category.variables && (
            <Button className="flyout-button" onClick={() => void newVariable()}>
              New variable…
            </Button>
          )}
          {category.knobs && (
            <Button className={clsx("flyout-button", { "is-highlighted": needsKnob })} onClick={() => void newKnob()}>
              New knob…
            </Button>
          )}
          {category.key === "data" && !data && (
            <Button className="flyout-button" onClick={openDataPicker}>
              Add data source…
            </Button>
          )}
          {entries.map(({ key, item, block, state, disabled }) => {
            if (item.kind === "label") return <div key={key} className="flyout-label">{item.text}</div>;
            if (item.kind === "sep") return <div key={key} className="flyout-sep" />;
            if (!block || !state) return null;
            return (
              <div
                key={key}
                className={clsx("flyout-item", { "is-unavailable": disabled, "is-highlighted": isPicked(state, pick) })}
                title={disabled ? "There can only be one of these." : block.spec.tooltip}
                role="button"
                tabIndex={0}
                aria-disabled={disabled || undefined}
                aria-label={blockLabel(block) || undefined}
                onPointerDown={(e) => {
                  if (e.button !== 0 || disabled) return;
                  e.preventDefault();
                  onPress(e, state);
                }}
                onKeyDown={(e) => {
                  if (disabled || e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
                  e.preventDefault();
                  onAdd(state);
                }}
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
  );
}
