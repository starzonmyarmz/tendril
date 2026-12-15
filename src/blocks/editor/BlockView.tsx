import { memo } from "react";
import clsx from "clsx";
import { usePickedRow } from "../../data/pickedRow";
import { useSketchData } from "../../data/store";
import { currentKnobs, useStore } from "../../state/store";
import { Icon } from "../../ui/Icon";
import type { FieldSpec } from "../engine/fields";
import type { Block } from "../engine/model";
import { rowsOf, type Part } from "../engine/spec";
import { scaleExample } from "../example";
import { inputHint } from "../inputHints";
import { setEditorState, useEditorState } from "../workspace";
import { useBlockCtx, useRedrawOn } from "./BlockCtx";
import { FieldView } from "./fields";
import { PaletteField } from "./PaletteField";
import { inputKey } from "./shared";

/** Lets tests hear about each block drawn. */
export const testHooks: { onDraw: ((block: Block) => void) | null } = { onDraw: null };


function stackOf(first: Block) {
  const blocks: Block[] = [];
  for (let b: Block | null = first; b; b = b.next) blocks.push(b);
  return blocks;
}

/** Everything a block draws itself. The blocks in its inputs draw themselves, so only which ones they are counts. */
function drawnKey(block: Block) {
  const inputs = [...block.slots.values()].map((s) => (s.block ?? s.shadow)?.serial ?? 0);
  return JSON.stringify([block.fields, block.extra, block.comment, block.shadow, inputs]);
}

interface StackViewProps {
  first: Block;
}

/** A block followed by the blocks after it. */
export const StackView = memo(function StackView({ first }: StackViewProps) {
  useRedrawOn(first.workspace, () => stackOf(first).map((b) => b.serial).join());
  const blocks = stackOf(first);
  return (
    <>
      {blocks.map((b) => (
        <BlockView key={b.id} block={b} />
      ))}
    </>
  );
});

/** The field of a block that's just one field, like a number shadow: it draws as the bare field. */
function loneField(block: Block) {
  if (!block.outputConnection) return null;
  const parts = rowsOf(block.spec, block.extra).flat();
  return parts.length === 1 && parts[0].kind === "field" ? parts[0].field : null;
}

const FIELD_NOUNS: Record<FieldSpec["kind"], string> = {
  text: "text",
  number: "number",
  dropdown: "choice",
  checkbox: "checkbox",
  swatch: "color",
  variable: "variable",
  knob: "knob",
  column: "column",
};

/** A label that is only a math symbol, like the × between a width and a height. */
const MATH_SYMBOL = /^\p{Sm}$/u;

/** Blocks whose five swatches are drawn as one strip. */
const PALETTE_BLOCKS = new Set(["knob_palette", "color_palette"]);

/** The words on a block, like "circle at x y size". */
export function blockLabel(block: Block) {
  return rowsOf(block.spec, block.extra)
    .flat()
    .flatMap((p) => (p.kind === "label" ? [p.text] : []))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

interface BlockViewProps {
  block: Block;
  /** The label of the slot this block sits in; names a lone field. */
  slotLabel?: string;
  /** What the slot this block sits in is for. */
  slotHint?: string;
}

export const BlockView = memo(function BlockView({ block, slotLabel, slotHint }: BlockViewProps) {
  testHooks.onDraw?.(block);
  const ctx = useBlockCtx();
  useRedrawOn(block.workspace, () => drawnKey(block));
  const selected = useEditorState((s) => !ctx.readOnly && s.selectedId === block.id);
  const lit = useEditorState((s) => !ctx.readOnly && s.highlightedIds.includes(block.id));
  const rows = rowsOf(block.spec, block.extra);
  const field = loneField(block);
  const label = blockLabel(block);
  const focusable = block.movable && !ctx.readOnly;
  const name = field ? slotLabel || FIELD_NOUNS[field.kind] : label || slotLabel;
  const justField = field && !focusable;
  return (
    <div
      className={clsx("blk", `cat-${block.spec.category}`, {
        "is-value": block.outputConnection,
        "is-hat": block.isHat,
        "is-shadow": !block.movable,
        "is-lone": field,
        "is-selected": selected,
        "is-lit": lit,
      })}
      data-id={block.id}
      data-drag={block.movable ? block.id : undefined}
      title={(!block.movable && slotHint) || block.spec.tooltip}
      role={justField ? undefined : "group"}
      aria-label={justField ? undefined : name || undefined}
      tabIndex={focusable ? 0 : undefined}
      onFocus={(e) => {
        if (focusable && e.target === e.currentTarget) setEditorState({ selectedId: block.id });
      }}
    >
      {rows.map((row, i) => (
        <RowView key={i} block={block} row={row} first={i === 0} fallbackLabel={(field ? "" : label) || (slotLabel ?? "")} />
      ))}
      {block.type === "controls_if" && !ctx.readOnly && <IfControls block={block} />}
    </div>
  );
});

interface RowViewProps {
  block: Block;
  row: Part[];
  first: boolean;
  fallbackLabel: string;
}

function RowView({ block, row, first, fallbackLabel }: RowViewProps) {
  const ctx = useBlockCtx();
  if (row.length === 1 && row[0].kind === "statement") {
    const name = row[0].name;
    const child = block.slots.get(name)?.block;
    return (
      <div className="blk-mouth" data-stmt={inputKey(block, name)}>
        {child ? <StackView first={child} /> : !ctx.readOnly && <span className="blk-mouth-hint">Drop blocks here</span>}
      </div>
    );
  }
  let nearest = "";
  return (
    <div className="blk-row">
      {row.map((p, i) => {
        if (p.kind === "label") nearest = p.text;
        if (PALETTE_BLOCKS.has(block.type) && p.kind === "field" && p.field.kind === "swatch") return null;
        return <PartView key={i} block={block} part={p} label={nearest || fallbackLabel} />;
      })}
      {first && PALETTE_BLOCKS.has(block.type) && <PaletteField block={block} />}
      {first && block.type === "data_map" && !ctx.readOnly && <ScaleExample scale={block} />}
      {first && block.comment && (
        <button type="button" className="blk-comment" title={block.comment} aria-label="Edit comment" onClick={() => ctx.editComment(block)}>
          <Icon name="note" size={16} />
        </button>
      )}
    </div>
  );
}

interface PartViewProps {
  block: Block;
  part: Part;
  label: string;
}

function PartView({ block, part, label }: PartViewProps) {
  switch (part.kind) {
    case "label":
      return <span className={clsx("blk-label", { "is-symbol": MATH_SYMBOL.test(part.text) })}>{part.text}</span>;
    case "field":
      return <FieldView block={block} spec={part.field} label={label} hint={inputHint(block.spec, part.field.name)} />;
    case "value": {
      const slot = block.slots.get(part.name);
      const child = slot?.block ?? slot?.shadow;
      const hint = inputHint(block.spec, part.name);
      return (
        <span className={clsx("blk-slot", { "is-empty": !child })} data-value={inputKey(block, part.name)} title={child ? undefined : hint}>
          {child && <BlockView block={child} slotLabel={label} slotHint={hint} />}
        </span>
      );
    }
    case "statement":
      return null;
  }
}

interface ScaleExampleProps {
  scale: Block;
}

/** What a scale block does to its value in the row picked in the data table. */
function ScaleExample({ scale }: ScaleExampleProps) {
  const data = useSketchData();
  const row = usePickedRow(data);
  const width = useStore((s) => s.runtime.width);
  const height = useStore((s) => s.runtime.height);
  useStore((s) => s.current?.meta.params);
  useStore((s) => s.schema);
  const example = () => scaleExample(scale, { records: data?.records ?? [], row, width, height, knobs: currentKnobs() });
  useRedrawOn(scale.workspace, () => example() ?? "");
  const text = example();
  if (!text) return null;
  return (
    <span className="blk-example mono" title={data ? `An example, from row ${row} of the data` : "An example"}>
      {text}
    </span>
  );
}

interface IfControlsProps {
  block: Block;
}

function IfControls({ block }: IfControlsProps) {
  const { ws } = useBlockCtx();
  const count = Number(block.extra.elseIfCount ?? 0) || 0;
  const hasElse = !!block.extra.hasElse;
  const set = (extra: Record<string, unknown>) => ws.transact(() => ws.setExtra(block, extra));
  return (
    <div className="blk-row blk-if-controls">
      <button type="button" className="blk-mini" onClick={() => set({ ...block.extra, elseIfCount: count + 1 })}>
        + else if
      </button>
      {!hasElse && (
        <button type="button" className="blk-mini" onClick={() => set({ ...block.extra, hasElse: true })}>
          + else
        </button>
      )}
      {(hasElse || count > 0) && (
        <button
          type="button"
          className="blk-mini"
          aria-label="Remove last branch"
          onClick={() => set(hasElse ? { ...block.extra, hasElse: false } : { ...block.extra, elseIfCount: count - 1 })}
        >
          −
        </button>
      )}
    </div>
  );
}
