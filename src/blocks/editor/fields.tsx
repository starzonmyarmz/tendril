import { useRef, useState } from "react";
import clsx from "clsx";
import { sketchData, useSketchData } from "../../data/store";
import { Select } from "../../ui/controls";
import { isComposing } from "../../ui/isComposing";
import { knobNames, knobOutput, wouldLoop } from "../defs/knobs";
import { placesIn, stepNumber, type FieldSpec } from "../engine/fields";
import type { Block, Workspace } from "../engine/model";
import { fillScaleRange } from "../example";
import { useBlockCtx, useRedrawOn } from "./BlockCtx";

const NEW_VARIABLE = "\0new";
const RENAME_VARIABLE = "\0rename";

function commit(ws: Workspace, block: Block, name: string, value: unknown) {
  ws.transact(() => {
    block.setFieldValue(name, value);
    if (block.fieldSpec(name)?.kind === "column") fillScaleRange(block, sketchData());
  }, `field:${block.id}:${name}`);
}

interface FieldViewProps {
  block: Block;
  spec: FieldSpec;
  label: string;
  /** What the field is for, shown on hover. */
  hint?: string;
}

export function FieldView({ block, spec, label, hint }: FieldViewProps) {
  const ctx = useBlockCtx();
  const value = block.getFieldValue(spec.name);
  const disabled = ctx.readOnly;
  const ariaLabel = label || undefined;
  switch (spec.kind) {
    case "text":
      return <TextField block={block} spec={spec} value={String(value ?? "")} disabled={disabled} label={ariaLabel} hint={hint} />;
    case "number":
      return <NumberInput block={block} name={spec.name} value={Number(value)} disabled={disabled} label={ariaLabel} hint={hint} />;
    case "dropdown":
      return (
        <FieldSelect
          value={String(value)}
          options={spec.options}
          disabled={disabled}
          label={ariaLabel}
          hint={hint}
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
          title={hint}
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
      return <VariableField block={block} name={spec.name} value={String(value)} disabled={disabled} label={ariaLabel} hint={hint} />;
    case "knob":
      return <KnobField block={block} name={spec.name} value={String(value)} disabled={disabled} label={ariaLabel} hint={hint} />;
    case "column":
      return <ColumnField block={block} name={spec.name} value={String(value ?? "")} disabled={disabled} hint={hint} />;
  }
}

interface TextFieldProps {
  block: Block;
  spec: Pick<Extract<FieldSpec, { kind: "text" }>, "name" | "spellcheck" | "validate">;
  value: string;
  disabled: boolean;
  label?: string;
  hint?: string;
}

function TextField({ block, spec, value, disabled, label, hint }: TextFieldProps) {
  const { ws } = useBlockCtx();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  return (
    <input
      className="fld-text"
      value={shown}
      aria-label={label}
      title={hint}
      size={shown.length || 1}
      spellCheck={spec.spellcheck}
      disabled={disabled}
      onBlur={() => setDraft(null)}
      onChange={(e) => {
        setDraft(e.target.value);
        const v = spec.validate ? spec.validate(e.target.value) : e.target.value;
        if (v !== null) commit(ws, block, spec.name, v);
      }}
      onKeyDown={(e) => {
        if (isComposing(e.nativeEvent)) return;
        if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
      }}
    />
  );
}

interface NumberInputProps {
  block: Block;
  name: string;
  value: number;
  disabled: boolean;
  label?: string;
  hint?: string;
}

function NumberInput({ block, name, value, disabled, label, hint }: NumberInputProps) {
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
    <input
      className="fld-text"
      value={shown}
      aria-label={label}
      title={hint}
      size={shown.length || 1}
      inputMode="decimal"
      spellCheck={false}
      disabled={disabled}
      onChange={(e) => {
        places.current = 0;
        setDraft(e.target.value);
      }}
      onBlur={done}
      onKeyDown={(e) => {
        if (isComposing(e.nativeEvent)) return;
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
  );
}

interface FieldSelectProps {
  value: string;
  options: Array<[string, string]>;
  disabled: boolean;
  label?: string;
  hint?: string;
  symbol?: boolean;
  /** The options are names from the sketch's code. */
  names?: boolean;
  extra?: Array<[string, string]>;
  invalid?: boolean;
  onChange: (v: string) => void;
}

function FieldSelect({ value, options, disabled, label, hint, symbol, names, extra, invalid, onChange }: FieldSelectProps) {
  return (
    <Select className={clsx("fld-select", { "is-symbol": symbol, "is-name": names })} value={value} aria-label={label} title={hint} aria-invalid={invalid} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {options.map(([l, v]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
      {extra && extra.length > 0 && (
        <>
          <hr />
          {extra.map(([l, v]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </>
      )}
    </Select>
  );
}

/** A knob's name and the knobs of the same kind that could take its place in `block`. */
function knobChoices(ws: Workspace, block: Block, name: string) {
  const kind = knobOutput(ws, name)?.[0];
  const sameKind = knobNames(ws).filter((n) => !kind || knobOutput(ws, n)?.[0] === kind).filter((n) => !wouldLoop(ws, block, n));
  return [...new Set([...sameKind, name])];
}

interface KnobFieldProps {
  block: Block;
  name: string;
  value: string;
  disabled: boolean;
  label?: string;
  hint?: string;
}

function KnobField({ block, name, value, disabled, label, hint }: KnobFieldProps) {
  const { ws } = useBlockCtx();
  useRedrawOn(ws, () => knobChoices(ws, block, value).join());
  return (
    <FieldSelect
      value={value}
      options={knobChoices(ws, block, value).map((n) => [n, n])}
      names
      disabled={disabled}
      label={label}
      hint={hint}
      onChange={(v) => commit(ws, block, name, v)}
    />
  );
}

interface ColumnFieldProps {
  block: Block;
  name: string;
  value: string;
  disabled: boolean;
  hint?: string;
}

function ColumnField({ block, name, value, disabled, hint }: ColumnFieldProps) {
  const { ws } = useBlockCtx();
  const columns = useSketchData()?.schema.fields.map((f) => f.name) ?? [];
  if (!columns.length) return <TextField block={block} spec={{ name, spellcheck: false }} value={value} disabled={disabled} label="column" hint={hint} />;
  const missing = !disabled && !columns.includes(value);
  const options = columns.map((c): [string, string] => [c, c]);
  if (missing) options.unshift([value ? `${value} (not in the data)` : "Choose a column", value]);
  else if (!columns.includes(value)) options.unshift([value, value]);
  return <FieldSelect value={value} options={options} names invalid={missing || undefined} disabled={disabled} label="column" hint={hint} onChange={(v) => commit(ws, block, name, v)} />;
}

interface VariableFieldProps {
  block: Block;
  name: string;
  value: string;
  disabled: boolean;
  label?: string;
  hint?: string;
}

function VariableField({ block, name, value, disabled, label, hint }: VariableFieldProps) {
  const ctx = useBlockCtx();
  const { ws } = ctx;
  useRedrawOn(ws, () => ws.variables.join());
  const names = [...new Set([...ws.variables, value])];
  const onChange = async (v: string) => {
    if (v === NEW_VARIABLE) {
      const created = (await ctx.promptName("New variable", ""))?.trim();
      if (created) commit(ws, block, name, ws.ensureVariable(created));
    } else if (v === RENAME_VARIABLE) {
      const renamed = await ctx.promptName(`Rename “${value}”`, value);
      if (renamed) ws.renameVariable(value, renamed);
    } else commit(ws, block, name, v);
  };
  return (
    <FieldSelect
      value={value}
      options={names.map((n) => [n, n])}
      names
      disabled={disabled}
      label={label}
      hint={hint}
      extra={[
        ["New variable…", NEW_VARIABLE],
        ["Rename variable…", RENAME_VARIABLE],
      ]}
      onChange={(v) => void onChange(v)}
    />
  );
}
