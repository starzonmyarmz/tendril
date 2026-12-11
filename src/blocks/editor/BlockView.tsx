import { createContext, memo, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import clsx from "clsx";
import { Icon } from "../../ui/Icon";
import { placesIn, stepNumber, type FieldSpec } from "../engine/fields";
import type { Block, Workspace } from "../engine/model";
import { rowsOf, type Part } from "../engine/spec";
import { setEditorState, useEditorState } from "../workspace";
import { knobNames, knobOutput } from "../defs/knobs";

/** Shared by every block, so a new value redraws them all. */
export interface BlockContext {
  ws: Workspace;
  /** Fields can't be edited (flyout blocks). */
  readOnly: boolean;
  promptName(title: string, initial: string): Promise<string | null>;
  editComment(block: Block): void;
}

export const BlockCtx = createContext<BlockContext | null>(null);

function useBlockCtx() {
  const ctx = useContext(BlockCtx);
  if (!ctx) throw new Error("BlockView needs a BlockCtx provider");
  return ctx;
}

/** Lets tests hear about each block drawn. */
export const testHooks: { onDraw: ((block: Block) => void) | null } = { onDraw: null };

const CODE_TYPES = /^code_/;
const NEW_VARIABLE = "\0new";
const RENAME_VARIABLE = "\0rename";

/** Redraws the calling component when a change to `ws` gives `key` a new value. */
function useRedrawOn(ws: Workspace, key: () => string) {
  useSyncExternalStore(ws.onRender, key);
}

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

/** A block followed by the blocks after it. */
export const StackView = memo(function StackView({ first }: { first: Block }) {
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
};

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
}

export const BlockView = memo(function BlockView({ block, slotLabel }: BlockViewProps) {
  testHooks.onDraw?.(block);
  const ctx = useBlockCtx();
  useRedrawOn(block.workspace, () => drawnKey(block));
  const selected = useEditorState((s) => !ctx.readOnly && s.selectedId === block.id);
  const lit = useEditorState((s) => !ctx.readOnly && s.highlightedIds.includes(block.id));
  const rows = rowsOf(block.spec, block.extra);
  const field = loneField(block);
  const lone = !!field;
  const label = blockLabel(block);
  const focusable = !block.shadow && !ctx.readOnly;
  const name = field ? slotLabel || FIELD_NOUNS[field.kind] : label || slotLabel;
  return (
    <div
      className={clsx("blk", `cat-${block.spec.category}`, {
        "is-value": block.outputConnection,
        "is-hat": block.isHat,
        "is-shadow": block.shadow,
        "is-lone": lone,
        "is-code": CODE_TYPES.test(block.type),
        "is-selected": selected,
        "is-lit": lit,
      })}
      data-id={block.id}
      data-drag={block.shadow ? undefined : block.id}
      title={block.spec.tooltip}
      role={lone && !focusable ? undefined : "group"}
      aria-label={(lone && !focusable ? "" : name) || undefined}
      tabIndex={focusable ? 0 : undefined}
      onFocus={(e) => {
        if (focusable && e.target === e.currentTarget) setEditorState({ selectedId: block.id });
      }}
    >
      {rows.map((row, i) => (
        <RowView key={i} block={block} row={row} first={i === 0} fallbackLabel={(lone ? "" : label) || (slotLabel ?? "")} />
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
      <div className="blk-mouth" data-stmt={`${block.id}:${name}`}>
        {child ? <StackView first={child} /> : !ctx.readOnly && <span className="blk-mouth-hint">Drop blocks here</span>}
      </div>
    );
  }
  let nearest = "";
  return (
    <div className="blk-row">
      {row.map((p, i) => {
        if (p.kind === "label") nearest = p.text;
        return <PartView key={i} block={block} part={p} label={nearest || fallbackLabel} />;
      })}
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
      return <span className="blk-label">{part.text}</span>;
    case "field":
      return <FieldView block={block} spec={part.field} label={label} />;
    case "value": {
      const slot = block.slots.get(part.name);
      const child = slot?.block ?? slot?.shadow;
      return (
        <span className={clsx("blk-slot", { "is-empty": !child })} data-value={`${block.id}:${part.name}`}>
          {child && <BlockView block={child} slotLabel={label} />}
        </span>
      );
    }
    case "statement":
      return null;
  }
}

function IfControls({ block }: { block: Block }) {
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

// ---------- fields ----------

function commit(ws: Workspace, block: Block, name: string, value: unknown) {
  ws.transact(() => block.setFieldValue(name, value), `field:${block.id}:${name}`);
}

interface FieldViewProps {
  block: Block;
  spec: FieldSpec;
  label: string;
}

function FieldView({ block, spec, label }: FieldViewProps) {
  const ctx = useBlockCtx();
  const value = block.getFieldValue(spec.name);
  const disabled = ctx.readOnly;
  const ariaLabel = label || undefined;
  switch (spec.kind) {
    case "text":
      return <TextField block={block} spec={spec} value={String(value ?? "")} disabled={disabled} label={ariaLabel} />;
    case "number":
      return <NumberInput block={block} name={spec.name} value={Number(value)} disabled={disabled} label={ariaLabel} />;
    case "dropdown":
      return (
        <Select
          value={String(value)}
          options={spec.options}
          disabled={disabled}
          label={ariaLabel}
          symbol={spec.options.every(([label]) => label.length <= 1)}
          onChange={(v) => commit(ctx.ws, block, spec.name, v)}
        />
      );
    case "checkbox":
      return (
        <input
          type="checkbox"
          className="fld-check"
          checked={value === "TRUE"}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(e) => commit(ctx.ws, block, spec.name, e.target.checked ? "TRUE" : "FALSE")}
        />
      );
    case "swatch":
      return (
        <input
          type="color"
          className="fld-swatch"
          value={String(value)}
          title={String(value)}
          disabled={disabled}
          aria-label={ariaLabel}
          onChange={(e) => commit(ctx.ws, block, spec.name, e.target.value)}
        />
      );
    case "variable":
      return <VariableField block={block} name={spec.name} value={String(value)} disabled={disabled} label={ariaLabel} />;
    case "knob":
      return <KnobField block={block} name={spec.name} value={String(value)} disabled={disabled} label={ariaLabel} />;
  }
}

interface TextFieldProps {
  block: Block;
  spec: Extract<FieldSpec, { kind: "text" }>;
  value: string;
  disabled: boolean;
  label?: string;
}

function TextField({ block, spec, value, disabled, label }: TextFieldProps) {
  const { ws } = useBlockCtx();
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setDraft(value);
  }, [value, focused]);
  return (
    <span className="fld-text" data-mirror={draft || " "}>
      <input
        value={draft}
        aria-label={label}
        size={1}
        spellCheck={spec.spellcheck}
        disabled={disabled}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setDraft(value);
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          const v = spec.validate ? spec.validate(e.target.value) : e.target.value;
          if (v !== null) commit(ws, block, spec.name, v);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
        }}
      />
    </span>
  );
}

interface NumberInputProps {
  block: Block;
  name: string;
  value: number;
  disabled: boolean;
  label?: string;
}

function NumberInput({ block, name, value, disabled, label }: NumberInputProps) {
  const { ws } = useBlockCtx();
  const [draft, setDraft] = useState<string | null>(null);
  const places = useRef(0);
  const shown = draft ?? String(value);
  const step = (steps: number) => {
    const from = shown.trim() ? Number(shown) : value;
    if (!Number.isFinite(from)) return;
    places.current = Math.max(places.current, placesIn(shown));
    commit(ws, block, name, stepNumber(from, steps, places.current));
    setDraft(null);
  };
  const done = () => {
    places.current = 0;
    if (draft !== null && draft !== String(value)) commit(ws, block, name, draft);
    setDraft(null);
  };
  return (
    <span className="fld-text is-number" data-mirror={shown || " "}>
      <input
        value={shown}
        aria-label={label}
        size={1}
        inputMode="decimal"
        spellCheck={false}
        disabled={disabled}
        onChange={(e) => {
          places.current = 0;
          setDraft(e.target.value);
        }}
        onBlur={done}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            step((e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1));
          }
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            setDraft(null);
            requestAnimationFrame(() => (e.target as HTMLInputElement).blur());
          }
        }}
      />
    </span>
  );
}

interface SelectProps {
  value: string;
  options: Array<[string, string]>;
  disabled: boolean;
  label?: string;
  symbol?: boolean;
  extra?: Array<[string, string]>;
  onChange: (v: string) => void;
}

function Select({ value, options, disabled, label: ariaLabel, symbol, extra, onChange }: SelectProps) {
  const label = options.find((o) => o[1] === value)?.[0] ?? value;
  return (
    <span className={clsx("fld-select", { "is-symbol": symbol })}>
      <span className="fld-select-label">{label}</span>
      <Icon name="chevronDown" size={12} />
      <select value={value} aria-label={ariaLabel} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {options.map(([l, v]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
        {extra && extra.length > 0 && (
          <>
            <option disabled>──────</option>
            {extra.map(([l, v]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </>
        )}
      </select>
    </span>
  );
}

/** A knob's name and the knobs of the same kind that could take its place. */
function knobChoices(ws: Workspace, name: string) {
  const kind = knobOutput(ws, name)?.[0];
  const sameKind = knobNames(ws).filter((n) => !kind || knobOutput(ws, n)?.[0] === kind);
  return [...new Set([...sameKind, name])];
}

interface KnobFieldProps {
  block: Block;
  name: string;
  value: string;
  disabled: boolean;
  label?: string;
}

function KnobField({ block, name, value, disabled, label }: KnobFieldProps) {
  const { ws } = useBlockCtx();
  useRedrawOn(ws, () => knobChoices(ws, value).join());
  return (
    <Select
      value={value}
      options={knobChoices(ws, value).map((n) => [n, n])}
      disabled={disabled}
      label={label}
      onChange={(v) => commit(ws, block, name, v)}
    />
  );
}

interface VariableFieldProps {
  block: Block;
  name: string;
  value: string;
  disabled: boolean;
  label?: string;
}

function VariableField({ block, name, value, disabled, label }: VariableFieldProps) {
  const ctx = useBlockCtx();
  const { ws } = ctx;
  useRedrawOn(ws, () => ws.variables.join());
  const names = [...new Set([...ws.variables, value])];
  const onChange = async (v: string) => {
    if (v === NEW_VARIABLE) {
      const created = await ctx.promptName("New variable", "");
      if (created) commit(ws, block, name, ws.ensureVariable(created.trim()));
    } else if (v === RENAME_VARIABLE) {
      const renamed = await ctx.promptName(`Rename “${value}”`, value);
      if (renamed) ws.renameVariable(value, renamed);
    } else commit(ws, block, name, v);
  };
  return (
    <Select
      value={value}
      options={names.map((n) => [n, n])}
      disabled={disabled}
      label={label}
      extra={[
        ["New variable…", NEW_VARIABLE],
        ["Rename variable…", RENAME_VARIABLE],
      ]}
      onChange={(v) => void onChange(v)}
    />
  );
}
