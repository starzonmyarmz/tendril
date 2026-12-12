import { useState } from "react";
import clsx from "clsx";
import { rangeText, sampleText } from "./format";
import { KIND_LABELS, type FieldInfo, type LoadedData } from "./schema";
import "./data.css";

const PAGE = 200;

const isNumeric = (f: FieldInfo) => f.kind === "number" || f.kind === "lat" || f.kind === "lon";

interface DataTableProps {
  data: LoadedData;
}

/** The rows a sketch draws from, as its code sees them: numbered from 0, with nothing rounded. */
export function DataTable({ data }: DataTableProps) {
  const { records, schema } = data;
  const [shown, setShown] = useState(PAGE);
  const more = shown < records.length;
  return (
    <section
      className="data-rows"
      aria-label="Data"
      tabIndex={0}
      onScroll={(e) => {
        const { scrollTop, clientHeight, scrollHeight } = e.currentTarget;
        if (more && scrollTop + 2 * clientHeight >= scrollHeight) setShown(shown + PAGE);
      }}
    >
      <table className="data-table">
        <thead>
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
        <tbody>
          {records.slice(0, shown).map((r, i) => (
            <tr key={i}>
              <th scope="row" className="data-row-number mono">
                {i}
              </th>
              {schema.fields.map((f) => (
                <td key={f.name} className={clsx("mono", isNumeric(f) && "is-number")}>
                  {typeof r[f.name] === "number" ? String(r[f.name]) : sampleText(r[f.name])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
