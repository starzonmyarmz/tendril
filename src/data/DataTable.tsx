import { memo, useLayoutEffect, useRef, useState } from "react";
import clsx from "clsx";
import { rangeText, sampleText } from "./format";
import { pickRow, usePickedRow } from "./pickedRow";
import { KIND_LABELS, type FieldInfo, type LoadedData } from "./schema";
import "./data.css";

const PAGE = 200;

const isNumeric = (f: FieldInfo) => f.kind === "number" || f.kind === "lat" || f.kind === "lon";

interface DataRowProps {
  data: LoadedData;
  row: number;
  picked: boolean;
}

const DataRow = memo(function DataRow({ data, row, picked }: DataRowProps) {
  const record = data.records[row];
  const button = useRef<HTMLButtonElement>(null);
  return (
    <tr
      className={clsx(picked && "is-picked")}
      onClick={() => {
        button.current?.focus({ preventScroll: true });
        pickRow(data, row);
      }}
    >
      <th scope="row" className="data-row-number mono">
        <button ref={button} type="button" aria-pressed={picked} tabIndex={picked ? 0 : -1} title="Use this row for the examples on scale blocks">
          {row}
        </button>
      </th>
      {data.schema.fields.map((f) => (
        <td key={f.name} className={clsx("mono", isNumeric(f) && "is-number")}>
          {typeof record[f.name] === "number" ? String(record[f.name]) : sampleText(record[f.name])}
        </td>
      ))}
    </tr>
  );
});

interface DataTableProps {
  data: LoadedData;
}

/** The rows a sketch draws from, as its code sees them: numbered from 0, with nothing rounded. The picked one is the example scale blocks show. */
export function DataTable({ data }: DataTableProps) {
  const { records, schema } = data;
  const picked = usePickedRow(data);
  const [shown, setShown] = useState(PAGE + picked);
  const region = useRef<HTMLElement>(null);
  const head = useRef<HTMLTableSectionElement>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  const more = shown < records.length;

  useLayoutEffect(() => {
    region.current!.style.scrollPaddingBlockStart = `${head.current!.offsetHeight}px`;
    body.current?.children[picked]?.scrollIntoView({ block: "nearest" });
  }, [picked]);

  function onKeyDown(e: React.KeyboardEvent) {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = body.current?.children[picked + step];
    if (!next) return;
    next.querySelector("button")?.focus({ preventScroll: true });
    pickRow(data, picked + step);
  }

  return (
    <section
      ref={region}
      className="data-rows"
      aria-label="Data"
      tabIndex={0}
      onScroll={(e) => {
        const { scrollTop, clientHeight, scrollHeight } = e.currentTarget;
        if (more && scrollTop + 2 * clientHeight >= scrollHeight) setShown(shown + PAGE);
      }}
    >
      <table className="data-table">
        <thead ref={head}>
          <tr>
            <th scope="col" className="data-row-number">
              Row
            </th>
            {schema.fields.map((f) => (
              <th key={f.name} scope="col" className={clsx(isNumeric(f) && "is-number")}>
                <span className="data-column mono">{f.name}</span>
                <span className="data-column-kind">{KIND_LABELS[f.kind]}</span>
                <span className="data-column-range mono" title={rangeText(f)}>
                  {rangeText(f)}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody ref={body} onKeyDown={onKeyDown}>
          {records.slice(0, shown).map((_, i) => (
            <DataRow key={i} data={data} row={i} picked={i === picked} />
          ))}
        </tbody>
      </table>
    </section>
  );
}
