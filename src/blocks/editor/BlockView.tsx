import { createContext, useContext, useEffect, useState } from "react";
import clsx from "clsx";
import { Icon } from "../../ui/Icon";
import type { FieldSpec } from "../engine/fields";
import type { Block, Workspace } from "../engine/model";
import { rowsOf, type Part } from "../engine/spec";

export interface BlockContext {
  ws: Workspace;
  /** Fields can't be edited (flyout blocks). */
  readOnly: boolean;
  selectedId: string | null;
  litIds: ReadonlySet<string>;
  draggingId: string | null;
  promptName(title: string, initial: string): Promise<string | null>;
  editComment(block: Block): void;
}

export const BlockCtx = createContext<BlockContext | null>(null);

function useBlockCtx() {
  const ctx = useContext(BlockCtx);
  if (!ctx) throw new Error("BlockView needs a BlockCtx provider");
  return ctx;
}

const CODE_TYPES = /^code_/;
const NEW_VARIABLE = "\0new";
const RENAME_VARIABLE = "\0rename";

/** A block followed by the blocks after it. */
export function StackView({ first }: { first: Block }) {
  const blocks: Block[] = [];
  for (let b: Block | null = first; b; b = b.next) blocks.push(b);
  return (
    <>
      {blocks.map((b) => (
        <BlockView key={b.id} block={b} />
      ))}
    </>
  );
}

/** True for a block that's just one field, like a number shadow: it draws as the bare field. */
function isLoneField(block: Block) {
  if (!block.outputConnection) return false;
  const parts = rowsOf(block.spec, block.extra).flat();
  return parts.length === 1 && parts[0].kind === "field";
}

export function BlockView({ block }: { block: Block }) {
  const ctx = useBlockCtx();
  const rows = rowsOf(block.spec, block.extra);
  const lone = isLoneField(block);
  return (
    <div
      className={clsx("blk", `cat-${block.spec.category}`, {
        "is-value": block.outputConnection,
        "is-hat": block.isHat,
        "is-shadow": block.shadow,
        "is-lone": lone,
        "is-code": CODE_TYPES.test(block.type),
        "is-selected": ctx.selectedId === block.id,
        "is-lit": ctx.litIds.has(block.id),
      })}
      data-id={block.id}
      data-drag={block.shadow ? undefined : block.id}
      title={block.spec.tooltip}
    >
      {rows.map((row, i) => (
        <RowView key={i} block={block} row={row} first={i === 0} />
      ))}
      {block.type === "controls_if" && !ctx.readOnly && <IfControls block={block} />}
    </div>
  );
}

function RowView({ block, row, first }: { block: Block; row: Part[]; first: boolean }) {
  const ctx = useBlockCtx();
  if (row.length === 1 && row[0].kind === "statement") {
    const name = row[0].name;
    const child = block.slots.get(name)?.block;
    return (
      <div className="blk-mouth" data-stmt={`${block.id}:${name}`}>
        {child && <StackView first={child} />}
      </div>
    );
  }
  return (
    <div className="blk-row">
      {row.map((p, i) => (
        <PartView key={i} block={block} part={p} />
      ))}
      {first && block.comment && (
        <button type="button" className="blk-comment" title={block.comment} aria-label="Edit comment" onClick={() => ctx.editComment(block)}>
          <Icon name="note" size={14} />
        </button>
      )}
    </div>
  );
}

function PartView({ block, part }: { block: Block; part: Part }) {
  switch (part.kind) {
    case "label":
      return <span className="blk-label">{part.text}</span>;
    case "field":
      return <FieldView block={block} spec={part.field} />;
    case "value": {
      const slot = block.slots.get(part.name);
      const child = slot?.block ?? slot?.shadow;
      return (
        <span className={clsx("blk-slot", { "is-empty": !child })} data-value={`${block.id}:${part.name}`}>
          {child && <BlockView block={child} />}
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

function FieldView({ block, spec }: { block: Block; spec: FieldSpec }) {
  const ctx = useBlockCtx();
  const value = block.getFieldValue(spec.name);
  const disabled = ctx.readOnly;
  switch (spec.kind) {
    case "text":
      return <TextField block={block} spec={spec} value={String(value ?? "")} disabled={disabled} />;
    case "number":
      return <NumberInput block={block} name={spec.name} value={Number(value)} disabled={disabled} />;
    case "dropdown":
      return (
        <Select
          value={String(value)}
          options={spec.options}
          disabled={disabled}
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
          onChange={(e) => commit(ctx.ws, block, spec.name, e.target.value)}
        />
      );
    case "variable":
      return <VariableField block={block} name={spec.name} value={String(value)} disabled={disabled} />;
  }
}

function TextField({ block, spec, value, disabled }: { block: Block; spec: Extract<FieldSpec, { kind: "text" }>; value: string; disabled: boolean }) {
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

function NumberInput({ block, name, value, disabled }: { block: Block; name: string; value: number; disabled: boolean }) {
  const { ws } = useBlockCtx();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(value);
  const done = () => {
    if (draft !== null && draft !== String(value)) commit(ws, block, name, draft);
    setDraft(null);
  };
  return (
    <span className="fld-text is-number" data-mirror={shown || " "}>
      <input
        value={shown}
        size={1}
        inputMode="decimal"
        spellCheck={false}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={done}
        onKeyDown={(e) => {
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
  symbol?: boolean;
  extra?: Array<[string, string]>;
  onChange: (v: string) => void;
}

function Select({ value, options, disabled, symbol, extra, onChange }: SelectProps) {
  const label = options.find((o) => o[1] === value)?.[0] ?? value;
  return (
    <span className={clsx("fld-select", { "is-symbol": symbol })}>
      <span className="fld-select-label">{label}</span>
      <Icon name="chevronDown" size={12} />
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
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

function VariableField({ block, name, value, disabled }: { block: Block; name: string; value: string; disabled: boolean }) {
  const ctx = useBlockCtx();
  const { ws } = ctx;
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
      extra={[
        ["New variable…", NEW_VARIABLE],
        ["Rename variable…", RENAME_VARIABLE],
      ]}
      onChange={(v) => void onChange(v)}
    />
  );
}
