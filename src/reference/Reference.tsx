import { useEffect, useState } from "react";
import clsx from "clsx";
import { listen } from "@tauri-apps/api/event";
import { inTauri } from "../lib/backend";
import { CodeText } from "../ui/CodeText";
import { Link } from "../ui/Link";
import { RUNTIME, type RuntimeEntry } from "./runtime";

const fromHash = () => window.location.hash.slice(1);

/** The tendril.js reference: every function it adds to a sketch. The address's hash names the one to show. */
export function Reference() {
  const [shown, setShown] = useState(fromHash);

  useEffect(() => {
    function show(name: string) {
      setShown(name);
      document.getElementById(name)?.scrollIntoView();
    }
    const onHash = () => show(fromHash());
    onHash();
    window.addEventListener("hashchange", onHash);
    const off = inTauri
      ? listen<string>("show-reference", (e) => {
          window.location.hash = e.payload;
          show(e.payload);
        })
      : null;
    return () => {
      window.removeEventListener("hashchange", onHash);
      void off?.then((stop) => stop());
    };
  }, []);

  return (
    <main className="reference">
      <header className="reference-head">
        <h1>tendril.js reference</h1>
        <p>
          Every sketch loads two scripts: p5.js, which draws, and <code>tendril.js</code>, which adds the functions on this page. It’s in the sketch’s folder, so
          they still work when you open or share the sketch outside Tendril.
        </p>
        <p>
          Everything else, like <code>circle()</code> and <code>fill()</code>, is in the <Link href="https://p5js.org/reference/">p5.js reference</Link>.
        </p>
      </header>

      <nav className="reference-index" aria-label="Functions">
        {RUNTIME.map((g) => (
          <div key={g.title}>
            <h2 className="eyebrow">{g.title}</h2>
            <ul>
              {g.entries.map((e) => (
                <li key={e.name}>
                  <a className="link" href={`#${e.name}`}>
                    <code>{e.name}()</code>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      {RUNTIME.map((g) => (
        <section key={g.title} className="reference-group" aria-label={g.title}>
          <h2 className="eyebrow">{g.title}</h2>
          {g.entries.map((e) => (
            <Entry key={e.name} entry={e} shown={e.name === shown} />
          ))}
        </section>
      ))}
    </main>
  );
}

interface EntryProps {
  entry: RuntimeEntry;
  shown: boolean;
}

function Entry({ entry, shown }: EntryProps) {
  return (
    <article id={entry.name} className={clsx("reference-entry", shown && "is-shown")} aria-label={entry.name}>
      <h3>
        <code>{entry.signature}</code>
      </h3>
      <p>
        <CodeText>{entry.summary}</CodeText>
      </p>
      {entry.params && (
        <dl>
          {entry.params.map(([name, about]) => (
            <div key={name}>
              <dt>
                <code>{name}</code>
              </dt>
              <dd>
                <CodeText>{about}</CodeText>
              </dd>
            </div>
          ))}
        </dl>
      )}
      <pre>
        <code>{entry.example}</code>
      </pre>
      <p className="reference-why">
        {!entry.deprecated && <strong>Why it’s here: </strong>}
        <CodeText>{entry.why}</CodeText>
      </p>
    </article>
  );
}
